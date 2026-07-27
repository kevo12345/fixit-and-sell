
CREATE TABLE public.shop_settings (
  shop_id uuid PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  logo_url text,
  shop_phone text NOT NULL DEFAULT '',
  shop_address text NOT NULL DEFAULT '',
  header_note text NOT NULL DEFAULT '',
  footer_note text NOT NULL DEFAULT 'Thank you for your business!',
  show_tax boolean NOT NULL DEFAULT true,
  pending_order_title text NOT NULL DEFAULT 'Pending Order',
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.shop_settings TO authenticated;
GRANT ALL ON public.shop_settings TO service_role;

ALTER TABLE public.shop_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shop members can view settings"
  ON public.shop_settings FOR SELECT
  TO authenticated
  USING (shop_id = public.current_shop_id());

CREATE POLICY "managers can insert settings"
  ON public.shop_settings FOR INSERT
  TO authenticated
  WITH CHECK (shop_id = public.current_shop_id() AND public.is_shop_manager());

CREATE POLICY "managers can update settings"
  ON public.shop_settings FOR UPDATE
  TO authenticated
  USING (shop_id = public.current_shop_id() AND public.is_shop_manager())
  WITH CHECK (shop_id = public.current_shop_id() AND public.is_shop_manager());

CREATE POLICY "managers can delete settings"
  ON public.shop_settings FOR DELETE
  TO authenticated
  USING (shop_id = public.current_shop_id() AND public.is_shop_manager());

CREATE TRIGGER shop_settings_touch
  BEFORE UPDATE ON public.shop_settings
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
