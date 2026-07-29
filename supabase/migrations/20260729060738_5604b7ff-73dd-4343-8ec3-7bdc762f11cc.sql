
-- 1) Revoke EXECUTE on internal SECURITY DEFINER helpers from client roles
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.current_shop_id() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_shop_manager() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_super_admin() FROM anon, authenticated;

-- 2) Sales: allow managers to update/void within their shop
CREATE POLICY "sales update manager"
ON public.sales FOR UPDATE TO authenticated
USING (shop_id = public.current_shop_id() AND public.is_shop_manager())
WITH CHECK (shop_id = public.current_shop_id() AND public.is_shop_manager());

CREATE POLICY "sales delete manager"
ON public.sales FOR DELETE TO authenticated
USING (shop_id = public.current_shop_id() AND public.is_shop_manager());

-- 3) Quotation items: add explicit shop-scoped policies (in addition to parent EXISTS check)
DROP POLICY IF EXISTS "quotation_items shop access" ON public.quotation_items;

CREATE POLICY "quotation_items select shop"
ON public.quotation_items FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.quotations q
    WHERE q.id = quotation_items.quotation_id
      AND (q.shop_id = public.current_shop_id() OR public.is_super_admin())
  )
);

CREATE POLICY "quotation_items insert shop"
ON public.quotation_items FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.quotations q
    WHERE q.id = quotation_items.quotation_id
      AND q.shop_id = public.current_shop_id()
  )
);

CREATE POLICY "quotation_items update shop"
ON public.quotation_items FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.quotations q
    WHERE q.id = quotation_items.quotation_id
      AND q.shop_id = public.current_shop_id()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.quotations q
    WHERE q.id = quotation_items.quotation_id
      AND q.shop_id = public.current_shop_id()
  )
);

CREATE POLICY "quotation_items delete shop"
ON public.quotation_items FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.quotations q
    WHERE q.id = quotation_items.quotation_id
      AND q.shop_id = public.current_shop_id()
  )
);
