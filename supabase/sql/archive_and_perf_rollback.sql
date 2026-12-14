-- =============================================================================
-- Smart Honda — Rollback SQL for 20261211120000_monthly_archive_and_perf_indexes.sql
-- Safe, non-destructive rollback: removes scheduled job, RPC, and new indexes.
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'smart-honda-monthly-archive') THEN
      PERFORM cron.unschedule((SELECT jobid FROM cron.job WHERE jobname = 'smart-honda-monthly-archive' LIMIT 1));
    END IF;
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.run_monthly_archive(uuid, boolean, text);

DROP INDEX IF EXISTS public.idx_lead_enquiries_ws_updated;
DROP INDEX IF EXISTS public.idx_lead_enquiries_ws_place_date;
DROP INDEX IF EXISTS public.idx_lead_enquiries_open_next_fup;
DROP INDEX IF EXISTS public.idx_lead_enquiries_archive;
DROP INDEX IF EXISTS public.idx_sales_bookings_ws_date_status;
DROP INDEX IF EXISTS public.idx_sales_bookings_ws_place;
DROP INDEX IF EXISTS public.idx_sales_allocations_ws_date;
DROP INDEX IF EXISTS public.idx_sales_allocations_ws_unit;
DROP INDEX IF EXISTS public.idx_sales_allocations_ws_frame_upper;
DROP INDEX IF EXISTS public.idx_sales_invoices_ws_date_status;
DROP INDEX IF EXISTS public.idx_sales_invoices_ws_place;
DROP INDEX IF EXISTS public.idx_vehicle_units_active_stock;
DROP INDEX IF EXISTS public.idx_vehicle_units_ws_frame_upper;
DROP INDEX IF EXISTS public.idx_vehicle_units_ws_model;
DROP INDEX IF EXISTS public.idx_load_plans_ws_dealer_planned;
DROP INDEX IF EXISTS public.idx_tasks_ws_status_archive;
DROP INDEX IF EXISTS public.idx_lead_imports_ws_created_archive;
DROP INDEX IF EXISTS public.idx_stock_transfers_ws_status_archive;

-- Optional: restore any archived lead_enquiries/tasks before dropping columns
-- UPDATE public.lead_enquiries SET archived_at = NULL WHERE archived_at IS NOT NULL;
-- UPDATE public.tasks SET archived_at = NULL WHERE archived_at IS NOT NULL;
-- ALTER TABLE public.lead_enquiries DROP COLUMN IF EXISTS archived_at;
-- ALTER TABLE public.tasks DROP COLUMN IF EXISTS archived_at;
-- DROP TABLE IF EXISTS public.archive_jobs;
