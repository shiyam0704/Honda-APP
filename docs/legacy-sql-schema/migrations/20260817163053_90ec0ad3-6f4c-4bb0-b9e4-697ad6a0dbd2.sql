CREATE TABLE IF NOT EXISTS public.stg_import_rows (
  id bigserial PRIMARY KEY,
  batch text NOT NULL,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.stg_import_rows TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stg_import_rows TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.stg_import_rows_id_seq TO authenticated, service_role;
ALTER TABLE public.stg_import_rows ENABLE ROW LEVEL SECURITY;
CREATE POLICY "stg platform admin only" ON public.stg_import_rows FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role = 'platform_admin'::app_role))
  WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role = 'platform_admin'::app_role));