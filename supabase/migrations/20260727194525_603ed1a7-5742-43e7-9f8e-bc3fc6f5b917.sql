
-- Reserved super admin emails (cannot be deleted, auto-promoted on signup)
CREATE TABLE IF NOT EXISTS public.reserved_super_admins (
  email text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.reserved_super_admins TO authenticated;
GRANT ALL ON public.reserved_super_admins TO service_role;
ALTER TABLE public.reserved_super_admins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "authenticated read reserved" ON public.reserved_super_admins;
CREATE POLICY "authenticated read reserved" ON public.reserved_super_admins FOR SELECT TO authenticated USING (true);

INSERT INTO public.reserved_super_admins(email) VALUES ('swafitech@gmail.com')
  ON CONFLICT (email) DO NOTHING;

-- is_super_admin helper
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'super_admin');
$$;
REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

-- Update is_shop_manager to include super_admin
CREATE OR REPLACE FUNCTION public.is_shop_manager()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role::text IN ('admin','manager','super_admin')
  );
$$;
REVOKE ALL ON FUNCTION public.is_shop_manager() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_shop_manager() TO authenticated;

-- my_modules: super_admin sees all modules
CREATE OR REPLACE FUNCTION public.my_modules()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT unnest(ARRAY['dashboard','pos','products','stock-movements','stock-adjustments','stock-report','suppliers','purchase-orders','sales','customers','expenses','chart-of-accounts','journal','profit-loss','balance-sheet','branches','audit-log','employees','role-permissions','settings','platform-admins'])
  WHERE public.is_super_admin()
  UNION
  SELECT DISTINCT rm.module
  FROM public.user_roles ur
  JOIN public.role_modules rm ON rm.role = ur.role
  WHERE ur.user_id = auth.uid()
    AND rm.shop_id = public.current_shop_id();
$$;
REVOKE ALL ON FUNCTION public.my_modules() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_modules() TO authenticated;

-- Auto-promote existing account if present
DO $$
DECLARE _uid uuid;
BEGIN
  SELECT id INTO _uid FROM auth.users WHERE lower(email) = 'swafitech@gmail.com' LIMIT 1;
  IF _uid IS NOT NULL THEN
    INSERT INTO public.user_roles(user_id, role) VALUES (_uid, 'super_admin')
      ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- Update handle_new_user to auto-grant super_admin for reserved emails
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE
  _shop uuid;
  _shop_name text;
  _full text;
  _join_shop uuid;
  _join_role app_role;
  _is_reserved boolean;
BEGIN
  _full := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name',''), split_part(NEW.email,'@',1));
  _join_shop := NULLIF(NEW.raw_user_meta_data->>'join_shop_id','')::uuid;
  _is_reserved := EXISTS(SELECT 1 FROM public.reserved_super_admins WHERE lower(email) = lower(NEW.email));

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

  _shop_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'shop_name',''), 'My Shop');
  INSERT INTO public.shops (name, owner_id) VALUES (_shop_name, NEW.id) RETURNING id INTO _shop;
  INSERT INTO public.profiles (id, full_name, shop_id) VALUES (NEW.id, _full, _shop)
    ON CONFLICT (id) DO UPDATE SET shop_id = EXCLUDED.shop_id, full_name = EXCLUDED.full_name;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT DO NOTHING;
  IF _is_reserved THEN
    INSERT INTO public.user_roles(user_id, role) VALUES (NEW.id, 'super_admin') ON CONFLICT DO NOTHING;
  END IF;
  INSERT INTO public.categories (shop_id, name, icon) VALUES
    (_shop,'Hand Tools','wrench'),(_shop,'Power Tools','zap'),
    (_shop,'Plumbing','droplet'),(_shop,'Electrical','plug'),
    (_shop,'Paint & Finish','palette'),(_shop,'Fasteners','nut');
  PERFORM public.seed_default_accounts(_shop);
  PERFORM public.seed_default_role_modules(_shop);
  RETURN NEW;
END $function$;

-- Protect swafitech: block delete on user_roles for reserved super_admin
CREATE OR REPLACE FUNCTION public.tg_protect_reserved_super_admin_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _email text;
BEGIN
  IF OLD.role = 'super_admin' THEN
    SELECT email INTO _email FROM auth.users WHERE id = OLD.user_id;
    IF EXISTS(SELECT 1 FROM public.reserved_super_admins WHERE lower(email)=lower(_email)) THEN
      RAISE EXCEPTION 'Cannot remove reserved super admin role for %', _email;
    END IF;
  END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS protect_reserved_super_admin ON public.user_roles;
CREATE TRIGGER protect_reserved_super_admin BEFORE DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.tg_protect_reserved_super_admin_role();

-- Protect profile delete for reserved emails
CREATE OR REPLACE FUNCTION public.tg_protect_reserved_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _email text;
BEGIN
  SELECT email INTO _email FROM auth.users WHERE id = OLD.id;
  IF EXISTS(SELECT 1 FROM public.reserved_super_admins WHERE lower(email)=lower(_email)) THEN
    RAISE EXCEPTION 'Cannot delete reserved super admin account %', _email;
  END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS protect_reserved_profile ON public.profiles;
CREATE TRIGGER protect_reserved_profile BEFORE DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_protect_reserved_profile();

-- Protect employee delete
CREATE OR REPLACE FUNCTION public.tg_protect_reserved_employee()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF OLD.email IS NOT NULL AND EXISTS(SELECT 1 FROM public.reserved_super_admins WHERE lower(email)=lower(OLD.email)) THEN
    RAISE EXCEPTION 'Cannot delete reserved super admin employee %', OLD.email;
  END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS protect_reserved_employee ON public.employees;
CREATE TRIGGER protect_reserved_employee BEFORE DELETE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.tg_protect_reserved_employee();
