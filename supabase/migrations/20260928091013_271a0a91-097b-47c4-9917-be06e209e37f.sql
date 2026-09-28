CREATE TABLE public.product_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL DEFAULT public.current_shop_id() REFERENCES public.shops(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  lot_number text NOT NULL,
  expiry_date date NOT NULL,
  quantity numeric NOT NULL DEFAULT 0,
  received_on date NOT NULL DEFAULT current_date,
  notes text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, product_id, lot_number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_batches TO authenticated;
GRANT ALL ON public.product_batches TO service_role;
ALTER TABLE public.product_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shop members view batches" ON public.product_batches FOR SELECT TO authenticated USING (shop_id = public.current_shop_id());
CREATE POLICY "Shop members add batches" ON public.product_batches FOR INSERT TO authenticated WITH CHECK (shop_id = public.current_shop_id());
CREATE POLICY "Shop members update batches" ON public.product_batches FOR UPDATE TO authenticated USING (shop_id = public.current_shop_id()) WITH CHECK (shop_id = public.current_shop_id());
CREATE POLICY "Managers delete batches" ON public.product_batches FOR DELETE TO authenticated USING (shop_id = public.current_shop_id() AND public.is_shop_manager());
CREATE INDEX product_batches_expiry_idx ON public.product_batches (shop_id, expiry_date);
CREATE TRIGGER touch_product_batches BEFORE UPDATE ON public.product_batches FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
INSERT INTO public.role_modules (shop_id, role, module)
SELECT DISTINCT shop_id, role, 'batches' FROM public.role_modules WHERE module = 'stock-report'
ON CONFLICT DO NOTHING;