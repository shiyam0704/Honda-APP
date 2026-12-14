ALTER TABLE public.sales_bookings ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.sales_allocations ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.sales_insurances ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.sales_registrations ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.vehicle_units ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS sales_bookings_archive_idx ON public.sales_bookings(workspace_id, archived_at);
CREATE INDEX IF NOT EXISTS sales_allocations_archive_idx ON public.sales_allocations(workspace_id, archived_at);
CREATE INDEX IF NOT EXISTS sales_invoices_archive_idx ON public.sales_invoices(workspace_id, archived_at);
CREATE INDEX IF NOT EXISTS sales_insurances_archive_idx ON public.sales_insurances(workspace_id, archived_at);
CREATE INDEX IF NOT EXISTS sales_registrations_archive_idx ON public.sales_registrations(workspace_id, archived_at);
CREATE INDEX IF NOT EXISTS vehicle_units_archive_idx ON public.vehicle_units(workspace_id, archived_at);

CREATE OR REPLACE FUNCTION public.archive_completed_sales(_workspace_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cutoff date := date_trunc('month', timezone('Asia/Kolkata', now()))::date;
  archived_on timestamptz := now();
  archived_count integer := 0;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS archive_invoice_ids(id uuid primary key) ON COMMIT DROP;
  TRUNCATE archive_invoice_ids;

  INSERT INTO archive_invoice_ids(id)
  SELECT DISTINCT i.id
  FROM public.sales_invoices i
  JOIN public.sales_registrations r ON r.invoice_id = i.id
  JOIN public.vehicle_units u ON u.id = i.vehicle_unit_id
  WHERE (_workspace_id IS NULL OR i.workspace_id = _workspace_id)
    AND i.archived_at IS NULL
    AND r.archived_at IS NULL
    AND r.registration_date < cutoff
    AND lower(btrim(coalesce(r.status, ''))) = 'registered'
    AND lower(btrim(coalesce(i.status, ''))) NOT IN ('cancelled','canceled','void','voided','draft')
    AND lower(btrim(coalesce(u.vehicle_status, ''))) = 'sold';

  GET DIAGNOSTICS archived_count = ROW_COUNT;

  UPDATE public.sales_registrations r
     SET archived_at = archived_on
   WHERE r.invoice_id IN (SELECT id FROM archive_invoice_ids);

  UPDATE public.sales_insurances s
     SET archived_at = archived_on
   WHERE s.invoice_id IN (SELECT id FROM archive_invoice_ids)
     AND lower(btrim(coalesce(s.status, ''))) NOT IN ('cancelled','canceled','void','voided');

  UPDATE public.sales_invoices i
     SET archived_at = archived_on
   WHERE i.id IN (SELECT id FROM archive_invoice_ids);

  UPDATE public.sales_allocations a
     SET archived_at = archived_on
   WHERE a.id IN (
     SELECT i.allocation_id FROM public.sales_invoices i
     WHERE i.id IN (SELECT id FROM archive_invoice_ids) AND i.allocation_id IS NOT NULL
     UNION
     SELECT a2.id FROM public.sales_allocations a2
     JOIN public.sales_invoices i2 ON i2.vehicle_unit_id = a2.vehicle_unit_id
     WHERE i2.id IN (SELECT id FROM archive_invoice_ids)
       AND lower(btrim(coalesce(a2.status, ''))) = 'invoiced'
   );

  UPDATE public.sales_bookings b
     SET archived_at = archived_on
   WHERE b.id IN (
     SELECT i.booking_id FROM public.sales_invoices i
     WHERE i.id IN (SELECT id FROM archive_invoice_ids) AND i.booking_id IS NOT NULL
     UNION
     SELECT a.booking_id FROM public.sales_allocations a
     JOIN public.sales_invoices i ON i.vehicle_unit_id = a.vehicle_unit_id
     WHERE i.id IN (SELECT id FROM archive_invoice_ids) AND a.booking_id IS NOT NULL
     UNION
     SELECT b2.id FROM public.sales_bookings b2
     JOIN public.sales_invoices i2 ON i2.vehicle_unit_id = b2.vehicle_unit_id
     WHERE i2.id IN (SELECT id FROM archive_invoice_ids)
       AND lower(btrim(coalesce(b2.status, ''))) = 'converted'
   );

  UPDATE public.vehicle_units u
     SET archived_at = archived_on
   WHERE u.id IN (
     SELECT i.vehicle_unit_id FROM public.sales_invoices i
     WHERE i.id IN (SELECT id FROM archive_invoice_ids) AND i.vehicle_unit_id IS NOT NULL
   );

  RETURN archived_count;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_completed_sales(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_completed_sales(uuid) TO service_role;

INSERT INTO public.role_permissions(workspace_id, role, permission_key, allowed)
SELECT w.id, r.role, 'sales.archive.view', r.role IN ('admin','senior_manager','general_manager')
FROM public.workspaces w
CROSS JOIN (VALUES ('admin'::public.app_role),('senior_manager'::public.app_role),('general_manager'::public.app_role),('manager'::public.app_role),('executive'::public.app_role),('officer'::public.app_role),('staff'::public.app_role)) r(role)
ON CONFLICT (workspace_id, role, permission_key) DO UPDATE SET allowed = EXCLUDED.allowed;

SELECT public.archive_completed_sales(NULL);

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'archive-completed-sales-monthly') THEN
    PERFORM cron.unschedule((SELECT jobid FROM cron.job WHERE jobname = 'archive-completed-sales-monthly' LIMIT 1));
  END IF;
  PERFORM cron.schedule(
    'archive-completed-sales-monthly',
    '35 18 1 * *',
    'SELECT public.archive_completed_sales(NULL);'
  );
END;
$$;