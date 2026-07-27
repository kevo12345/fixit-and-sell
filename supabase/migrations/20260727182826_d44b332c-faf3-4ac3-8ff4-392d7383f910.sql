DROP POLICY IF EXISTS "expenses manage" ON public.expenses;

CREATE POLICY "expenses insert shop" ON public.expenses
  FOR INSERT TO authenticated
  WITH CHECK (shop_id = current_shop_id());

CREATE POLICY "expenses update manager" ON public.expenses
  FOR UPDATE TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager())
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());

CREATE POLICY "expenses delete manager" ON public.expenses
  FOR DELETE TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager());