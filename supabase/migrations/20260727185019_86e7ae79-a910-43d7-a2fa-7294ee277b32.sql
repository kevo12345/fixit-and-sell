
CREATE POLICY "shop members can read own logos"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'shop-logos' AND (storage.foldername(name))[1] = public.current_shop_id()::text);

CREATE POLICY "managers can upload logos"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'shop-logos' AND (storage.foldername(name))[1] = public.current_shop_id()::text AND public.is_shop_manager());

CREATE POLICY "managers can update logos"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'shop-logos' AND (storage.foldername(name))[1] = public.current_shop_id()::text AND public.is_shop_manager());

CREATE POLICY "managers can delete logos"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'shop-logos' AND (storage.foldername(name))[1] = public.current_shop_id()::text AND public.is_shop_manager());
