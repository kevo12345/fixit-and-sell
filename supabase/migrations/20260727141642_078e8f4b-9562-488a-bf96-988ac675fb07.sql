
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS barcode text,
  ADD COLUMN IF NOT EXISTS brand text,
  ADD COLUMN IF NOT EXISTS min_stock numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reorder_qty numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tax_rate numeric NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS products_barcode_idx ON public.products (shop_id, barcode);
CREATE INDEX IF NOT EXISTS products_sku_idx ON public.products (shop_id, sku);

CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  name text NOT NULL,
  sku text,
  barcode text,
  price numeric,
  cost numeric,
  stock numeric NOT NULL DEFAULT 0,
  attributes jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_variants TO authenticated;
GRANT ALL ON public.product_variants TO service_role;

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "variants read shop" ON public.product_variants
  FOR SELECT TO authenticated USING (shop_id = public.current_shop_id());

CREATE POLICY "variants manage" ON public.product_variants
  FOR ALL TO authenticated
  USING (shop_id = public.current_shop_id() AND public.is_shop_manager())
  WITH CHECK (shop_id = public.current_shop_id() AND public.is_shop_manager());

CREATE INDEX IF NOT EXISTS variants_product_idx ON public.product_variants (product_id);
CREATE INDEX IF NOT EXISTS variants_barcode_idx ON public.product_variants (shop_id, barcode);

DROP TRIGGER IF EXISTS trg_variants_updated ON public.product_variants;
CREATE TRIGGER trg_variants_updated BEFORE UPDATE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
