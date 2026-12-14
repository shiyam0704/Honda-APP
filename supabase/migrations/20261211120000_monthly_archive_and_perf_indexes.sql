-- =============================================================================
-- Smart Honda — Monthly Archiving Extension & Performance Indexes
-- NON-DESTRUCTIVE, IDEMPOTENT, COMPANY-SCOPED MIGRATION
-- Review with archive_and_perf_diagnostic.sql BEFORE executing in Supabase SQL Editor.
-- =============================================================================

-- 1. Additive archived_at columns for closed leads, completed tasks, upload logs & received stock transfers
--    (in-place archiving preserves original IDs, foreign keys, customer history, and historical reports!)
ALTER TABLE public.lead_enquiries ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.lead_enquiry_imports ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.stock_transfers ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- 2. Archive Job Execution Log Table (tracks scheduled & manual runs, dry-runs, and failures)
CREATE TABLE IF NOT EXISTS public.archive_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  cutoff_date date NOT NULL,
  dry_run boolean NOT NULL DEFAULT false,
  status text NOT NULL CHECK (status IN ('running', 'succeeded', 'failed', 'dry_run')),
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_affected integer NOT NULL DEFAULT 0,
  error_message text,
  triggered_by text NOT NULL DEFAULT 'pg_cron',
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

ALTER TABLE public.archive_jobs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'archive_jobs' AND policyname = 'archive_jobs_workspace_read'
  ) THEN
    CREATE POLICY archive_jobs_workspace_read ON public.archive_jobs
      FOR SELECT TO authenticated
      USING (
        workspace_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.workspace_members wm
          WHERE wm.workspace_id = archive_jobs.workspace_id
            AND wm.user_id = auth.uid()
            AND wm.role = 'admin'
        )
      );
  END IF;
END $$;

