
-- Drop legacy global-unique on sku (cross-tenant); replace with per-shop partial uniques
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_sku_key;
DROP INDEX IF EXISTS public.products_sku_key;

CREATE UNIQUE INDEX IF NOT EXISTS products_shop_sku_uniq
  ON public.products (shop_id, sku)
  WHERE sku IS NOT NULL AND sku <> '';

CREATE UNIQUE INDEX IF NOT EXISTS products_shop_barcode_uniq
  ON public.products (shop_id, barcode)
  WHERE barcode IS NOT NULL AND barcode <> '';

CREATE UNIQUE INDEX IF NOT EXISTS products_shop_name_uniq
  ON public.products (shop_id, lower(name));
