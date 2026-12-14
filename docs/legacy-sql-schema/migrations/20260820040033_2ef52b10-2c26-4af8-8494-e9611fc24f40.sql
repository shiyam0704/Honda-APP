CREATE TABLE IF NOT EXISTS public.data_import_stage (
  id bigserial PRIMARY KEY,
  batch text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.data_import_stage TO service_role;
GRANT ALL ON SEQUENCE public.data_import_stage_id_seq TO service_role;
ALTER TABLE public.data_import_stage ENABLE ROW LEVEL SECURITY;