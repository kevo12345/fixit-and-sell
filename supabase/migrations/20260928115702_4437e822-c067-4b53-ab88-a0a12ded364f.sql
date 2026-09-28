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

  _wh := COALESCE((SELECT id FROM public.warehouses WHERE id = _po.warehouse_id AND shop_id = _shop),
    (SELECT id FROM public.warehouses WHERE shop_id = _shop AND is_default LIMIT 1));

  FOR _item IN SELECT * FROM public.purchase_order_items WHERE purchase_order_id = _po.id LOOP
    IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = _item.product_id AND shop_id = _shop) THEN
      CONTINUE;
    END IF;
    UPDATE public.products
      SET stock = stock + _item.quantity, cost = _item.unit_cost, updated_at = now()
      WHERE id = _item.product_id AND shop_id = _shop;

    INSERT INTO public.stock_movements
      (shop_id, warehouse_id, product_id, qty_delta, reason, reference_type, reference_id, unit_cost, created_by)
    VALUES (_shop, _wh, _item.product_id, _item.quantity, 'purchase', 'purchase_order', _po.id, _item.unit_cost, _uid);

    UPDATE public.purchase_order_items SET received_qty = _item.quantity WHERE id = _item.id;
  END LOOP;

  UPDATE public.purchase_orders SET status = 'received', received_at = now() WHERE id = _po.id;

  IF _po.supplier_id IS NOT NULL THEN
    UPDATE public.suppliers SET balance = balance + _po.total
      WHERE id = _po.supplier_id AND shop_id = _shop;
  END IF;

  INSERT INTO public.audit_logs (shop_id, actor_id, action, entity_type, entity_id, meta)
    VALUES (_shop, _uid, 'receive', 'purchase_order', _po.id,
            jsonb_build_object('total', _po.total, 'po_number', _po.po_number));
END; $$;

CREATE OR REPLACE FUNCTION public.record_stock_adjustment(_product_id uuid, _qty_delta numeric, _reason text, _note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _shop uuid; _wh uuid; _adj_id uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF NOT public.is_shop_manager() THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT shop_id INTO _shop FROM public.profiles WHERE id = _uid;
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = _product_id AND shop_id = _shop) THEN
    RAISE EXCEPTION 'product not found';
  END IF;
  _wh := (SELECT id FROM public.warehouses WHERE shop_id = _shop AND is_default LIMIT 1);

  INSERT INTO public.inventory_adjustments (shop_id, warehouse_id, product_id, qty_delta, reason, note, created_by)
    VALUES (_shop, _wh, _product_id, _qty_delta, _reason, _note, _uid) RETURNING id INTO _adj_id;

  UPDATE public.products SET stock = GREATEST(stock + _qty_delta, 0), updated_at = now()
    WHERE id = _product_id AND shop_id = _shop;

  INSERT INTO public.stock_movements
    (shop_id, warehouse_id, product_id, qty_delta, reason, reference_type, reference_id, note, created_by)
  VALUES (_shop, _wh, _product_id, _qty_delta, 'adjustment', 'adjustment', _adj_id, _note, _uid);

  INSERT INTO public.audit_logs (shop_id, actor_id, action, entity_type, entity_id, meta)
    VALUES (_shop, _uid, 'adjust', 'product', _product_id,
            jsonb_build_object('delta', _qty_delta, 'reason', _reason));
  RETURN _adj_id;
END; $$;