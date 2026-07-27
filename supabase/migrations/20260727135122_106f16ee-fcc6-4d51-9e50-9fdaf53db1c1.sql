
-- 1) shops table
CREATE TABLE public.shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  owner_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shops TO authenticated;
GRANT ALL ON public.shops TO service_role;
ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER shops_touch_updated BEFORE UPDATE ON public.shops
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- 2) Add shop_id to existing tables
ALTER TABLE public.profiles   ADD COLUMN shop_id uuid REFERENCES public.shops(id) ON DELETE SET NULL;
ALTER TABLE public.categories ADD COLUMN shop_id uuid REFERENCES public.shops(id) ON DELETE CASCADE;
ALTER TABLE public.products   ADD COLUMN shop_id uuid REFERENCES public.shops(id) ON DELETE CASCADE;
ALTER TABLE public.sales      ADD COLUMN shop_id uuid REFERENCES public.shops(id) ON DELETE CASCADE;

-- 3) Backfill: attach existing seeded data to a default shop owned by the first user, or clear it.
DO $$
DECLARE _owner uuid; _shop uuid;
BEGIN
  SELECT id INTO _owner FROM auth.users ORDER BY created_at LIMIT 1;
  IF _owner IS NOT NULL THEN
    INSERT INTO public.shops (name, owner_id) VALUES ('Default Shop', _owner) RETURNING id INTO _shop;
    UPDATE public.profiles   SET shop_id = _shop WHERE shop_id IS NULL;
    UPDATE public.categories SET shop_id = _shop WHERE shop_id IS NULL;
    UPDATE public.products   SET shop_id = _shop WHERE shop_id IS NULL;
    UPDATE public.sales      SET shop_id = _shop WHERE shop_id IS NULL;
  ELSE
    DELETE FROM public.sale_items;
    DELETE FROM public.sales;
    DELETE FROM public.products;
    DELETE FROM public.categories;
  END IF;
END $$;

ALTER TABLE public.categories ALTER COLUMN shop_id SET NOT NULL;
ALTER TABLE public.products   ALTER COLUMN shop_id SET NOT NULL;
ALTER TABLE public.sales      ALTER COLUMN shop_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS categories_shop_idx ON public.categories(shop_id);
CREATE INDEX IF NOT EXISTS products_shop_idx   ON public.products(shop_id);
CREATE INDEX IF NOT EXISTS sales_shop_idx      ON public.sales(shop_id);
CREATE INDEX IF NOT EXISTS profiles_shop_idx   ON public.profiles(shop_id);

-- 4) Security definer helper for current user's shop
CREATE OR REPLACE FUNCTION public.current_shop_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT shop_id FROM public.profiles WHERE id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.current_shop_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_shop_id() TO authenticated, service_role;

-- 5) shops RLS
CREATE POLICY "shops read own" ON public.shops FOR SELECT TO authenticated
  USING (id = public.current_shop_id() OR owner_id = auth.uid());
CREATE POLICY "shops insert own" ON public.shops FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());
CREATE POLICY "shops owner update" ON public.shops FOR UPDATE TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

-- 6) Replace open policies with shop-scoped ones
DROP POLICY IF EXISTS "categories read authed"  ON public.categories;
DROP POLICY IF EXISTS "categories admin write"  ON public.categories;
CREATE POLICY "categories read shop" ON public.categories FOR SELECT TO authenticated
  USING (shop_id = public.current_shop_id());
CREATE POLICY "categories write shop" ON public.categories FOR ALL TO authenticated
  USING (shop_id = public.current_shop_id())
  WITH CHECK (shop_id = public.current_shop_id());

DROP POLICY IF EXISTS "products read authed" ON public.products;
DROP POLICY IF EXISTS "products admin write" ON public.products;
CREATE POLICY "products read shop" ON public.products FOR SELECT TO authenticated
  USING (shop_id = public.current_shop_id());
CREATE POLICY "products write shop" ON public.products FOR ALL TO authenticated
  USING (shop_id = public.current_shop_id())
  WITH CHECK (shop_id = public.current_shop_id());

DROP POLICY IF EXISTS "sales read authed"   ON public.sales;
DROP POLICY IF EXISTS "sales insert own"    ON public.sales;
DROP POLICY IF EXISTS "sales admin update"  ON public.sales;
DROP POLICY IF EXISTS "sales admin delete"  ON public.sales;
CREATE POLICY "sales read shop" ON public.sales FOR SELECT TO authenticated
  USING (shop_id = public.current_shop_id());
