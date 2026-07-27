
-- ============ ROLES ============
CREATE TYPE public.app_role AS ENUM ('admin', 'seller');

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "users read own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

-- ============ PROFILES ============
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "profiles read all authed" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "profiles update own" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid());
CREATE POLICY "profiles insert own" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());

-- Auto-create profile + default 'seller' role on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)))
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'seller') ON CONFLICT DO NOTHING;
  RETURN NEW;
END; $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.tg_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

-- ============ CATEGORIES ============
CREATE TABLE public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  icon TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;
GRANT ALL ON public.categories TO service_role;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "categories read authed" ON public.categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "categories admin write" ON public.categories FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

-- ============ PRODUCTS ============
CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  sku TEXT UNIQUE,
  description TEXT,
  price NUMERIC(12,2) NOT NULL DEFAULT 0,
  cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  stock NUMERIC(12,2) NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'pcs',
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX products_category_idx ON public.products(category_id);
CREATE INDEX products_name_idx ON public.products(name);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT ALL ON public.products TO service_role;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY "products read authed" ON public.products FOR SELECT TO authenticated USING (true);
CREATE POLICY "products admin write" ON public.products FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER products_touch BEFORE UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- ============ SALES ============
CREATE TABLE public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number TEXT NOT NULL UNIQUE DEFAULT ('RCP-' || to_char(now(),'YYYYMMDDHH24MISS') || '-' || substr(gen_random_uuid()::text,1,4)),
  cashier_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  customer_name TEXT,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'cash',
  status TEXT NOT NULL DEFAULT 'completed',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX sales_created_idx ON public.sales(created_at DESC);
