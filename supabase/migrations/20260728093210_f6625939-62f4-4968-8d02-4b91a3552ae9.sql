
-- 1) Fix set_user_role: same-shop check + block super_admin assignment
CREATE OR REPLACE FUNCTION public.set_user_role(_user_id uuid, _role app_role)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _caller_shop uuid;
  _target_shop uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF NOT public.is_shop_manager() THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF _role = 'super_admin' THEN
    RAISE EXCEPTION 'super_admin cannot be assigned via this function';
  END IF;
  SELECT shop_id INTO _caller_shop FROM public.profiles WHERE id = auth.uid();
  SELECT shop_id INTO _target_shop FROM public.profiles WHERE id = _user_id;
  IF _caller_shop IS NULL OR _target_shop IS NULL OR _caller_shop <> _target_shop THEN
    RAISE EXCEPTION 'target user is not in your shop';
  END IF;
  -- Never demote/alter a super_admin via this path
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'super_admin') THEN
    RAISE EXCEPTION 'cannot modify a super_admin via this function';
  END IF;
  DELETE FROM public.user_roles WHERE user_id = _user_id;
  INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, _role);
END $function$;

-- 2) Revoke direct EXECUTE from anon/authenticated so it's only reachable via server (service_role) code paths
REVOKE EXECUTE ON FUNCTION public.set_user_role(uuid, app_role) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, app_role) TO service_role;

-- 3) Restrict audit_logs read policy to authenticated role
DROP POLICY IF EXISTS "audit read shop" ON public.audit_logs;
CREATE POLICY "audit read shop"
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING ((shop_id = public.current_shop_id()) OR public.is_super_admin());
