
-- Quotations
CREATE TABLE public.quotations (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  quote_number text not null,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text,
  customer_phone text,
  customer_email text,
  valid_until date,
  subtotal numeric not null default 0,
  tax numeric not null default 0,
  discount numeric not null default 0,
  total numeric not null default 0,
  status text not null default 'draft', -- draft | sent | accepted | rejected | converted | expired
  notes text,
  converted_sale_id uuid references public.sales(id) on delete set null,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, quote_number)
);

CREATE TABLE public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity numeric not null,
  unit_price numeric not null,
  subtotal numeric not null,
  created_at timestamptz not null default now()
);

CREATE INDEX quotations_shop_created_idx ON public.quotations(shop_id, created_at DESC);
CREATE INDEX quotation_items_qid_idx ON public.quotation_items(quotation_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.quotations TO authenticated;
GRANT ALL ON public.quotations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quotation_items TO authenticated;
GRANT ALL ON public.quotation_items TO service_role;

ALTER TABLE public.quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotation_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "quotations shop access" ON public.quotations
  FOR ALL TO authenticated
  USING (shop_id = public.current_shop_id() OR public.is_super_admin())
  WITH CHECK (shop_id = public.current_shop_id() OR public.is_super_admin());

CREATE POLICY "quotation_items shop access" ON public.quotation_items
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_id AND (q.shop_id = public.current_shop_id() OR public.is_super_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_id AND (q.shop_id = public.current_shop_id() OR public.is_super_admin())));

CREATE TRIGGER quotations_touch BEFORE UPDATE ON public.quotations
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Auto quote number per shop
CREATE OR REPLACE FUNCTION public.tg_quotation_number()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _n int;
BEGIN
  IF NEW.quote_number IS NULL OR NEW.quote_number = '' THEN
    SELECT COALESCE(MAX((regexp_replace(quote_number, '\D','','g'))::int), 0) + 1
      INTO _n FROM public.quotations WHERE shop_id = NEW.shop_id;
    NEW.quote_number := 'QT-' || to_char(now(),'YYYYMM') || '-' || lpad(_n::text, 4, '0');
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER quotations_set_number BEFORE INSERT ON public.quotations
  FOR EACH ROW EXECUTE FUNCTION public.tg_quotation_number();

-- Add 'quotations' module to existing role_modules for admin/manager/seller/cashier
INSERT INTO public.role_modules(shop_id, role, module)
SELECT DISTINCT shop_id, role, 'quotations' FROM public.role_modules
WHERE role IN ('admin','manager','seller','cashier')
ON CONFLICT DO NOTHING;

-- Update seeder to include quotations for new shops
CREATE OR REPLACE FUNCTION public.seed_default_role_modules(_shop uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  admin_mods text[] := ARRAY['dashboard','pos','products','stock-movements','stock-adjustments','stock-report','suppliers','purchase-orders','sales','quotations','customers','expenses','chart-of-accounts','journal','profit-loss','balance-sheet','branches','audit-log','employees','role-permissions','settings'];
  manager_mods text[] := ARRAY['dashboard','pos','products','stock-movements','stock-adjustments','stock-report','suppliers','purchase-orders','sales','quotations','customers','expenses','profit-loss','balance-sheet','branches','employees','role-permissions','settings'];
  accountant_mods text[] := ARRAY['dashboard','sales','expenses','chart-of-accounts','journal','profit-loss','balance-sheet','stock-report'];
  cashier_mods text[] := ARRAY['dashboard','pos','sales','quotations','customers'];
  seller_mods text[] := ARRAY['dashboard','pos','products','sales','quotations','customers','stock-report'];
  viewer_mods text[] := ARRAY['dashboard','sales','stock-report','profit-loss','balance-sheet'];
  m text;
BEGIN
  FOREACH m IN ARRAY admin_mods LOOP INSERT INTO public.role_modules(shop_id, role, module) VALUES (_shop, 'admin', m) ON CONFLICT DO NOTHING; END LOOP;
  FOREACH m IN ARRAY manager_mods LOOP INSERT INTO public.role_modules(shop_id, role, module) VALUES (_shop, 'manager', m) ON CONFLICT DO NOTHING; END LOOP;
  FOREACH m IN ARRAY accountant_mods LOOP INSERT INTO public.role_modules(shop_id, role, module) VALUES (_shop, 'accountant', m) ON CONFLICT DO NOTHING; END LOOP;
  FOREACH m IN ARRAY cashier_mods LOOP INSERT INTO public.role_modules(shop_id, role, module) VALUES (_shop, 'cashier', m) ON CONFLICT DO NOTHING; END LOOP;
  FOREACH m IN ARRAY seller_mods LOOP INSERT INTO public.role_modules(shop_id, role, module) VALUES (_shop, 'seller', m) ON CONFLICT DO NOTHING; END LOOP;
  FOREACH m IN ARRAY viewer_mods LOOP INSERT INTO public.role_modules(shop_id, role, module) VALUES (_shop, 'viewer', m) ON CONFLICT DO NOTHING; END LOOP;
END $function$;

-- Update my_modules to include quotations for super admins
CREATE OR REPLACE FUNCTION public.my_modules()
 RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT unnest(ARRAY['dashboard','pos','products','stock-movements','stock-adjustments','stock-report','suppliers','purchase-orders','sales','quotations','customers','expenses','chart-of-accounts','journal','profit-loss','balance-sheet','branches','audit-log','employees','role-permissions','settings','platform-admins'])
  WHERE public.is_super_admin()
  UNION
  SELECT DISTINCT rm.module FROM public.user_roles ur
  JOIN public.role_modules rm ON rm.role = ur.role
  WHERE ur.user_id = auth.uid() AND rm.shop_id = public.current_shop_id();
$function$;

-- Convert quotation to a completed sale (reuses checkout_sale semantics)
CREATE OR REPLACE FUNCTION public.convert_quotation_to_sale(_quote_id uuid, _payment_method text DEFAULT 'cash')
 RETURNS TABLE(sale_id uuid, receipt_number text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  _uid uuid := auth.uid();
  _shop uuid;
  _q public.quotations%ROWTYPE;
  _items jsonb;
  _res record;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  SELECT shop_id INTO _shop FROM public.profiles WHERE id = _uid;
  SELECT * INTO _q FROM public.quotations WHERE id = _quote_id AND shop_id = _shop FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'quotation not found'; END IF;
  IF _q.status = 'converted' THEN RAISE EXCEPTION 'already converted'; END IF;

  SELECT jsonb_agg(jsonb_build_object(
    'product_id', qi.product_id,
    'quantity', qi.quantity,
    'unit_price', qi.unit_price
  )) INTO _items
  FROM public.quotation_items qi
  WHERE qi.quotation_id = _q.id AND qi.product_id IS NOT NULL;

  IF _items IS NULL OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'quotation has no linked products';
  END IF;

  SELECT * INTO _res FROM public.checkout_sale(
    _items, _payment_method, _q.customer_name, _q.tax, _q.discount, _q.customer_id
  );

  UPDATE public.quotations
    SET status = 'converted', converted_sale_id = _res.sale_id, updated_at = now()
    WHERE id = _q.id;

  sale_id := _res.sale_id;
  receipt_number := _res.receipt_number;
  RETURN NEXT;
END $function$;

REVOKE EXECUTE ON FUNCTION public.convert_quotation_to_sale(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.convert_quotation_to_sale(uuid, text) TO authenticated;
