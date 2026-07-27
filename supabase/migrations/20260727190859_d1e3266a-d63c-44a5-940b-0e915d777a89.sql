
CREATE OR REPLACE FUNCTION public.sync_my_employee_role()
RETURNS TABLE(linked boolean, role app_role, shop_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _email text;
  _emp public.employees%ROWTYPE;
BEGIN
  IF _uid IS NULL THEN
    RETURN QUERY SELECT false, NULL::app_role, NULL::uuid;
    RETURN;
  END IF;

  SELECT email INTO _email FROM auth.users WHERE id = _uid;

  -- Prefer an employee already linked to this user, else match by email
  SELECT * INTO _emp FROM public.employees
    WHERE user_id = _uid AND is_active
    ORDER BY updated_at DESC LIMIT 1;

  IF NOT FOUND AND _email IS NOT NULL THEN
    SELECT * INTO _emp FROM public.employees
      WHERE user_id IS NULL AND is_active AND lower(email) = lower(_email)
      ORDER BY created_at ASC LIMIT 1;
    IF FOUND THEN
      UPDATE public.employees SET user_id = _uid, updated_at = now() WHERE id = _emp.id;
    END IF;
  END IF;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::app_role, NULL::uuid;
    RETURN;
  END IF;

  -- Move the user's profile into the employer shop
  UPDATE public.profiles SET shop_id = _emp.shop_id, updated_at = now() WHERE id = _uid;

  -- Sync the role
  DELETE FROM public.user_roles WHERE user_id = _uid;
  INSERT INTO public.user_roles (user_id, role) VALUES (_uid, _emp.role);

  RETURN QUERY SELECT true, _emp.role, _emp.shop_id;
END $$;

REVOKE EXECUTE ON FUNCTION public.sync_my_employee_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_my_employee_role() TO authenticated;
