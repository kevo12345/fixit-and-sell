
-- Employees
CREATE TABLE public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  email text,
  phone text,
  position text,
  role public.app_role NOT NULL DEFAULT 'seller',
  hired_at date NOT NULL DEFAULT CURRENT_DATE,
  salary numeric NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employees TO authenticated;
GRANT ALL ON public.employees TO service_role;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
CREATE POLICY "employees read shop" ON public.employees FOR SELECT TO authenticated
  USING (shop_id = public.current_shop_id());
CREATE POLICY "employees manage" ON public.employees FOR ALL TO authenticated
  USING (shop_id = public.current_shop_id() AND public.is_shop_manager())
  WITH CHECK (shop_id = public.current_shop_id() AND public.is_shop_manager());
CREATE TRIGGER trg_employees_updated BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Role -> modules mapping
CREATE TABLE public.role_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  module text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, role, module)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.role_modules TO authenticated;
GRANT ALL ON public.role_modules TO service_role;
ALTER TABLE public.role_modules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "role_modules read shop" ON public.role_modules FOR SELECT TO authenticated
  USING (shop_id = public.current_shop_id());
CREATE POLICY "role_modules manage" ON public.role_modules FOR ALL TO authenticated
  USING (shop_id = public.current_shop_id() AND public.is_shop_manager())
  WITH CHECK (shop_id = public.current_shop_id() AND public.is_shop_manager());

-- Seeder for default role -> modules
CREATE OR REPLACE FUNCTION public.seed_default_role_modules(_shop uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  admin_mods text[] := ARRAY['dashboard','pos','products','stock-movements','stock-adjustments','stock-report','suppliers','purchase-orders','sales','customers','expenses','chart-of-accounts','journal','profit-loss','balance-sheet','branches','audit-log','employees','role-permissions','settings'];
  manager_mods text[] := ARRAY['dashboard','pos','products','stock-movements','stock-adjustments','stock-report','suppliers','purchase-orders','sales','customers','expenses','profit-loss','balance-sheet','branches','employees','role-permissions','settings'];
  accountant_mods text[] := ARRAY['dashboard','sales','expenses','chart-of-accounts','journal','profit-loss','balance-sheet','stock-report'];
  cashier_mods text[] := ARRAY['dashboard','pos','sales','customers'];
  seller_mods text[] := ARRAY['dashboard','pos','products','sales','customers','stock-report'];
  viewer_mods text[] := ARRAY['dashboard','sales','stock-report','profit-loss','balance-sheet'];
  m text;
BEGIN
  FOREACH m IN ARRAY admin_mods LOOP
    INSERT INTO public.role_modules(shop_id, role, module) VALUES (_shop, 'admin', m) ON CONFLICT DO NOTHING;
  END LOOP;
  FOREACH m IN ARRAY manager_mods LOOP
    INSERT INTO public.role_modules(shop_id, role, module) VALUES (_shop, 'manager', m) ON CONFLICT DO NOTHING;
  END LOOP;
  FOREACH m IN ARRAY accountant_mods LOOP
    INSERT INTO public.role_modules(shop_id, role, module) VALUES (_shop, 'accountant', m) ON CONFLICT DO NOTHING;
  END LOOP;
  FOREACH m IN ARRAY cashier_mods LOOP
    INSERT INTO public.role_modules(shop_id, role, module) VALUES (_shop, 'cashier', m) ON CONFLICT DO NOTHING;
  END LOOP;
  FOREACH m IN ARRAY seller_mods LOOP
    INSERT INTO public.role_modules(shop_id, role, module) VALUES (_shop, 'seller', m) ON CONFLICT DO NOTHING;
  END LOOP;
  FOREACH m IN ARRAY viewer_mods LOOP
    INSERT INTO public.role_modules(shop_id, role, module) VALUES (_shop, 'viewer', m) ON CONFLICT DO NOTHING;
  END LOOP;
END $$;

REVOKE EXECUTE ON FUNCTION public.seed_default_role_modules(uuid) FROM PUBLIC, anon, authenticated;

-- Seed for existing shops
DO $$
DECLARE s record;
BEGIN
  FOR s IN SELECT id FROM public.shops LOOP
    PERFORM public.seed_default_role_modules(s.id);
  END LOOP;
END $$;

-- Extend handle_new_user to also seed role modules
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE _shop uuid; _shop_name text; _full text;
BEGIN
  _shop_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'shop_name',''), 'My Shop');
  _full := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name',''), split_part(NEW.email,'@',1));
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

-- Helper: modules for current user
CREATE OR REPLACE FUNCTION public.my_modules()
RETURNS SETOF text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT rm.module
  FROM public.user_roles ur
  JOIN public.role_modules rm ON rm.role = ur.role
  WHERE ur.user_id = auth.uid()
    AND rm.shop_id = public.current_shop_id();
$$;

REVOKE EXECUTE ON FUNCTION public.my_modules() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_modules() TO authenticated;

-- Add/change role RPC (manager only)
CREATE OR REPLACE FUNCTION public.set_user_role(_user_id uuid, _role public.app_role)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_shop_manager() THEN RAISE EXCEPTION 'forbidden'; END IF;
  DELETE FROM public.user_roles WHERE user_id = _user_id;
  INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, _role);
END $$;

REVOKE EXECUTE ON FUNCTION public.set_user_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, public.app_role) TO authenticated;
