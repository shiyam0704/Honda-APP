-- =============================================================================
-- Call Record Upload Module (call_record_uploads & call_records)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.call_record_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  file_size bigint,
  rows_read integer NOT NULL DEFAULT 0,
  rows_inserted integer NOT NULL DEFAULT 0,
  rows_skipped integer NOT NULL DEFAULT 0,
  rows_invalid integer NOT NULL DEFAULT 0,
  date_from timestamptz,
  date_to timestamptz,
  status text NOT NULL DEFAULT 'completed',
  error_message text,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.call_record_uploads TO authenticated;
GRANT ALL ON public.call_record_uploads TO service_role;
ALTER TABLE public.call_record_uploads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS call_record_uploads_select ON public.call_record_uploads;
CREATE POLICY call_record_uploads_select ON public.call_record_uploads
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY IF EXISTS call_record_uploads_insert ON public.call_record_uploads;
CREATE POLICY call_record_uploads_insert ON public.call_record_uploads
  FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY IF EXISTS call_record_uploads_update ON public.call_record_uploads;
CREATE POLICY call_record_uploads_update ON public.call_record_uploads
  FOR UPDATE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY IF EXISTS call_record_uploads_delete ON public.call_record_uploads;
CREATE POLICY call_record_uploads_delete ON public.call_record_uploads
  FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE INDEX IF NOT EXISTS idx_call_record_uploads_ws_created
  ON public.call_record_uploads (workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.call_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  upload_id uuid REFERENCES public.call_record_uploads(id) ON DELETE SET NULL,
  unique_id text NOT NULL,
  call_date timestamptz,
  call_date_ymd date,
  salesperson_name text,
  salesperson_code text,
  salesperson_phone text,
  employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  customer_name text,
  customer_phone text,
  customer_phone_norm text,
  call_type text,
  call_status text,
  duration_seconds integer,
  recording_url text,
  notes text,
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, unique_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.call_records TO authenticated;
GRANT ALL ON public.call_records TO service_role;
ALTER TABLE public.call_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS call_records_select ON public.call_records;
CREATE POLICY call_records_select ON public.call_records
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY IF EXISTS call_records_insert ON public.call_records;
CREATE POLICY call_records_insert ON public.call_records
  FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY IF EXISTS call_records_update ON public.call_records;
CREATE POLICY call_records_update ON public.call_records
  FOR UPDATE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY IF EXISTS call_records_delete ON public.call_records;
CREATE POLICY call_records_delete ON public.call_records
  FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE INDEX IF NOT EXISTS idx_call_records_ws_date
  ON public.call_records (workspace_id, call_date_ymd DESC);
CREATE INDEX IF NOT EXISTS idx_call_records_ws_phone
  ON public.call_records (workspace_id, customer_phone_norm);
CREATE INDEX IF NOT EXISTS idx_call_records_ws_emp
  ON public.call_records (workspace_id, employee_id);
CREATE INDEX IF NOT EXISTS idx_call_records_upload
  ON public.call_records (upload_id);
