
-- =========================================================================
-- Phase 0: expand roles
-- =========================================================================
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'manager';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'cashier';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'accountant';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'viewer';

-- Helper: is caller a manager-or-above (admin/manager) in current shop
CREATE OR REPLACE FUNCTION public.is_shop_manager()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role::text IN ('admin','manager')
  );
$$;

-- =========================================================================
-- BRANCHES
-- =========================================================================
CREATE TABLE public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text,
  address text,
  phone text,
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.branches TO authenticated;
GRANT ALL ON public.branches TO service_role;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "branches read shop" ON public.branches FOR SELECT TO authenticated
  USING (shop_id = current_shop_id());
CREATE POLICY "branches manage" ON public.branches FOR ALL TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager())
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());
CREATE TRIGGER trg_branches_touch BEFORE UPDATE ON public.branches
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE INDEX idx_branches_shop ON public.branches(shop_id);

-- =========================================================================
-- WAREHOUSES
-- =========================================================================
CREATE TABLE public.warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  name text NOT NULL,
  code text,
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.warehouses TO authenticated;
GRANT ALL ON public.warehouses TO service_role;
ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "warehouses read shop" ON public.warehouses FOR SELECT TO authenticated
  USING (shop_id = current_shop_id());
CREATE POLICY "warehouses manage" ON public.warehouses FOR ALL TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager())
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());
CREATE TRIGGER trg_warehouses_touch BEFORE UPDATE ON public.warehouses
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE INDEX idx_warehouses_shop ON public.warehouses(shop_id);

-- Seed a default branch + warehouse for every existing shop
INSERT INTO public.branches (shop_id, name, is_default)
  SELECT id, 'Main Branch', true FROM public.shops
  ON CONFLICT DO NOTHING;

INSERT INTO public.warehouses (shop_id, branch_id, name, is_default)
  SELECT s.id, b.id, 'Main Warehouse', true
    FROM public.shops s
    JOIN public.branches b ON b.shop_id = s.id AND b.is_default
  ON CONFLICT DO NOTHING;

-- =========================================================================
-- SUPPLIERS
-- =========================================================================
CREATE TABLE public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  name text NOT NULL,
  contact_name text,
  email text,
  phone text,
  address text,
  tax_number text,
  notes text,
  balance numeric NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers TO authenticated;
GRANT ALL ON public.suppliers TO service_role;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "suppliers read shop" ON public.suppliers FOR SELECT TO authenticated
  USING (shop_id = current_shop_id());
CREATE POLICY "suppliers manage" ON public.suppliers FOR ALL TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager())
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());
CREATE TRIGGER trg_suppliers_touch BEFORE UPDATE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE INDEX idx_suppliers_shop ON public.suppliers(shop_id);

-- =========================================================================
-- CUSTOMERS (extended profiles for credit + CRM)
-- =========================================================================
CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text,
  email text,
  address text,
  credit_limit numeric NOT NULL DEFAULT 0,
  balance numeric NOT NULL DEFAULT 0,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers TO authenticated;
GRANT ALL ON public.customers TO service_role;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "customers read shop" ON public.customers FOR SELECT TO authenticated
  USING (shop_id = current_shop_id());
CREATE POLICY "customers manage" ON public.customers FOR ALL TO authenticated
  USING (shop_id = current_shop_id())
  WITH CHECK (shop_id = current_shop_id());
CREATE TRIGGER trg_customers_touch BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE INDEX idx_customers_shop ON public.customers(shop_id);

-- =========================================================================
-- STOCK MOVEMENTS (append-only ledger)
-- =========================================================================
CREATE TABLE public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  warehouse_id uuid REFERENCES public.warehouses(id) ON DELETE SET NULL,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  qty_delta numeric NOT NULL,
  reason text NOT NULL,            -- 'sale','purchase','adjustment','transfer_in','transfer_out','return','opening'
  reference_type text,             -- e.g. 'sale','purchase_order','adjustment'
  reference_id uuid,
  unit_cost numeric,
  note text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.stock_movements TO authenticated;
GRANT ALL ON public.stock_movements TO service_role;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "movements read shop" ON public.stock_movements FOR SELECT TO authenticated
  USING (shop_id = current_shop_id());
-- INSERTs happen through security-definer functions; block direct inserts.
CREATE POLICY "movements no direct write" ON public.stock_movements FOR INSERT TO authenticated
  WITH CHECK (false);
CREATE INDEX idx_movements_shop ON public.stock_movements(shop_id, created_at DESC);
CREATE INDEX idx_movements_product ON public.stock_movements(product_id, created_at DESC);

-- =========================================================================
-- PURCHASE ORDERS
-- =========================================================================
CREATE TABLE public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  warehouse_id uuid REFERENCES public.warehouses(id) ON DELETE SET NULL,
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
  po_number text NOT NULL DEFAULT ('PO-'|| to_char(now(),'YYYYMMDDHH24MISS') ||'-'|| substr(gen_random_uuid()::text,1,4)),
  status text NOT NULL DEFAULT 'draft', -- draft, ordered, received, cancelled
  order_date date NOT NULL DEFAULT current_date,
  expected_date date,
  received_at timestamptz,
  subtotal numeric NOT NULL DEFAULT 0,
  tax numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  notes text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_orders TO authenticated;
