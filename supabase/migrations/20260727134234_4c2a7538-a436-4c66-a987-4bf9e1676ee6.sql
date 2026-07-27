
CREATE OR REPLACE FUNCTION public.checkout_sale(
  _items JSONB,
  _payment_method TEXT,
  _customer_name TEXT,
  _tax NUMERIC,
  _discount NUMERIC
) RETURNS TABLE (sale_id UUID, receipt_number TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid UUID := auth.uid();
  _sale public.sales%ROWTYPE;
  _item JSONB;
  _prod public.products%ROWTYPE;
  _qty NUMERIC;
  _sub NUMERIC := 0;
  _line_sub NUMERIC;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'no items'; END IF;

  INSERT INTO public.sales (cashier_id, customer_name, payment_method, tax, discount)
  VALUES (_uid, NULLIF(_customer_name,''), COALESCE(_payment_method,'cash'), COALESCE(_tax,0), COALESCE(_discount,0))
  RETURNING * INTO _sale;

  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    SELECT * INTO _prod FROM public.products WHERE id = (_item->>'product_id')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'product not found: %', _item->>'product_id'; END IF;
    _qty := (_item->>'quantity')::numeric;
    IF _qty <= 0 THEN RAISE EXCEPTION 'invalid qty'; END IF;
    _line_sub := _qty * _prod.price;
    _sub := _sub + _line_sub;

    INSERT INTO public.sale_items (sale_id, product_id, product_name, quantity, unit_price, subtotal)
    VALUES (_sale.id, _prod.id, _prod.name, _qty, _prod.price, _line_sub);

    UPDATE public.products SET stock = GREATEST(stock - _qty, 0) WHERE id = _prod.id;
  END LOOP;

  UPDATE public.sales
    SET subtotal = _sub, total = _sub + COALESCE(_tax,0) - COALESCE(_discount,0)
    WHERE id = _sale.id
    RETURNING * INTO _sale;

  RETURN QUERY SELECT _sale.id, _sale.receipt_number;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.checkout_sale(JSONB,TEXT,TEXT,NUMERIC,NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkout_sale(JSONB,TEXT,TEXT,NUMERIC,NUMERIC) TO authenticated;
