ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'premium';
ALTER TABLE public.shops DROP CONSTRAINT IF EXISTS shops_plan_check;
ALTER TABLE public.shops ADD CONSTRAINT shops_plan_check CHECK (plan IN ('starter','premium','enterprise'));

CREATE TABLE IF NOT EXISTS public.account_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name text NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  plan text NOT NULL DEFAULT 'starter' CHECK (plan IN ('starter','premium','enterprise')),
  message text,
  temp_password text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','activated','rejected')),
  shop_id uuid REFERENCES public.shops(id),
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT INSERT ON public.account_requests TO anon, authenticated;
GRANT SELECT, UPDATE ON public.account_requests TO authenticated;
GRANT ALL ON public.account_requests TO service_role;
REVOKE SELECT (temp_password) ON public.account_requests FROM anon, authenticated;

ALTER TABLE public.account_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can request an account" ON public.account_requests;
CREATE POLICY "Anyone can request an account"
  ON public.account_requests FOR INSERT
  TO anon, authenticated
  WITH CHECK (status = 'pending' AND shop_id IS NULL AND reviewed_by IS NULL);

DROP POLICY IF EXISTS "Super admin reads requests" ON public.account_requests;
CREATE POLICY "Super admin reads requests"
  ON public.account_requests FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

DROP POLICY IF EXISTS "Super admin updates requests" ON public.account_requests;
CREATE POLICY "Super admin updates requests"
  ON public.account_requests FOR UPDATE
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

DROP TRIGGER IF EXISTS touch_account_requests ON public.account_requests;
CREATE TRIGGER touch_account_requests
  BEFORE UPDATE ON public.account_requests
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

CREATE INDEX IF NOT EXISTS account_requests_status_idx ON public.account_requests(status, created_at DESC);

CREATE OR REPLACE FUNCTION public.apply_plan_modules(_shop uuid, _plan text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  blocked text[] := ARRAY['employees','role-permissions','profit-loss','balance-sheet','chart-of-accounts','journal','customers','quotations','branches'];
BEGIN
  UPDATE public.shops SET plan = _plan, updated_at = now() WHERE id = _shop;
  IF _plan = 'starter' THEN
    DELETE FROM public.role_modules WHERE shop_id = _shop AND module = ANY(blocked);
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public.apply_plan_modules(uuid, text) FROM PUBLIC, anon, authenticated;