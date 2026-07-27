DROP POLICY IF EXISTS "audit read shop" ON public.audit_logs;
CREATE POLICY "audit read shop" ON public.audit_logs FOR SELECT
USING (shop_id = current_shop_id() OR public.is_super_admin());