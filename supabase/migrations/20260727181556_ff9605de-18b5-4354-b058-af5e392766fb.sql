
-- 1. customers: restrict writes to managers, keep read for all shop staff
DROP POLICY IF EXISTS "customers manage" ON public.customers;
CREATE POLICY "customers insert manager" ON public.customers
  FOR INSERT TO authenticated
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());
CREATE POLICY "customers update manager" ON public.customers
  FOR UPDATE TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager())
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());
CREATE POLICY "customers delete manager" ON public.customers
  FOR DELETE TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager());

-- 2. profiles: restrict SELECT to same shop or self
DROP POLICY IF EXISTS "profiles read all authed" ON public.profiles;
CREATE POLICY "profiles read same shop or self" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR shop_id = current_shop_id());

-- 3. sale_items: explicit restrictive deny for UPDATE/DELETE (sales are immutable)
CREATE POLICY "sale_items no update" ON public.sale_items
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY "sale_items no delete" ON public.sale_items
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (false);

-- 4. Revoke EXECUTE on internal trigger + admin-only SECURITY DEFINER functions
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tg_touch_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.post_sale_journal() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.post_po_journal() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.post_expense_journal() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.post_customer_payment_journal() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seed_default_accounts(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.acct(uuid, text) FROM PUBLIC, anon, authenticated;

-- 5. Revoke anon EXECUTE on all remaining SECURITY DEFINER functions (only authenticated should call them)
REVOKE EXECUTE ON FUNCTION public.checkout_sale(jsonb, text, text, numeric, numeric, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.receive_purchase_order(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.record_customer_payment(uuid, numeric, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.record_stock_adjustment(uuid, numeric, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.account_balances(date, date) FROM anon;
REVOKE EXECUTE ON FUNCTION public.current_shop_id() FROM anon;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_shop_manager() FROM anon;
