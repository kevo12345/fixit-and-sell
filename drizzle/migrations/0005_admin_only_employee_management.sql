CREATE OR REPLACE FUNCTION public.is_shop_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text IN ('admin','super_admin'));
$$;
REVOKE ALL ON FUNCTION public.is_shop_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_shop_admin() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_user_role(_user_id uuid, _role app_role)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _caller_shop uuid; _target_shop uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF NOT public.is_shop_admin() THEN RAISE EXCEPTION 'Only admins can change user roles'; END IF;
  IF _role = 'super_admin' THEN RAISE EXCEPTION 'super_admin cannot be assigned via this function'; END IF;
  SELECT shop_id INTO _caller_shop FROM public.profiles WHERE id = auth.uid();
  SELECT shop_id INTO _target_shop FROM public.profiles WHERE id = _user_id;
  IF _caller_shop IS NULL OR _target_shop IS NULL OR _caller_shop <> _target_shop THEN
    RAISE EXCEPTION 'target user is not in your shop';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'super_admin') THEN
    RAISE EXCEPTION 'cannot modify a super_admin via this function';
  END IF;
  DELETE FROM public.user_roles WHERE user_id = _user_id;
  INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, _role);
END $function$;
REVOKE EXECUTE ON FUNCTION public.set_user_role(uuid, app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, app_role) TO authenticated, service_role;

DROP POLICY IF EXISTS "employees manage" ON public.employees;
CREATE POLICY "employees admin insert" ON public.employees FOR INSERT TO authenticated
  WITH CHECK (shop_id = public.current_shop_id() AND public.is_shop_admin());
CREATE POLICY "employees admin update" ON public.employees FOR UPDATE TO authenticated
  USING (shop_id = public.current_shop_id() AND public.is_shop_admin())
  WITH CHECK (shop_id = public.current_shop_id() AND public.is_shop_admin());
CREATE POLICY "employees admin delete" ON public.employees FOR DELETE TO authenticated
  USING (shop_id = public.current_shop_id() AND public.is_shop_admin());