CREATE POLICY "sales insert shop" ON public.sales FOR INSERT TO authenticated
  WITH CHECK (shop_id = public.current_shop_id() AND cashier_id = auth.uid());

DROP POLICY IF EXISTS "sale_items read authed"       ON public.sale_items;
DROP POLICY IF EXISTS "sale_items insert own sale"   ON public.sale_items;
DROP POLICY IF EXISTS "sale_items admin write"       ON public.sale_items;
DROP POLICY IF EXISTS "sale_items admin delete"      ON public.sale_items;
CREATE POLICY "sale_items read shop" ON public.sale_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sales s
                  WHERE s.id = sale_items.sale_id AND s.shop_id = public.current_shop_id()));
CREATE POLICY "sale_items insert shop" ON public.sale_items FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.sales s
                        WHERE s.id = sale_items.sale_id
                          AND s.shop_id = public.current_shop_id()
                          AND s.cashier_id = auth.uid()));

-- 7) Signup trigger: auto-create shop + starter categories
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _shop uuid; _shop_name text; _full text;
BEGIN
  _shop_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'shop_name',''), 'My Shop');
  _full := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name',''), split_part(NEW.email,'@',1));

  INSERT INTO public.shops (name, owner_id) VALUES (_shop_name, NEW.id) RETURNING id INTO _shop;

  INSERT INTO public.profiles (id, full_name, shop_id)
    VALUES (NEW.id, _full, _shop)
    ON CONFLICT (id) DO UPDATE SET shop_id = EXCLUDED.shop_id, full_name = EXCLUDED.full_name;

  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT DO NOTHING;

  INSERT INTO public.categories (shop_id, name, icon) VALUES
    (_shop, 'Hand Tools', 'wrench'),
    (_shop, 'Power Tools', 'zap'),
    (_shop, 'Plumbing', 'droplet'),
    (_shop, 'Electrical', 'plug'),
    (_shop, 'Paint & Finish', 'palette'),
    (_shop, 'Fasteners', 'nut');

  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 8) checkout_sale now enforces shop scope
CREATE OR REPLACE FUNCTION public.checkout_sale(_items jsonb, _payment_method text, _customer_name text, _tax numeric, _discount numeric)
RETURNS TABLE(sale_id uuid, receipt_number text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _shop uuid;
  _sale public.sales%ROWTYPE;
  _item jsonb; _prod public.products%ROWTYPE;
  _qty numeric; _sub numeric := 0; _line_sub numeric;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'unauthorized'; END IF;
  SELECT shop_id INTO _shop FROM public.profiles WHERE id = _uid;
  IF _shop IS NULL THEN RAISE EXCEPTION 'no shop'; END IF;
  IF jsonb_array_length(_items) = 0 THEN RAISE EXCEPTION 'no items'; END IF;

  INSERT INTO public.sales (shop_id, cashier_id, customer_name, payment_method, tax, discount)
  VALUES (_shop, _uid, NULLIF(_customer_name,''), COALESCE(_payment_method,'cash'), COALESCE(_tax,0), COALESCE(_discount,0))
  RETURNING * INTO _sale;

  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    SELECT * INTO _prod FROM public.products
      WHERE id = (_item->>'product_id')::uuid AND shop_id = _shop
      FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'product not found: %', _item->>'product_id'; END IF;
    _qty := (_item->>'quantity')::numeric;
    IF _qty <= 0 THEN RAISE EXCEPTION 'invalid qty'; END IF;
    _line_sub := _qty * _prod.price;
    _sub := _sub + _line_sub;
    INSERT INTO public.sale_items (sale_id, product_id, product_name, quantity, unit_price, subtotal)
    VALUES (_sale.id, _prod.id, _prod.name, _qty, _prod.price, _line_sub);
    UPDATE public.products SET stock = GREATEST(stock - _qty, 0) WHERE id = _prod.id;
  END LOOP;

  UPDATE public.sales SET subtotal = _sub, total = _sub + COALESCE(_tax,0) - COALESCE(_discount,0)
    WHERE id = _sale.id RETURNING * INTO _sale;
  RETURN QUERY SELECT _sale.id, _sale.receipt_number;
END; $$;
REVOKE ALL ON FUNCTION public.checkout_sale(jsonb,text,text,numeric,numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.checkout_sale(jsonb,text,text,numeric,numeric) TO authenticated;
