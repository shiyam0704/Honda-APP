
CREATE POLICY "ws members read product-photos" ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'product-photos'
  AND EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.user_id = auth.uid()
      AND m.workspace_id::text = (storage.foldername(name))[1]
  )
);

CREATE POLICY "ws admins insert product-photos" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'product-photos'
  AND EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.user_id = auth.uid() AND m.role = 'admin'
      AND m.workspace_id::text = (storage.foldername(name))[1]
  )
);

CREATE POLICY "ws admins update product-photos" ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'product-photos'
  AND EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.user_id = auth.uid() AND m.role = 'admin'
      AND m.workspace_id::text = (storage.foldername(name))[1]
  )
);

CREATE POLICY "ws admins delete product-photos" ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'product-photos'
  AND EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.user_id = auth.uid() AND m.role = 'admin'
      AND m.workspace_id::text = (storage.foldername(name))[1]
  )
);
