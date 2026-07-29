CREATE OR REPLACE FUNCTION public.super_assign_user_shop(_user_id uuid, _shop_id uuid, _role app_role)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'forbidden: super admin only'; END IF;
  IF _role = 'super_admin' THEN RAISE EXCEPTION 'super_admin cannot be assigned via this function'; END IF;
  IF _user_id IS NULL OR _shop_id IS NULL THEN RAISE EXCEPTION 'user and shop are required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.shops WHERE id = _shop_id) THEN RAISE EXCEPTION 'shop not found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = _user_id) THEN RAISE EXCEPTION 'user not found'; END IF;

  INSERT INTO public.profiles (id, shop_id)
    VALUES (_user_id, _shop_id)
    ON CONFLICT (id) DO UPDATE SET shop_id = EXCLUDED.shop_id, updated_at = now();

  DELETE FROM public.user_roles WHERE user_id = _user_id AND role <> 'super_admin';
  INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, _role) ON CONFLICT DO NOTHING;

  INSERT INTO public.audit_logs (shop_id, actor_id, action, entity_type, entity_id, meta)
    VALUES (_shop_id, auth.uid(), 'super_assign', 'user', _user_id,
            jsonb_build_object('role', _role, 'shop_id', _shop_id));
END $$;

REVOKE EXECUTE ON FUNCTION public.super_assign_user_shop(uuid, uuid, app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_assign_user_shop(uuid, uuid, app_role) TO authenticated;

-- List helpers for the super-admin UI
CREATE OR REPLACE FUNCTION public.super_list_shops()
RETURNS TABLE(id uuid, name text, owner_id uuid, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT s.id, s.name, s.owner_id, s.created_at FROM public.shops s
  WHERE public.is_super_admin()
  ORDER BY s.name;
$$;

CREATE OR REPLACE FUNCTION public.super_list_users()
RETURNS TABLE(id uuid, email text, full_name text, shop_id uuid, shop_name text, roles app_role[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT u.id, u.email::text, p.full_name, p.shop_id, s.name AS shop_name,
    COALESCE(ARRAY(SELECT ur.role FROM public.user_roles ur WHERE ur.user_id = u.id ORDER BY ur.role), '{}'::app_role[]) AS roles
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  LEFT JOIN public.shops s ON s.id = p.shop_id
  WHERE public.is_super_admin()
  ORDER BY u.created_at DESC;
$$;

REVOKE EXECUTE ON FUNCTION public.super_list_shops() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_list_shops() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.super_list_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_list_users() TO authenticated;