CREATE INDEX sales_cashier_idx ON public.sales(cashier_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales TO authenticated;
GRANT ALL ON public.sales TO service_role;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY "sales read authed" ON public.sales FOR SELECT TO authenticated USING (true);
CREATE POLICY "sales insert own" ON public.sales FOR INSERT TO authenticated
  WITH CHECK (cashier_id = auth.uid());
CREATE POLICY "sales admin update" ON public.sales FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "sales admin delete" ON public.sales FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

-- ============ SALE ITEMS ============
CREATE TABLE public.sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  quantity NUMERIC(12,2) NOT NULL,
  unit_price NUMERIC(12,2) NOT NULL,
  subtotal NUMERIC(12,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX sale_items_sale_idx ON public.sale_items(sale_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sale_items TO authenticated;
GRANT ALL ON public.sale_items TO service_role;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "sale_items read authed" ON public.sale_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "sale_items insert authed" ON public.sale_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "sale_items admin write" ON public.sale_items FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "sale_items admin delete" ON public.sale_items FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

-- ============ SEED DATA: hardware & electronics ============
INSERT INTO public.categories (id, name, description) VALUES
  ('11111111-1111-1111-1111-111111111101','Hand Tools','Hammers, screwdrivers, wrenches'),
  ('11111111-1111-1111-1111-111111111102','Power Tools','Drills, grinders, saws'),
  ('11111111-1111-1111-1111-111111111103','Plumbing','Pipes, fittings, taps'),
  ('11111111-1111-1111-1111-111111111104','Electrical','Cables, sockets, switches'),
  ('11111111-1111-1111-1111-111111111105','Paint & Finishes','Paints, brushes, thinners'),
  ('11111111-1111-1111-1111-111111111106','Fasteners','Nails, screws, bolts'),
  ('11111111-1111-1111-1111-111111111107','Electronics','Bulbs, batteries, adapters'),
  ('11111111-1111-1111-1111-111111111108','Safety Gear','Helmets, gloves, goggles');

INSERT INTO public.products (category_id, name, sku, price, cost, stock, unit) VALUES
  ('11111111-1111-1111-1111-111111111101','Claw Hammer 16oz','HT-HAM-16',850,600,25,'pcs'),
  ('11111111-1111-1111-1111-111111111101','Screwdriver Set 6pc','HT-SCR-06',1200,800,18,'set'),
  ('11111111-1111-1111-1111-111111111101','Adjustable Wrench 10"','HT-WRE-10',950,650,20,'pcs'),
  ('11111111-1111-1111-1111-111111111101','Measuring Tape 5m','HT-TAP-05',350,220,60,'pcs'),
  ('11111111-1111-1111-1111-111111111101','Utility Knife','HT-KNI-01',280,180,45,'pcs'),
  ('11111111-1111-1111-1111-111111111102','Cordless Drill 18V','PT-DRL-18',7500,5800,8,'pcs'),
  ('11111111-1111-1111-1111-111111111102','Angle Grinder 4"','PT-GRD-04',4200,3200,12,'pcs'),
  ('11111111-1111-1111-1111-111111111102','Circular Saw 7"','PT-SAW-07',9800,7500,5,'pcs'),
  ('11111111-1111-1111-1111-111111111102','Jigsaw 500W','PT-JIG-05',5400,4100,7,'pcs'),
  ('11111111-1111-1111-1111-111111111103','PVC Pipe 1" x 3m','PL-PVC-10',450,300,80,'pcs'),
  ('11111111-1111-1111-1111-111111111103','Elbow Joint 1"','PL-ELB-10',60,35,200,'pcs'),
  ('11111111-1111-1111-1111-111111111103','Kitchen Tap Chrome','PL-TAP-CH',1650,1100,15,'pcs'),
  ('11111111-1111-1111-1111-111111111103','Toilet Cistern Kit','PL-CIS-01',2400,1700,10,'set'),
  ('11111111-1111-1111-1111-111111111104','Twin Cable 2.5mm (m)','EL-CAB-25',85,55,500,'m'),
  ('11111111-1111-1111-1111-111111111104','Wall Socket 13A','EL-SOC-13',320,210,70,'pcs'),
  ('11111111-1111-1111-1111-111111111104','1-Gang Switch','EL-SWT-01',180,120,90,'pcs'),
  ('11111111-1111-1111-1111-111111111104','MCB 32A','EL-MCB-32',480,320,40,'pcs'),
  ('11111111-1111-1111-1111-111111111104','Insulation Tape','EL-TAP-IN',95,60,150,'pcs'),
  ('11111111-1111-1111-1111-111111111105','Emulsion Paint White 4L','PA-EMU-4W',1850,1300,22,'tin'),
  ('11111111-1111-1111-1111-111111111105','Gloss Paint Black 1L','PA-GLS-1B',780,550,30,'tin'),
  ('11111111-1111-1111-1111-111111111105','Paint Brush 3"','PA-BRU-03',180,110,80,'pcs'),
  ('11111111-1111-1111-1111-111111111105','Paint Roller','PA-ROL-01',320,210,50,'pcs'),
  ('11111111-1111-1111-1111-111111111106','Wood Screws 2" (100)','FA-SCR-2W',450,300,60,'box'),
  ('11111111-1111-1111-1111-111111111106','Roofing Nails 2.5" (kg)','FA-NAI-RF',280,180,120,'kg'),
  ('11111111-1111-1111-1111-111111111106','Bolts M8 x 40 (10)','FA-BLT-08',180,110,90,'pack'),
  ('11111111-1111-1111-1111-111111111106','Wall Plugs (100)','FA-PLG-01',220,140,75,'pack'),
  ('11111111-1111-1111-1111-111111111107','LED Bulb 9W','EN-LED-09',180,110,150,'pcs'),
  ('11111111-1111-1111-1111-111111111107','LED Bulb 15W','EN-LED-15',260,170,120,'pcs'),
  ('11111111-1111-1111-1111-111111111107','AA Batteries (4pk)','EN-BAT-AA',220,140,180,'pack'),
  ('11111111-1111-1111-1111-111111111107','Extension Cable 5m','EN-EXT-05',890,620,25,'pcs'),
  ('11111111-1111-1111-1111-111111111107','Phone Charger USB-C','EN-CHG-UC',450,280,60,'pcs'),
  ('11111111-1111-1111-1111-111111111108','Safety Helmet Yellow','SG-HEL-YL',780,520,30,'pcs'),
  ('11111111-1111-1111-1111-111111111108','Work Gloves','SG-GLV-01',220,140,100,'pair'),
  ('11111111-1111-1111-1111-111111111108','Safety Goggles','SG-GOG-01',380,240,45,'pcs'),
  ('11111111-1111-1111-1111-111111111108','Dust Mask (5pk)','SG-MSK-05',260,170,80,'pack');
