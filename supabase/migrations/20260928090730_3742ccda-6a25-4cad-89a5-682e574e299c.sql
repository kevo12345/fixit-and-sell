CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _shop uuid;
  _shop_name text;
  _full text;
  _join_shop uuid;
  _join_role app_role;
  _is_reserved boolean;
  _new_biz text;
  _emp public.employees%ROWTYPE;
BEGIN
  _full := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name',''), split_part(NEW.email,'@',1));
  _join_shop := NULLIF(NEW.raw_user_meta_data->>'join_shop_id','')::uuid;
  _new_biz := NULLIF(NEW.raw_user_meta_data->>'new_business_name','');
  _is_reserved := EXISTS(SELECT 1 FROM public.reserved_super_admins WHERE lower(email) = lower(NEW.email));

  -- Path 0: Super-admin provisioned brand-new business
  IF _new_biz IS NOT NULL THEN
    INSERT INTO public.shops (name, owner_id) VALUES (_new_biz, NEW.id) RETURNING id INTO _shop;
    INSERT INTO public.profiles (id, full_name, shop_id) VALUES (NEW.id, _full, _shop)
      ON CONFLICT (id) DO UPDATE SET shop_id = EXCLUDED.shop_id, full_name = EXCLUDED.full_name;
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT DO NOTHING;
    PERFORM public.seed_default_accounts(_shop);
    PERFORM public.seed_default_role_modules(_shop);
    RETURN NEW;
  END IF;

  -- Path 1: Explicit invite via join_shop_id metadata (admin-provisioned via Auth Admin API)
  IF _join_shop IS NOT NULL THEN
    BEGIN
      _join_role := COALESCE(NULLIF(NEW.raw_user_meta_data->>'join_role','')::app_role, 'viewer');
    EXCEPTION WHEN others THEN _join_role := 'viewer'; END;
    INSERT INTO public.profiles (id, full_name, shop_id) VALUES (NEW.id, _full, _join_shop)
      ON CONFLICT (id) DO UPDATE SET shop_id = EXCLUDED.shop_id, full_name = EXCLUDED.full_name;
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, _join_role) ON CONFLICT DO NOTHING;
    IF _is_reserved THEN
      INSERT INTO public.user_roles(user_id, role) VALUES (NEW.id, 'super_admin') ON CONFLICT DO NOTHING;
    END IF;
    RETURN NEW;
  END IF;

  -- Path 2: Reserved super admin bootstrapping their own shop
  IF _is_reserved THEN
    _shop_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'shop_name',''), 'Platform');
    INSERT INTO public.shops (name, owner_id) VALUES (_shop_name, NEW.id) RETURNING id INTO _shop;
    INSERT INTO public.profiles (id, full_name, shop_id) VALUES (NEW.id, _full, _shop)
      ON CONFLICT (id) DO UPDATE SET shop_id = EXCLUDED.shop_id, full_name = EXCLUDED.full_name;
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT DO NOTHING;
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'super_admin') ON CONFLICT DO NOTHING;
    PERFORM public.seed_default_accounts(_shop);
    PERFORM public.seed_default_role_modules(_shop);
    RETURN NEW;
  END IF;

  -- Path 3: Google/social sign-in — allow only if a pre-created active employee record matches this email
  IF NEW.email IS NOT NULL THEN
    SELECT * INTO _emp FROM public.employees
      WHERE lower(email) = lower(NEW.email) AND is_active AND user_id IS NULL
      ORDER BY created_at ASC LIMIT 1;
    IF FOUND THEN
      UPDATE public.employees SET user_id = NEW.id, updated_at = now() WHERE id = _emp.id;
      INSERT INTO public.profiles (id, full_name, shop_id) VALUES (NEW.id, _full, _emp.shop_id)
        ON CONFLICT (id) DO UPDATE SET shop_id = EXCLUDED.shop_id, full_name = EXCLUDED.full_name;
      INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, _emp.role) ON CONFLICT DO NOTHING;
      RETURN NEW;
    END IF;
  END IF;

  RAISE EXCEPTION 'No active account for %. Ask your administrator to add you as an employee first.', NEW.email
    USING ERRCODE = '42501';
END $$;