-- 3. Transactional, Idempotent Monthly Archive RPC with Dry-Run Mode
--    STRICT NEVER-ARCHIVE GUARDS:
--    - Never archives open lead_enquiries (sales_cycle = 'enquiry') or pending/overdue follow-ups
--    - Never archives active/pending bookings regardless of age
--    - Never archives pending allocations or allocated units awaiting fitting
--    - Never archives draft/pending invoices, pending insurance, or pending registrations
--    - Never archives physical floor stock, full-fitted unsold stock, unfitted stock, or in-transit units
--    - Never archives open/pending tasks
CREATE OR REPLACE FUNCTION public.run_monthly_archive(
  _workspace_id uuid DEFAULT NULL,
  _dry_run boolean DEFAULT true,
  _triggered_by text DEFAULT 'pg_cron'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cutoff date := date_trunc('month', timezone('Asia/Kolkata', now()))::date;
  v_now timestamptz := now();
  v_job_id uuid;
  v_sales_count integer := 0;
  v_cancel_bookings integer := 0;
  v_cancel_allocs integer := 0;
  v_closed_leads integer := 0;
  v_done_tasks integer := 0;
  v_upload_logs integer := 0;
  v_stock_transfers integer := 0;
  v_counts jsonb;
  v_total integer := 0;
BEGIN
  INSERT INTO public.archive_jobs(workspace_id, cutoff_date, dry_run, status, triggered_by, started_at)
  VALUES (_workspace_id, v_cutoff, _dry_run, CASE WHEN _dry_run THEN 'dry_run' ELSE 'running' END, _triggered_by, v_now)
  RETURNING id INTO v_job_id;

  IF _dry_run THEN
    SELECT COUNT(DISTINCT i.id) INTO v_sales_count
    FROM public.sales_invoices i
    JOIN public.sales_registrations r ON r.invoice_id = i.id
    JOIN public.vehicle_units u ON u.id = i.vehicle_unit_id
    WHERE (_workspace_id IS NULL OR i.workspace_id = _workspace_id)
      AND i.archived_at IS NULL
      AND r.archived_at IS NULL
      AND r.registration_date < v_cutoff
      AND lower(btrim(coalesce(r.status, ''))) = 'registered'
      AND lower(btrim(coalesce(i.status, ''))) NOT IN ('cancelled','canceled','void','voided','draft')
      AND lower(btrim(coalesce(u.vehicle_status, ''))) = 'sold';

    SELECT COUNT(*) INTO v_cancel_bookings
    FROM public.sales_bookings b
    WHERE (_workspace_id IS NULL OR b.workspace_id = _workspace_id)
      AND b.archived_at IS NULL
      AND b.booking_date < v_cutoff
      AND lower(btrim(coalesce(b.status, ''))) IN ('cancelled','canceled','void','voided');

    SELECT COUNT(*) INTO v_cancel_allocs
    FROM public.sales_allocations a
    WHERE (_workspace_id IS NULL OR a.workspace_id = _workspace_id)
      AND a.archived_at IS NULL
      AND a.allocation_date < v_cutoff
      AND lower(btrim(coalesce(a.status, ''))) IN ('cancelled','canceled','void','voided');

    SELECT COUNT(*) INTO v_closed_leads
    FROM public.lead_enquiries e
    WHERE (_workspace_id IS NULL OR e.workspace_id = _workspace_id)
      AND e.archived_at IS NULL
      AND e.enquiry_date < v_cutoff
      AND lower(btrim(coalesce(e.sales_cycle, 'enquiry'))) IN ('invoiced', 'lost');

    SELECT COUNT(*) INTO v_done_tasks
    FROM public.tasks t
    WHERE (_workspace_id IS NULL OR t.workspace_id = _workspace_id)
      AND t.archived_at IS NULL
      AND t.completed_at IS NOT NULL
      AND t.completed_at::date < v_cutoff
      AND lower(btrim(coalesce(t.status, ''))) IN ('done', 'completed');

    -- Historical upload logs < cutoff (always retaining newest log per workspace for freshness indicator)
    SELECT COUNT(*) INTO v_upload_logs
    FROM public.lead_enquiry_imports imp
    WHERE (_workspace_id IS NULL OR imp.workspace_id = _workspace_id)
      AND imp.archived_at IS NULL
      AND imp.created_at::date < v_cutoff
      AND imp.id <> (
        SELECT i2.id FROM public.lead_enquiry_imports i2
        WHERE i2.workspace_id = imp.workspace_id
        ORDER BY i2.created_at DESC LIMIT 1
      );

    -- Completed/received historical stock transfers < cutoff (never draft/dispatched/in-transit)
    SELECT COUNT(*) INTO v_stock_transfers
    FROM public.stock_transfers st
    WHERE (_workspace_id IS NULL OR st.workspace_id = _workspace_id)
      AND st.archived_at IS NULL
      AND st.received_at IS NOT NULL
      AND st.received_at::date < v_cutoff
      AND lower(btrim(coalesce(st.status, ''))) IN ('received', 'completed');
  ELSE
    -- Reuse verified completed sales chain archiver (registrations + insurances + invoices + allocations + bookings + sold units)
    v_sales_count := public.archive_completed_sales(_workspace_id);

    -- Cancelled bookings strictly before current month
    UPDATE public.sales_bookings b
       SET archived_at = v_now
     WHERE (_workspace_id IS NULL OR b.workspace_id = _workspace_id)
       AND b.archived_at IS NULL
       AND b.booking_date < v_cutoff
       AND lower(btrim(coalesce(b.status, ''))) IN ('cancelled','canceled','void','voided');
    GET DIAGNOSTICS v_cancel_bookings = ROW_COUNT;

    -- Cancelled allocations strictly before current month
    UPDATE public.sales_allocations a
       SET archived_at = v_now
     WHERE (_workspace_id IS NULL OR a.workspace_id = _workspace_id)
       AND a.archived_at IS NULL
       AND a.allocation_date < v_cutoff
       AND lower(btrim(coalesce(a.status, ''))) IN ('cancelled','canceled','void','voided');
    GET DIAGNOSTICS v_cancel_allocs = ROW_COUNT;

    -- Closed lead enquiries (Invoiced / Lost) strictly before current month — NEVER open enquiries!
    UPDATE public.lead_enquiries e
       SET archived_at = v_now
     WHERE (_workspace_id IS NULL OR e.workspace_id = _workspace_id)
       AND e.archived_at IS NULL
       AND e.enquiry_date < v_cutoff
       AND lower(btrim(coalesce(e.sales_cycle, 'enquiry'))) IN ('invoiced', 'lost');
    GET DIAGNOSTICS v_closed_leads = ROW_COUNT;

    -- Completed tasks strictly before current month — NEVER open/pending tasks!
    UPDATE public.tasks t
       SET archived_at = v_now
     WHERE (_workspace_id IS NULL OR t.workspace_id = _workspace_id)
       AND t.archived_at IS NULL
       AND t.completed_at IS NOT NULL
       AND t.completed_at::date < v_cutoff
       AND lower(btrim(coalesce(t.status, ''))) IN ('done', 'completed');
    GET DIAGNOSTICS v_done_tasks = ROW_COUNT;

    -- Historical upload logs < cutoff (always keep newest log per workspace active)
    UPDATE public.lead_enquiry_imports imp
       SET archived_at = v_now
     WHERE (_workspace_id IS NULL OR imp.workspace_id = _workspace_id)
       AND imp.archived_at IS NULL
       AND imp.created_at::date < v_cutoff
       AND imp.id <> (
         SELECT i2.id FROM public.lead_enquiry_imports i2
         WHERE i2.workspace_id = imp.workspace_id
         ORDER BY i2.created_at DESC LIMIT 1
       );
    GET DIAGNOSTICS v_upload_logs = ROW_COUNT;

    -- Historical completed/received stock transfers < cutoff (never in-transit/dispatched/draft!)
    UPDATE public.stock_transfers st
       SET archived_at = v_now
     WHERE (_workspace_id IS NULL OR st.workspace_id = _workspace_id)
       AND st.archived_at IS NULL
       AND st.received_at IS NOT NULL
       AND st.received_at::date < v_cutoff
       AND lower(btrim(coalesce(st.status, ''))) IN ('received', 'completed');
    GET DIAGNOSTICS v_stock_transfers = ROW_COUNT;
  END IF;

  v_total := v_sales_count + v_cancel_bookings + v_cancel_allocs + v_closed_leads + v_done_tasks + v_upload_logs + v_stock_transfers;
  v_counts := jsonb_build_object(
    'completed_sales_chains', v_sales_count,
    'cancelled_bookings', v_cancel_bookings,
    'cancelled_allocations', v_cancel_allocs,
    'closed_lead_enquiries', v_closed_leads,
    'completed_tasks', v_done_tasks,
    'historical_upload_logs', v_upload_logs,
    'historical_stock_transfers', v_stock_transfers
  );

  UPDATE public.archive_jobs
     SET status = CASE WHEN _dry_run THEN 'dry_run' ELSE 'succeeded' END,
         counts = v_counts,
         total_affected = v_total,
         completed_at = now()
   WHERE id = v_job_id;

  RETURN jsonb_build_object(
    'job_id', v_job_id,
    'cutoff_date', v_cutoff,
    'dry_run', _dry_run,
    'total_affected', v_total,
    'counts', v_counts
  );
EXCEPTION WHEN OTHERS THEN
  IF v_job_id IS NOT NULL THEN
    UPDATE public.archive_jobs
       SET status = 'failed', error_message = SQLERRM, completed_at = now()
     WHERE id = v_job_id;
  END IF;
  RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.run_monthly_archive(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_monthly_archive(uuid, boolean, text) TO service_role;

-- 4. Performance Indexes (verified against real column names in database.types.ts)
CREATE INDEX IF NOT EXISTS idx_lead_enquiries_ws_updated
  ON public.lead_enquiries(workspace_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_lead_enquiries_ws_place_date
  ON public.lead_enquiries(workspace_id, dealer_id, location_id, enquiry_date DESC);
CREATE INDEX IF NOT EXISTS idx_lead_enquiries_open_next_fup
  ON public.lead_enquiries(workspace_id, next_follow_up_date)
  WHERE lower(btrim(coalesce(sales_cycle, 'enquiry'))) = 'enquiry';
CREATE INDEX IF NOT EXISTS idx_lead_enquiries_archive
  ON public.lead_enquiries(workspace_id, archived_at);

CREATE INDEX IF NOT EXISTS idx_sales_bookings_ws_date_status
  ON public.sales_bookings(workspace_id, booking_date DESC, status);
CREATE INDEX IF NOT EXISTS idx_sales_bookings_ws_place
  ON public.sales_bookings(workspace_id, dealer_id, location_id)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_sales_allocations_ws_date
  ON public.sales_allocations(workspace_id, allocation_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_allocations_ws_unit
  ON public.sales_allocations(workspace_id, vehicle_unit_id);
CREATE INDEX IF NOT EXISTS idx_sales_allocations_ws_frame_upper
  ON public.sales_allocations(workspace_id, upper(frame_number))
  WHERE frame_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_sales_invoices_ws_date_status
  ON public.sales_invoices(workspace_id, invoice_date DESC, status);
CREATE INDEX IF NOT EXISTS idx_sales_invoices_ws_place
  ON public.sales_invoices(workspace_id, dealer_id, location_id);

CREATE INDEX IF NOT EXISTS idx_vehicle_units_active_stock
  ON public.vehicle_units(workspace_id, dealer_id, location_id, vehicle_status, fitting_status)
  WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_vehicle_units_ws_frame_upper
  ON public.vehicle_units(workspace_id, upper(frame_number))
  WHERE frame_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vehicle_units_ws_model
  ON public.vehicle_units(workspace_id, model_name);

CREATE INDEX IF NOT EXISTS idx_load_plans_ws_dealer_planned
  ON public.load_plans(workspace_id, dealer_id, planned_date)
  WHERE lower(btrim(coalesce(status, ''))) <> 'cancelled';

CREATE INDEX IF NOT EXISTS idx_tasks_ws_status_archive
  ON public.tasks(workspace_id, status, archived_at);
CREATE INDEX IF NOT EXISTS idx_lead_imports_ws_created_archive
  ON public.lead_enquiry_imports(workspace_id, created_at DESC, archived_at);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_ws_status_archive
  ON public.stock_transfers(workspace_id, status, archived_at);

-- 5. Schedule Monthly Archive on the 1st of Every Month at 00:05 IST (18:35 UTC)
--    NOTE: Starts in safe dry-run mode first; switch `_dry_run` to `false` once dry-run is verified!
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'smart-honda-monthly-archive') THEN
      PERFORM cron.unschedule((SELECT jobid FROM cron.job WHERE jobname = 'smart-honda-monthly-archive' LIMIT 1));
    END IF;
    PERFORM cron.schedule(
      'smart-honda-monthly-archive',
      '35 18 1 * *',
      'SELECT public.run_monthly_archive(NULL, true, ''pg_cron'');'
    );
  END IF;
END $$;