GRANT ALL ON public.purchase_orders TO service_role;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "po read shop" ON public.purchase_orders FOR SELECT TO authenticated
  USING (shop_id = current_shop_id());
CREATE POLICY "po manage" ON public.purchase_orders FOR ALL TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager())
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());
CREATE TRIGGER trg_po_touch BEFORE UPDATE ON public.purchase_orders
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE INDEX idx_po_shop ON public.purchase_orders(shop_id, created_at DESC);

CREATE TABLE public.purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name text NOT NULL,
  quantity numeric NOT NULL,
  unit_cost numeric NOT NULL,
  subtotal numeric NOT NULL,
  received_qty numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_order_items TO authenticated;
GRANT ALL ON public.purchase_order_items TO service_role;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "po_items read shop" ON public.purchase_order_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.purchase_orders p
    WHERE p.id = purchase_order_id AND p.shop_id = current_shop_id()));
CREATE POLICY "po_items manage" ON public.purchase_order_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.purchase_orders p
    WHERE p.id = purchase_order_id AND p.shop_id = current_shop_id() AND is_shop_manager()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.purchase_orders p
    WHERE p.id = purchase_order_id AND p.shop_id = current_shop_id() AND is_shop_manager()));
CREATE INDEX idx_po_items_po ON public.purchase_order_items(purchase_order_id);

-- =========================================================================
-- INVENTORY ADJUSTMENTS
-- =========================================================================
CREATE TABLE public.inventory_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  warehouse_id uuid REFERENCES public.warehouses(id) ON DELETE SET NULL,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  qty_delta numeric NOT NULL,
  reason text NOT NULL, -- 'damaged','lost','found','recount','opening','other'
  note text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.inventory_adjustments TO authenticated;
GRANT ALL ON public.inventory_adjustments TO service_role;
ALTER TABLE public.inventory_adjustments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "adj read shop" ON public.inventory_adjustments FOR SELECT TO authenticated
  USING (shop_id = current_shop_id());
CREATE POLICY "adj insert manager" ON public.inventory_adjustments FOR INSERT TO authenticated
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());
CREATE INDEX idx_adj_shop ON public.inventory_adjustments(shop_id, created_at DESC);

-- =========================================================================
-- EXPENSES
-- =========================================================================
CREATE TABLE public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  category text NOT NULL,
  description text,
  amount numeric NOT NULL,
  paid_on date NOT NULL DEFAULT current_date,
  payment_method text NOT NULL DEFAULT 'cash',
  vendor text,
  receipt_url text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expenses TO authenticated;
GRANT ALL ON public.expenses TO service_role;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "expenses read shop" ON public.expenses FOR SELECT TO authenticated
  USING (shop_id = current_shop_id());
CREATE POLICY "expenses manage" ON public.expenses FOR ALL TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager())
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());
CREATE TRIGGER trg_expenses_touch BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE INDEX idx_expenses_shop ON public.expenses(shop_id, paid_on DESC);

-- =========================================================================
-- AUDIT LOG
-- =========================================================================
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  actor_id uuid REFERENCES auth.users(id),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.audit_logs TO authenticated;
GRANT ALL ON public.audit_logs TO service_role;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "audit read shop" ON public.audit_logs FOR SELECT TO authenticated
  USING (shop_id = current_shop_id());
CREATE INDEX idx_audit_shop ON public.audit_logs(shop_id, created_at DESC);

-- =========================================================================
-- RPCs
-- =========================================================================

