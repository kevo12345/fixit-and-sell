
-- 1) profiles: prevent shop_id change on self-update
DROP POLICY IF EXISTS "profiles update own" ON public.profiles;
CREATE POLICY "profiles update own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND shop_id IS NOT DISTINCT FROM (SELECT shop_id FROM public.profiles WHERE id = auth.uid())
  );

-- 2) customer_payments: manager-scoped update/delete
DROP POLICY IF EXISTS "payments update manager" ON public.customer_payments;
DROP POLICY IF EXISTS "payments delete manager" ON public.customer_payments;
CREATE POLICY "payments update manager" ON public.customer_payments
  FOR UPDATE TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager())
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());
CREATE POLICY "payments delete manager" ON public.customer_payments
  FOR DELETE TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager());

-- 3) Revoke EXECUTE on internal SECURITY DEFINER helpers from signed-in users.
-- These are only invoked by other SECURITY DEFINER functions/triggers (which run as owner)
-- and do not need direct client access.
REVOKE EXECUTE ON FUNCTION public.acct(uuid, text) FROM PUBLIC, anon, authenticated;
