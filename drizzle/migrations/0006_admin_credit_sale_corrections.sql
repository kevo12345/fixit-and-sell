CREATE OR REPLACE FUNCTION public.edit_credit_sale(_sale_id uuid, _items jsonb, _expected_items jsonb, _expected_total numeric, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid(); _shop uuid := public.current_shop_id();
  _sale public.sales%ROWTYPE; _cust public.customers%ROWTYPE;
  _prod public.products%ROWTYPE; _old jsonb; _new jsonb; _item jsonb;
  _qty numeric; _price numeric; _old_qty numeric; _new_qty numeric;
  _sub numeric := 0; _total numeric; _delta numeric; _cost_delta numeric := 0;
  _je uuid; _wh uuid; _record record; _acct uuid;
BEGIN
  IF _uid IS NULL OR NOT public.is_shop_admin() THEN RAISE EXCEPTION 'Only admins can edit credit items'; END IF;
  IF length(trim(coalesce(_reason,''))) = 0 THEN RAISE EXCEPTION 'Enter a reason for this change'; END IF;
  IF jsonb_typeof(_items) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid items'; END IF;
  IF jsonb_array_length(_items) = 0 OR jsonb_array_length(_items) > 500 THEN RAISE EXCEPTION 'Keep at least one item (maximum 500)'; END IF;
  SELECT * INTO _sale FROM public.sales WHERE id=_sale_id AND shop_id=_shop;
  IF NOT FOUND OR _sale.payment_method <> 'credit' OR _sale.status <> 'completed' OR _sale.customer_id IS NULL OR _sale.total <= 0 THEN RAISE EXCEPTION 'Completed credit sale not found'; END IF;
  SELECT * INTO _cust FROM public.customers WHERE id=_sale.customer_id AND shop_id=_shop FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer not found'; END IF;
  SELECT * INTO _sale FROM public.sales WHERE id=_sale_id AND shop_id=_shop FOR UPDATE;
  IF NOT FOUND OR _sale.payment_method <> 'credit' OR _sale.status <> 'completed' OR _sale.customer_id <> _cust.id THEN RAISE EXCEPTION 'Sale changed; reopen it'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'product_id',product_id,'product_name',product_name,'quantity',quantity,'unit_price',unit_price,'subtotal',subtotal) ORDER BY id),'[]'::jsonb) INTO _old FROM public.sale_items WHERE sale_id=_sale_id;
  IF _expected_total IS DISTINCT FROM _sale.total OR _expected_items IS DISTINCT FROM _old THEN RAISE EXCEPTION 'Sale changed; reopen it before saving'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_old) x WHERE x->>'product_id' IS NULL) THEN RAISE EXCEPTION 'A sold product was deleted; this sale cannot be changed safely'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_items) x GROUP BY x->>'product_id' HAVING count(*)>1) THEN RAISE EXCEPTION 'Each product must appear once'; END IF;
  PERFORM p.id FROM public.products p WHERE p.shop_id=_shop AND p.id IN (SELECT (x->>'product_id')::uuid FROM jsonb_array_elements(_old || _items) x) ORDER BY p.id FOR UPDATE;
  FOR _item IN SELECT value FROM jsonb_array_elements(_items) LOOP
    _qty := (_item->>'quantity')::numeric; _price := (_item->>'unit_price')::numeric;
    IF _qty IS NULL OR _qty<=0 OR _qty::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Quantity must be greater than zero'; END IF;
    IF _price IS NULL OR _price<0 OR _price::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'Invalid unit price'; END IF;
    SELECT * INTO _prod FROM public.products WHERE id=(_item->>'product_id')::uuid AND shop_id=_shop;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found in this business'; END IF;
    IF NOT _prod.allow_fractional AND _qty<>trunc(_qty) THEN RAISE EXCEPTION 'Fractional quantity is not allowed for %',_prod.name; END IF;
    _sub := _sub + round(_qty*_price,2);
  END LOOP;
  _total := _sub + _sale.tax - _sale.discount; _delta := _total-_sale.total;
  IF _total<=0 THEN RAISE EXCEPTION 'Revised total must be greater than zero'; END IF;
  IF _cust.balance+_delta<0 THEN RAISE EXCEPTION 'This change exceeds unpaid credit; handle the refund separately'; END IF;
  IF _delta>0 AND _cust.credit_limit>0 AND _cust.balance+_delta>_cust.credit_limit THEN RAISE EXCEPTION 'Customer credit limit exceeded'; END IF;
  _wh := (SELECT warehouse_id FROM public.stock_movements WHERE shop_id=_shop AND reference_type='sale' AND reference_id=_sale_id ORDER BY created_at LIMIT 1);
  FOR _prod IN SELECT * FROM public.products p WHERE p.shop_id=_shop AND p.id IN (SELECT (x->>'product_id')::uuid FROM jsonb_array_elements(_old || _items) x) ORDER BY p.id LOOP
    SELECT coalesce(sum((x->>'quantity')::numeric),0) INTO _old_qty FROM jsonb_array_elements(_old) x WHERE (x->>'product_id')::uuid=_prod.id;
    SELECT coalesce(sum((x->>'quantity')::numeric),0) INTO _new_qty FROM jsonb_array_elements(_items) x WHERE (x->>'product_id')::uuid=_prod.id;
    IF _new_qty>_old_qty AND _prod.stock+_old_qty-_new_qty<0 THEN RAISE EXCEPTION 'Not enough stock for %',_prod.name; END IF;
    IF _old_qty<>_new_qty THEN
      UPDATE public.products SET stock=stock+_old_qty-_new_qty,updated_at=now() WHERE id=_prod.id;
      INSERT INTO public.stock_movements(shop_id,warehouse_id,product_id,qty_delta,reason,reference_type,reference_id,unit_cost,note,created_by)
      VALUES(_shop,_wh,_prod.id,_old_qty-_new_qty,'credit correction','sale',_sale_id,_prod.cost,_reason,_uid);
      _cost_delta := _cost_delta+(_new_qty-_old_qty)*_prod.cost;
    END IF;
  END LOOP;
  DELETE FROM public.sale_items WHERE sale_id=_sale_id;
  INSERT INTO public.sale_items(sale_id,product_id,product_name,quantity,unit_price,subtotal)
  SELECT _sale_id,p.id,p.name,(x->>'quantity')::numeric,(x->>'unit_price')::numeric,round((x->>'quantity')::numeric*(x->>'unit_price')::numeric,2)
  FROM jsonb_array_elements(_items) x JOIN public.products p ON p.id=(x->>'product_id')::uuid AND p.shop_id=_shop;
  UPDATE public.sales SET subtotal=_sub,total=_total WHERE id=_sale_id;
  UPDATE public.customers SET balance=balance+_delta,updated_at=now() WHERE id=_cust.id;
  IF _delta<>0 OR _cost_delta<>0 THEN
    INSERT INTO public.journal_entries(shop_id,memo,source_type,source_id,created_by) VALUES(_shop,'Credit correction '||_sale.receipt_number||': '||_reason,'credit_correction',_sale_id,_uid) RETURNING id INTO _je;
    FOR _record IN SELECT * FROM (VALUES('1100',_delta),('4000',-_delta),('5000',_cost_delta),('1200',-_cost_delta)) AS v(code,amount) LOOP
      IF _record.amount<>0 THEN
        _acct := public.acct(_shop,_record.code);
        IF _acct IS NULL THEN RAISE EXCEPTION 'Required accounting account is missing'; END IF;
        INSERT INTO public.journal_lines(journal_entry_id,account_id,debit,credit) VALUES(_je,_acct,greatest(_record.amount,0),greatest(-_record.amount,0));
      END IF;
    END LOOP;
  END IF;
  SELECT jsonb_agg(jsonb_build_object('product_id',product_id,'product_name',product_name,'quantity',quantity,'unit_price',unit_price,'subtotal',subtotal) ORDER BY id) INTO _new FROM public.sale_items WHERE sale_id=_sale_id;
  INSERT INTO public.audit_logs(shop_id,actor_id,action,entity_type,entity_id,meta) VALUES(_shop,_uid,'edit_credit_items','sale',_sale_id,jsonb_build_object('reason',_reason,'before',_old,'after',_new,'old_total',_sale.total,'new_total',_total,'balance_change',_delta));
END;
$$;
REVOKE ALL ON FUNCTION public.edit_credit_sale(uuid,jsonb,jsonb,numeric,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.edit_credit_sale(uuid,jsonb,jsonb,numeric,text) TO authenticated,service_role;