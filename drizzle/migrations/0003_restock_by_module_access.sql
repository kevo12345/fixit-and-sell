CREATE POLICY "po insert with restock access" ON public.purchase_orders FOR INSERT TO authenticated
WITH CHECK (shop_id = public.current_shop_id() AND EXISTS (SELECT 1 FROM public.my_modules() m WHERE m IN ('stock-movements','purchase-orders')));
CREATE POLICY "po_items insert with restock access" ON public.purchase_order_items FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.purchase_orders p WHERE p.id = purchase_order_id AND p.shop_id = public.current_shop_id())
 AND EXISTS (SELECT 1 FROM public.my_modules() m WHERE m IN ('stock-movements','purchase-orders')));