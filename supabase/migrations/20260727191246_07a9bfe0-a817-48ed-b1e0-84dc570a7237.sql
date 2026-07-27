
CREATE OR REPLACE FUNCTION public.shop_admins()
RETURNS TABLE(full_name text, email text, phone text, role app_role)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.full_name, e.email, e.phone, e.role
  FROM public.employees e
  WHERE e.shop_id = public.current_shop_id()
    AND e.is_active
    AND e.role IN ('admin','manager')
  ORDER BY (e.role = 'admin') DESC, e.full_name;
$$;

REVOKE EXECUTE ON FUNCTION public.shop_admins() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shop_admins() TO authenticated;
