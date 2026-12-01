CREATE OR REPLACE FUNCTION public.record_stock_adjustment(_product_id uuid, _qty_delta numeric, _reason text, _note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _uid uuid := auth.uid(); _shop uuid; _wh uuid; _adj_id uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF NOT (public.is_shop_manager() OR EXISTS (SELECT 1 FROM public.my_modules() m WHERE m = 'stock-adjustments')) THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT shop_id INTO _shop FROM public.profiles WHERE id = _uid;
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = _product_id AND shop_id = _shop) THEN RAISE EXCEPTION 'product not found'; END IF;
  _wh := (SELECT id FROM public.warehouses WHERE shop_id = _shop AND is_default LIMIT 1);
  INSERT INTO public.inventory_adjustments (shop_id, warehouse_id, product_id, qty_delta, reason, note, created_by)
    VALUES (_shop, _wh, _product_id, _qty_delta, _reason, _note, _uid) RETURNING id INTO _adj_id;
  UPDATE public.products SET stock = GREATEST(stock + _qty_delta, 0), updated_at = now() WHERE id = _product_id AND shop_id = _shop;
  INSERT INTO public.stock_movements (shop_id, warehouse_id, product_id, qty_delta, reason, reference_type, reference_id, note, created_by)
    VALUES (_shop, _wh, _product_id, _qty_delta, 'adjustment', 'adjustment', _adj_id, _note, _uid);
  INSERT INTO public.audit_logs (shop_id, actor_id, action, entity_type, entity_id, meta)
    VALUES (_shop, _uid, 'adjust', 'product', _product_id, jsonb_build_object('delta', _qty_delta, 'reason', _reason));
  RETURN _adj_id;
END; $function$;