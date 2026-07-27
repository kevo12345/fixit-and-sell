
-- 1) Extend sales with customer_id
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON public.sales(customer_id);

-- 2) customer_payments table
CREATE TABLE IF NOT EXISTS public.customer_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  amount numeric NOT NULL CHECK (amount > 0),
  method text NOT NULL DEFAULT 'cash',
  note text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_customer_payments_customer ON public.customer_payments(customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_payments_shop ON public.customer_payments(shop_id);

GRANT SELECT, INSERT ON public.customer_payments TO authenticated;
GRANT ALL ON public.customer_payments TO service_role;
ALTER TABLE public.customer_payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "payments read shop" ON public.customer_payments
  FOR SELECT TO authenticated USING (shop_id = public.current_shop_id());
CREATE POLICY "payments insert manager" ON public.customer_payments
  FOR INSERT TO authenticated
  WITH CHECK (shop_id = public.current_shop_id() AND public.is_shop_manager());

-- 3) Replace checkout_sale to accept _customer_id and support 'credit'
DROP FUNCTION IF EXISTS public.checkout_sale(jsonb, text, text, numeric, numeric);
CREATE OR REPLACE FUNCTION public.checkout_sale(
  _items jsonb,
  _payment_method text,
  _customer_name text,
  _tax numeric,
  _discount numeric,
  _customer_id uuid DEFAULT NULL
) RETURNS TABLE(sale_id uuid, receipt_number text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _shop uuid; _wh uuid;
  _sale public.sales%ROWTYPE;
  _cust public.customers%ROWTYPE;
  _item jsonb; _prod public.products%ROWTYPE;
  _qty numeric; _sub numeric := 0; _line_sub numeric; _total numeric;
  _cname text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  SELECT shop_id INTO _shop FROM public.profiles WHERE id = _uid;
  IF _shop IS NULL THEN RAISE EXCEPTION 'no shop'; END IF;
  IF jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'no items'; END IF;
  _wh := (SELECT id FROM public.warehouses WHERE shop_id = _shop AND is_default LIMIT 1);
  _cname := NULLIF(_customer_name,'');

  IF _payment_method = 'credit' THEN
    IF _customer_id IS NULL THEN RAISE EXCEPTION 'credit sale requires a customer'; END IF;
    SELECT * INTO _cust FROM public.customers
      WHERE id = _customer_id AND shop_id = _shop FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'customer not found'; END IF;
    _cname := _cust.name;
  END IF;

  INSERT INTO public.sales (shop_id, cashier_id, customer_id, customer_name, payment_method, tax, discount)
  VALUES (_shop, _uid, _customer_id, _cname, COALESCE(_payment_method,'cash'), COALESCE(_tax,0), COALESCE(_discount,0))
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

  _total := _sub + COALESCE(_tax,0) - COALESCE(_discount,0);

  IF _payment_method = 'credit' THEN
    IF _cust.credit_limit > 0 AND (_cust.balance + _total) > _cust.credit_limit THEN
      RAISE EXCEPTION 'credit limit exceeded (available: %)', _cust.credit_limit - _cust.balance;
    END IF;
    UPDATE public.customers SET balance = balance + _total, updated_at = now()
      WHERE id = _cust.id;
  END IF;

  UPDATE public.sales SET subtotal = _sub, total = _total
    WHERE id = _sale.id RETURNING * INTO _sale;

  RETURN QUERY SELECT _sale.id, _sale.receipt_number;
END; $$;

-- 4) Record customer payment (repayment)
CREATE OR REPLACE FUNCTION public.record_customer_payment(
  _customer_id uuid, _amount numeric, _method text, _note text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _shop uuid; _cust public.customers%ROWTYPE; _pid uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF NOT public.is_shop_manager() THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'invalid amount'; END IF;
  SELECT shop_id INTO _shop FROM public.profiles WHERE id = _uid;
  SELECT * INTO _cust FROM public.customers
    WHERE id = _customer_id AND shop_id = _shop FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'customer not found'; END IF;

  INSERT INTO public.customer_payments (shop_id, customer_id, amount, method, note, created_by)
    VALUES (_shop, _customer_id, _amount, COALESCE(_method,'cash'), _note, _uid)
    RETURNING id INTO _pid;

  UPDATE public.customers
    SET balance = GREATEST(balance - _amount, 0), updated_at = now()
    WHERE id = _customer_id;

  INSERT INTO public.audit_logs (shop_id, actor_id, action, entity_type, entity_id, meta)
    VALUES (_shop, _uid, 'payment', 'customer', _customer_id,
            jsonb_build_object('amount', _amount, 'method', _method));

  RETURN _pid;
END; $$;
