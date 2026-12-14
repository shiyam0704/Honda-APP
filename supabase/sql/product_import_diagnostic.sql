-- ============================================================================
-- product_import_diagnostic.sql
-- READ-ONLY unified diagnostic query for Honda Smart Work Plus Product Import.
-- Safe to run directly in Supabase Dashboard -> SQL Editor (makes zero changes)
-- and returns all checks in a single result table.
-- ============================================================================

WITH
tables_rls AS (
  SELECT
    1 AS sort_order,
    '1. Table & RLS' AS section,
    c.relname AS target,
    CASE WHEN c.relrowsecurity THEN 'RLS ON' ELSE 'RLS OFF' END AS status,
    'policies=' || (
      SELECT count(*)
      FROM pg_policies p
      WHERE p.schemaname = 'public' AND p.tablename = c.relname
    )::text || ', est_rows=' || c.reltuples::bigint::text AS details
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relname IN ('workspaces', 'categories', 'vehicle_models', 'vehicle_variants', 'colour_groups', 'colours', 'products')
),
constraints_info AS (
  SELECT
    2 AS sort_order,
    '2. Constraints' AS section,
    conrelid::regclass::text || '.' || conname AS target,
    CASE contype
      WHEN 'p' THEN 'PRIMARY KEY'
      WHEN 'u' THEN 'UNIQUE'
      WHEN 'f' THEN 'FOREIGN KEY'
      WHEN 'c' THEN 'CHECK'
      ELSE contype::text
    END AS status,
    pg_get_constraintdef(oid) AS details
  FROM pg_constraint
  WHERE connamespace = 'public'::regnamespace
    AND conrelid::regclass::text IN ('categories', 'vehicle_models', 'vehicle_variants', 'colour_groups', 'colours', 'products')
),
unique_indexes AS (
  SELECT
    3 AS sort_order,
    '3. Unique Indexes' AS section,
    tablename || '.' || indexname AS target,
    'UNIQUE INDEX' AS status,
    indexdef AS details
  FROM pg_indexes
  WHERE schemaname = 'public'
    AND tablename IN ('categories', 'vehicle_models', 'vehicle_variants', 'colour_groups', 'colours', 'products')
    AND indexdef ILIKE 'CREATE UNIQUE INDEX%'
),
colour_columns AS (
  SELECT
    4 AS sort_order,
    '4. Colours Columns' AS section,
    'colours.' || column_name AS target,
    data_type || CASE WHEN is_nullable = 'NO' THEN ' NOT NULL' ELSE ' NULL' END AS status,
    COALESCE('default=' || column_default, '') AS details
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'colours'
),
workspace_counts AS (
  SELECT
    5 AS sort_order,
    '5. Workspace Counts' AS section,
    w.slug || ' (' || w.name || ')' AS target,
    w.id::text AS status,
    'categories=' || (SELECT count(*) FROM public.categories c WHERE c.workspace_id = w.id)
      || ', models=' || (SELECT count(*) FROM public.vehicle_models m WHERE m.workspace_id = w.id)
      || ', variants=' || (SELECT count(*) FROM public.vehicle_variants v WHERE v.workspace_id = w.id)
      || ', colour_groups=' || (SELECT count(*) FROM public.colour_groups g WHERE g.workspace_id = w.id)
      || ', colours=' || (SELECT count(*) FROM public.colours col WHERE col.workspace_id = w.id)
      || ', products=' || (SELECT count(*) FROM public.products p WHERE p.workspace_id = w.id) AS details
  FROM public.workspaces w
),
target_groups AS (
  SELECT
    6 AS sort_order,
    '6. Yellow/Multi Groups' AS section,
    w.slug || ' -> ' || g.name AS target,
    CASE WHEN g.active THEN 'ACTIVE' ELSE 'INACTIVE' END AS status,
    'colour_group_id=' || g.id::text AS details
  FROM public.colour_groups g
  JOIN public.workspaces w ON w.id = g.workspace_id
  WHERE lower(btrim(g.name)) IN ('yellow', 'multi')
),
target_colours AS (
  SELECT
    7 AS sort_order,
    '7. PARL IGNS Colours' AS section,
    w.slug || ' -> ' || col.name AS target,
    COALESCE(g.name, '(no group)') AS status,
    'colour_id=' || col.id::text || ', linked_products=' || (
      SELECT count(*) FROM public.products p WHERE p.colour_id = col.id
    )::text AS details
  FROM public.colours col
  JOIN public.workspaces w ON w.id = col.workspace_id
  LEFT JOIN public.colour_groups g ON g.id = col.colour_group_id
  WHERE lower(btrim(col.name)) LIKE '%parl igns%'
),
dup_checks AS (
  SELECT
    8 AS sort_order,
    '8. Duplicate Check' AS section,
    'colours (ws + group + norm name)' AS target,
    CASE WHEN count(*) = 0 THEN 'OK (0)' ELSE 'DUPLICATES: ' || count(*)::text END AS status,
    COALESCE(string_agg(k, '; '), 'No duplicates found') AS details
  FROM (
    SELECT workspace_id::text || '/' || colour_group_id::text || '/' || lower(btrim(name)) AS k
    FROM public.colours
    GROUP BY workspace_id, colour_group_id, lower(btrim(name))
    HAVING count(*) > 1
  ) d
),
mismatch_checks AS (
  SELECT
    9 AS sort_order,
    '9. Cross-Workspace Check' AS section,
    'colours/products ownership' AS target,
    CASE WHEN count(*) = 0 THEN 'OK (0)' ELSE 'MISMATCHES: ' || count(*)::text END AS status,
    COALESCE(string_agg(issue, '; '), 'All records belong to matching workspace') AS details
  FROM (
    SELECT 'colour ' || col.id::text || ' vs group ' || g.id::text AS issue
    FROM public.colours col
    JOIN public.colour_groups g ON g.id = col.colour_group_id
    WHERE col.workspace_id <> g.workspace_id
    UNION ALL
    SELECT 'product ' || p.id::text || ' vs colour ' || col.id::text
    FROM public.products p
    JOIN public.colours col ON col.id = p.colour_id
    WHERE p.workspace_id <> col.workspace_id
  ) m
)
SELECT section, target, status, details
FROM (
  SELECT * FROM tables_rls
  UNION ALL SELECT * FROM constraints_info
  UNION ALL SELECT * FROM unique_indexes
  UNION ALL SELECT * FROM colour_columns
  UNION ALL SELECT * FROM workspace_counts
  UNION ALL SELECT * FROM target_groups
  UNION ALL SELECT * FROM target_colours
  UNION ALL SELECT * FROM dup_checks
  UNION ALL SELECT * FROM mismatch_checks
) all_checks
ORDER BY sort_order, target;