-- Receive a purchase order: bumps product.stock, appends stock_movements,
-- updates supplier balance, and flips PO to 'received'.
CREATE OR REPLACE FUNCTION public.receive_purchase_order(_po_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _shop uuid;
  _po public.purchase_orders%ROWTYPE;
  _wh uuid;
  _item public.purchase_order_items%ROWTYPE;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  SELECT shop_id INTO _shop FROM public.profiles WHERE id = _uid;
  SELECT * INTO _po FROM public.purchase_orders WHERE id = _po_id AND shop_id = _shop FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PO not found'; END IF;
  IF _po.status = 'received' THEN RAISE EXCEPTION 'PO already received'; END IF;

  _wh := COALESCE(_po.warehouse_id,
    (SELECT id FROM public.warehouses WHERE shop_id = _shop AND is_default LIMIT 1));

  FOR _item IN SELECT * FROM public.purchase_order_items WHERE purchase_order_id = _po.id LOOP
    UPDATE public.products
      SET stock = stock + _item.quantity,
          cost = _item.unit_cost,
          updated_at = now()
      WHERE id = _item.product_id AND shop_id = _shop;

    INSERT INTO public.stock_movements
      (shop_id, warehouse_id, product_id, qty_delta, reason, reference_type, reference_id, unit_cost, created_by)
    VALUES (_shop, _wh, _item.product_id, _item.quantity, 'purchase', 'purchase_order', _po.id, _item.unit_cost, _uid);

    UPDATE public.purchase_order_items
      SET received_qty = _item.quantity
      WHERE id = _item.id;
  END LOOP;

  UPDATE public.purchase_orders
    SET status = 'received', received_at = now()
    WHERE id = _po.id;

  IF _po.supplier_id IS NOT NULL THEN
    UPDATE public.suppliers SET balance = balance + _po.total WHERE id = _po.supplier_id;
  END IF;

  INSERT INTO public.audit_logs (shop_id, actor_id, action, entity_type, entity_id, meta)
    VALUES (_shop, _uid, 'receive', 'purchase_order', _po.id,
            jsonb_build_object('total', _po.total, 'po_number', _po.po_number));
END; $$;

-- Record an inventory adjustment atomically.
CREATE OR REPLACE FUNCTION public.record_stock_adjustment(
  _product_id uuid, _qty_delta numeric, _reason text, _note text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _shop uuid;
  _wh uuid;
  _adj_id uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF NOT public.is_shop_manager() THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT shop_id INTO _shop FROM public.profiles WHERE id = _uid;
  _wh := (SELECT id FROM public.warehouses WHERE shop_id = _shop AND is_default LIMIT 1);

  INSERT INTO public.inventory_adjustments (shop_id, warehouse_id, product_id, qty_delta, reason, note, created_by)
    VALUES (_shop, _wh, _product_id, _qty_delta, _reason, _note, _uid)
    RETURNING id INTO _adj_id;

  UPDATE public.products
    SET stock = GREATEST(stock + _qty_delta, 0), updated_at = now()
    WHERE id = _product_id AND shop_id = _shop;

  INSERT INTO public.stock_movements
    (shop_id, warehouse_id, product_id, qty_delta, reason, reference_type, reference_id, note, created_by)
  VALUES (_shop, _wh, _product_id, _qty_delta, 'adjustment', 'adjustment', _adj_id, _note, _uid);

  INSERT INTO public.audit_logs (shop_id, actor_id, action, entity_type, entity_id, meta)
    VALUES (_shop, _uid, 'adjust', 'product', _product_id,
            jsonb_build_object('delta', _qty_delta, 'reason', _reason));

  RETURN _adj_id;
END; $$;

-- Extend checkout_sale to also record stock_movements. Wrap by dropping and recreating.
CREATE OR REPLACE FUNCTION public.checkout_sale(_items jsonb, _payment_method text, _customer_name text, _tax numeric, _discount numeric)
 RETURNS TABLE(sale_id uuid, receipt_number text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  _uid uuid := auth.uid();
  _shop uuid; _wh uuid;
  _sale public.sales%ROWTYPE;
  _item jsonb; _prod public.products%ROWTYPE;
  _qty numeric; _sub numeric := 0; _line_sub numeric;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  SELECT shop_id INTO _shop FROM public.profiles WHERE id = _uid;
  IF _shop IS NULL THEN RAISE EXCEPTION 'no shop'; END IF;
  IF jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'no items'; END IF;
  _wh := (SELECT id FROM public.warehouses WHERE shop_id = _shop AND is_default LIMIT 1);

  INSERT INTO public.sales (shop_id, cashier_id, customer_name, payment_method, tax, discount)
  VALUES (_shop, _uid, NULLIF(_customer_name,''), COALESCE(_payment_method,'cash'), COALESCE(_tax,0), COALESCE(_discount,0))
  RETURNING * INTO _sale;

  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    SELECT * INTO _prod FROM public.products
      WHERE id = (_item->>'product_id')::uuid AND shop_id = _shop
      FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'product not found: %', _item->>'product_id'; END IF;
    _qty := (_item->>'quantity')::numeric;
    IF _qty <= 0 THEN RAISE EXCEPTION 'invalid qty'; END IF;
    _line_sub := _qty * _prod.price;
    _sub := _sub + _line_sub;

    INSERT INTO public.sale_items (sale_id, product_id, product_name, quantity, unit_price, subtotal)
    VALUES (_sale.id, _prod.id, _prod.name, _qty, _prod.price, _line_sub);

    UPDATE public.products SET stock = GREATEST(stock - _qty, 0) WHERE id = _prod.id;

    INSERT INTO public.stock_movements
      (shop_id, warehouse_id, product_id, qty_delta, reason, reference_type, reference_id, unit_cost, created_by)
    VALUES (_shop, _wh, _prod.id, -_qty, 'sale', 'sale', _sale.id, _prod.cost, _uid);
  END LOOP;

  UPDATE public.sales SET subtotal = _sub, total = _sub + COALESCE(_tax,0) - COALESCE(_discount,0)
    WHERE id = _sale.id RETURNING * INTO _sale;
  RETURN QUERY SELECT _sale.id, _sale.receipt_number;
END; $function$;
