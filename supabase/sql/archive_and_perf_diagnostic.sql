-- =============================================================================
-- Smart Honda — Read-Only Archive & Performance Diagnostic SQL
-- Run in Supabase Dashboard -> SQL Editor BEFORE applying the migration.
-- =============================================================================

-- 1. Existing indexes on core operational tables
SELECT
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN (
    'lead_enquiries',
    'lead_enquiry_imports',
    'sales_bookings',
    'sales_allocations',
    'sales_invoices',
    'sales_insurances',
    'sales_registrations',
    'vehicle_units',
    'load_plans',
    'load_plan_items',
    'tasks'
  )
ORDER BY tablename, indexname;

-- 2. Table row estimates & disk sizes
SELECT
  relname AS table_name,
  n_live_tup AS estimated_rows,
  pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
  pg_size_pretty(pg_indexes_size(relid)) AS index_size
FROM pg_stat_user_tables
WHERE schemaname = 'public'
  AND relname IN (
    'lead_enquiries',
    'sales_bookings',
    'sales_allocations',
    'sales_invoices',
    'sales_insurances',
    'sales_registrations',
    'vehicle_units',
    'load_plans',
    'tasks'
  )
ORDER BY pg_total_relation_size(relid) DESC;

-- 3. Active vs archived row counts (existing archived_at tables)
SELECT 'sales_bookings' AS module,
       COUNT(*) FILTER (WHERE archived_at IS NULL) AS active_rows,
       COUNT(*) FILTER (WHERE archived_at IS NOT NULL) AS archived_rows
FROM public.sales_bookings
UNION ALL
SELECT 'sales_allocations',
       COUNT(*) FILTER (WHERE archived_at IS NULL),
       COUNT(*) FILTER (WHERE archived_at IS NOT NULL)
FROM public.sales_allocations
UNION ALL
SELECT 'sales_invoices',
       COUNT(*) FILTER (WHERE archived_at IS NULL),
       COUNT(*) FILTER (WHERE archived_at IS NOT NULL)
FROM public.sales_invoices
UNION ALL
SELECT 'sales_insurances',
       COUNT(*) FILTER (WHERE archived_at IS NULL),
       COUNT(*) FILTER (WHERE archived_at IS NOT NULL)
FROM public.sales_insurances
UNION ALL
SELECT 'sales_registrations',
       COUNT(*) FILTER (WHERE archived_at IS NULL),
       COUNT(*) FILTER (WHERE archived_at IS NOT NULL)
FROM public.sales_registrations
UNION ALL
SELECT 'vehicle_units',
       COUNT(*) FILTER (WHERE archived_at IS NULL),
       COUNT(*) FILTER (WHERE archived_at IS NOT NULL)
FROM public.vehicle_units;

-- 4. Existing pg_cron archive schedule (if pg_cron is enabled)
SELECT jobid, jobname, schedule, command, active
FROM cron.job
WHERE jobname ILIKE '%archive%'
ORDER BY jobid;
