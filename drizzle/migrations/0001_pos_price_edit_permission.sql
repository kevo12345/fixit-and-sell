CREATE OR REPLACE FUNCTION public.can_edit_pos_price()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT public.is_shop_manager() OR EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.role_modules rm ON rm.role = ur.role
    WHERE ur.user_id = auth.uid() AND rm.shop_id = public.current_shop_id() AND rm.module = 'pos-price-edit');
$$;

CREATE OR REPLACE FUNCTION public.checkout_sale(_items jsonb, _payment_method text, _customer_name text, _tax numeric, _discount numeric, _customer_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(sale_id uuid, receipt_number text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _shop uuid; _wh uuid;
  _sale public.sales%ROWTYPE;
  _cust public.customers%ROWTYPE;
  _item jsonb; _prod public.products%ROWTYPE;
  _qty numeric; _sub numeric := 0; _line_sub numeric; _total numeric;
  _cname text; _unit_price numeric; _can_edit boolean;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  SELECT shop_id INTO _shop FROM public.profiles WHERE id = _uid;
  IF _shop IS NULL THEN RAISE EXCEPTION 'no shop'; END IF;
  IF jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'no items'; END IF;
  _can_edit := public.can_edit_pos_price();
  _wh := (SELECT id FROM public.warehouses WHERE shop_id = _shop AND is_default LIMIT 1);
  _cname := NULLIF(_customer_name,'');

  IF _payment_method = 'credit' THEN
    IF _customer_id IS NULL THEN RAISE EXCEPTION 'credit sale requires a customer'; END IF;
    SELECT * INTO _cust FROM public.customers WHERE id = _customer_id AND shop_id = _shop FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'customer not found'; END IF;
    _cname := _cust.name;
  END IF;

  INSERT INTO public.sales (shop_id, cashier_id, customer_id, customer_name, payment_method, tax, discount)
  VALUES (_shop, _uid, _customer_id, _cname, COALESCE(_payment_method,'cash'), COALESCE(_tax,0), COALESCE(_discount,0))
  RETURNING * INTO _sale;

  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    SELECT * INTO _prod FROM public.products
      WHERE id = (_item->>'product_id')::uuid AND shop_id = _shop FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'product not found: %', _item->>'product_id'; END IF;
    _qty := (_item->>'quantity')::numeric;
    IF _qty <= 0 THEN RAISE EXCEPTION 'invalid qty'; END IF;

    _unit_price := COALESCE(NULLIF(_item->>'unit_price','')::numeric, _prod.price);
    IF _unit_price < 0 THEN RAISE EXCEPTION 'invalid unit price'; END IF;
    IF _unit_price <> _prod.price AND NOT _can_edit THEN
      _unit_price := _prod.price;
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
    UPDATE public.customers SET balance = balance + _total, updated_at = now() WHERE id = _cust.id;
  END IF;

  UPDATE public.sales SET subtotal = _sub, total = _total WHERE id = _sale.id RETURNING * INTO _sale;
  RETURN QUERY SELECT _sale.id, _sale.receipt_number;
END; $function$;