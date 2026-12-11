CREATE OR REPLACE FUNCTION public.can_edit_credit_items() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT auth.uid() IS NOT NULL AND (public.is_shop_admin() OR EXISTS (SELECT 1 FROM public.my_modules() m WHERE m = 'credit-items-edit'));
$$;
REVOKE EXECUTE ON FUNCTION public.can_edit_credit_items() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_credit_items() TO authenticated, service_role;
DO $migration$
DECLARE old_definition text; new_definition text;
BEGIN
 SELECT pg_get_functiondef('public.edit_credit_sale(uuid,jsonb,jsonb,numeric,text)'::regprocedure) INTO old_definition;
 new_definition := replace(old_definition, 'IF _uid IS NULL OR NOT public.is_shop_admin() THEN RAISE EXCEPTION ''Only admins can edit credit items''; END IF;', 'IF _uid IS NULL OR NOT public.can_edit_credit_items() THEN RAISE EXCEPTION ''You do not have permission to edit credit items''; END IF;');
 IF new_definition = old_definition THEN RAISE EXCEPTION 'Credit authorization guard did not match'; END IF;
 EXECUTE new_definition;
END
$migration$;
CREATE POLICY "customers insert with customers access" ON public.customers FOR INSERT TO authenticated WITH CHECK (
 shop_id = public.current_shop_id() AND balance = 0 AND EXISTS (SELECT 1 FROM public.my_modules() m WHERE m = 'customers')
);
ALTER POLICY "role_modules manage" ON public.role_modules USING (
 shop_id = public.current_shop_id() AND public.is_shop_manager() AND (module <> 'credit-items-edit' OR public.is_shop_admin())
) WITH CHECK (
 shop_id = public.current_shop_id() AND public.is_shop_manager() AND (module <> 'credit-items-edit' OR public.is_shop_admin())
);