
-- 1) checkout_price_override: enforce allow_price_edit and max_discount_percent server-side
CREATE OR REPLACE FUNCTION public.checkout_sale(_items jsonb, _payment_method text, _customer_name text, _tax numeric, _discount numeric, _customer_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(sale_id uuid, receipt_number text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _shop uuid; _wh uuid;
  _sale public.sales%ROWTYPE;
  _cust public.customers%ROWTYPE;
  _item jsonb; _prod public.products%ROWTYPE;
  _qty numeric; _sub numeric := 0; _line_sub numeric; _total numeric;
  _cname text; _unit_price numeric; _min_price numeric;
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

    _unit_price := COALESCE(NULLIF(_item->>'unit_price','')::numeric, _prod.price);
    IF _unit_price < 0 THEN RAISE EXCEPTION 'invalid unit price'; END IF;

    -- Enforce price-edit / max-discount rules server-side
    IF _unit_price <> _prod.price THEN
      IF NOT COALESCE(_prod.allow_price_edit, false) THEN
        -- Price overrides not allowed for this product
        _unit_price := _prod.price;
      ELSE
        _min_price := _prod.price * (1 - COALESCE(_prod.max_discount_percent,0) / 100.0);
        IF _unit_price < _min_price THEN
          RAISE EXCEPTION 'unit price for % below allowed minimum (min: %)', _prod.name, _min_price;
        END IF;
        IF _unit_price > _prod.price THEN
          -- Do not allow upward markup via override
          _unit_price := _prod.price;
        END IF;
      END IF;
    END IF;

    _line_sub := _qty * _unit_price;
    _sub := _sub + _line_sub;

    INSERT INTO public.sale_items (sale_id, product_id, product_name, quantity, unit_price, subtotal)
    VALUES (_sale.id, _prod.id, _prod.name, _qty, _unit_price, _line_sub);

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
END; $function$;

-- 2) products_write_no_manager: restrict product writes to managers
DROP POLICY IF EXISTS "products write shop" ON public.products;
DROP POLICY IF EXISTS "products manage" ON public.products;
DROP POLICY IF EXISTS "products insert" ON public.products;
DROP POLICY IF EXISTS "products update" ON public.products;
DROP POLICY IF EXISTS "products delete" ON public.products;

CREATE POLICY "products manage managers"
  ON public.products FOR ALL
  TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager())
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());

-- 3) reserved_super_admins: restrict SELECT to super admins only
DROP POLICY IF EXISTS "authenticated read reserved" ON public.reserved_super_admins;
CREATE POLICY "super admin read reserved"
  ON public.reserved_super_admins FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

-- 4) SECURITY DEFINER function executable: revoke EXECUTE from anon and authenticated on
--    functions that must NOT be called directly (triggers, seeds, internal helpers).
--    Client-callable RPCs keep authenticated EXECUTE.
REVOKE EXECUTE ON FUNCTION public.acct(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seed_default_accounts(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seed_default_role_modules(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.post_sale_journal() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.post_expense_journal() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.post_po_journal() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.post_customer_payment_journal() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tg_protect_reserved_profile() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tg_protect_reserved_employee() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tg_protect_reserved_super_admin_role() FROM PUBLIC, anon, authenticated;

-- Also revoke anon from user-callable RPCs (only authenticated users should call them)
REVOKE EXECUTE ON FUNCTION public.checkout_sale(jsonb, text, text, numeric, numeric, uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.convert_quotation_to_sale(uuid, text) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.receive_purchase_order(uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.record_customer_payment(uuid, numeric, text, text) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.record_stock_adjustment(uuid, numeric, text, text) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.set_user_role(uuid, app_role) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.sync_my_employee_role() FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.my_modules() FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.account_balances(date, date) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.shop_admins() FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_super_admin() FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_shop_manager() FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.current_shop_id() FROM anon, PUBLIC;
