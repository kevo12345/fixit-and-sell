
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _shop uuid;
  _shop_name text;
  _full text;
  _join_shop uuid;
  _join_role app_role;
BEGIN
  _full := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name',''), split_part(NEW.email,'@',1));
  _join_shop := NULLIF(NEW.raw_user_meta_data->>'join_shop_id','')::uuid;

  IF _join_shop IS NOT NULL THEN
    -- Admin-provisioned staff account: attach to the admin's shop, no seeding.
    BEGIN
      _join_role := COALESCE(NULLIF(NEW.raw_user_meta_data->>'join_role','')::app_role, 'viewer');
    EXCEPTION WHEN others THEN
      _join_role := 'viewer';
    END;

    INSERT INTO public.profiles (id, full_name, shop_id)
      VALUES (NEW.id, _full, _join_shop)
      ON CONFLICT (id) DO UPDATE
        SET shop_id = EXCLUDED.shop_id,
            full_name = EXCLUDED.full_name;

    INSERT INTO public.user_roles (user_id, role)
      VALUES (NEW.id, _join_role)
      ON CONFLICT DO NOTHING;

    RETURN NEW;
  END IF;

  -- Fallback: first-time owner creating their own shop (bootstrap).
  _shop_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'shop_name',''), 'My Shop');
  INSERT INTO public.shops (name, owner_id) VALUES (_shop_name, NEW.id) RETURNING id INTO _shop;
  INSERT INTO public.profiles (id, full_name, shop_id) VALUES (NEW.id, _full, _shop)
    ON CONFLICT (id) DO UPDATE SET shop_id = EXCLUDED.shop_id, full_name = EXCLUDED.full_name;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT DO NOTHING;
  INSERT INTO public.categories (shop_id, name, icon) VALUES
    (_shop,'Hand Tools','wrench'),(_shop,'Power Tools','zap'),
    (_shop,'Plumbing','droplet'),(_shop,'Electrical','plug'),
    (_shop,'Paint & Finish','palette'),(_shop,'Fasteners','nut');
  PERFORM public.seed_default_accounts(_shop);
  PERFORM public.seed_default_role_modules(_shop);
  RETURN NEW;
END $function$;
