ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS logo_path text,
  ADD COLUMN IF NOT EXISTS logo_updated_at timestamptz;