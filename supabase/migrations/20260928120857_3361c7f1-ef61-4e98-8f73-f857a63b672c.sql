ALTER TABLE public.shops DROP CONSTRAINT IF EXISTS shops_plan_check;
ALTER TABLE public.shops ADD CONSTRAINT shops_plan_check CHECK (plan IN ('starter','premium','business_pro','enterprise'));

ALTER TABLE public.account_requests DROP CONSTRAINT IF EXISTS account_requests_plan_check;
ALTER TABLE public.account_requests ADD CONSTRAINT account_requests_plan_check CHECK (plan IN ('starter','premium','business_pro','enterprise'));

CREATE OR REPLACE FUNCTION public.apply_plan_modules(_shop uuid, _plan text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  starter_blocked text[] := ARRAY['employees','role-permissions','profit-loss','balance-sheet','chart-of-accounts','journal','customers','quotations','branches'];
BEGIN
  UPDATE public.shops SET plan = _plan, updated_at = now() WHERE id = _shop;
  IF _plan = 'starter' THEN
    DELETE FROM public.role_modules WHERE shop_id = _shop AND module = ANY(starter_blocked);
  ELSIF _plan = 'premium' THEN
    DELETE FROM public.role_modules WHERE shop_id = _shop AND module = 'branches';
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public.apply_plan_modules(uuid, text) FROM PUBLIC, anon, authenticated;