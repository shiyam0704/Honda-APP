-- ============================================================================
-- product_import_verification.sql
-- READ-ONLY unified verification query to run in Supabase Dashboard -> SQL Editor
-- AFTER executing product_import_fix.sql.
-- ============================================================================

WITH
colours_constraints AS (
  SELECT
    1 AS sort_order,
    '1. Colours Constraints' AS section,
    conname AS target,
    CASE contype WHEN 'p' THEN 'PRIMARY KEY' WHEN 'u' THEN 'UNIQUE' WHEN 'f' THEN 'FOREIGN KEY' WHEN 'c' THEN 'CHECK' ELSE contype::text END AS status,
    pg_get_constraintdef(oid) AS details
  FROM pg_constraint
  WHERE conrelid = 'public.colours'::regclass
),
colours_indexes AS (
  SELECT
    2 AS sort_order,
    '2. Colours Indexes' AS section,
    i.relname AS target,
    CASE WHEN ix.indisunique AND ix.indisvalid THEN 'UNIQUE & VALID' WHEN ix.indisvalid THEN 'VALID' ELSE 'INVALID' END AS status,
    pg_get_indexdef(ix.indexrelid) AS details
  FROM pg_index ix
  JOIN pg_class i ON i.oid = ix.indexrelid
  WHERE ix.indrelid = 'public.colours'::regclass
),
rls_status AS (
  SELECT
    3 AS sort_order,
    '3. RLS Status' AS section,
    c.relname AS target,
    CASE WHEN c.relrowsecurity THEN 'RLS ON' ELSE 'RLS OFF' END AS status,
    'policies=' || count(p.policyname)::text AS details
  FROM pg_class c
  LEFT JOIN pg_policies p ON p.schemaname = 'public' AND p.tablename = c.relname
  WHERE c.relnamespace = 'public'::regnamespace
    AND c.relname IN ('categories', 'vehicle_models', 'vehicle_variants', 'colour_groups', 'colours', 'products')
  GROUP BY c.relname, c.relrowsecurity
),
parl_igns AS (
  SELECT
    4 AS sort_order,
    '4. PARL IGNS BLCK+YELOW' AS section,
    w.slug || ' -> ' || g.name AS target,
    col.name AS status,
    'colour_id=' || col.id::text || ', linked_products=' || (
      SELECT count(*) FROM public.products p WHERE p.colour_id = col.id
    )::text AS details
  FROM public.colours col
  JOIN public.workspaces w ON w.id = col.workspace_id
  JOIN public.colour_groups g ON g.id = col.colour_group_id
  WHERE lower(btrim(col.name)) = 'parl igns blck+yelow'
),
dup_skus AS (
  SELECT
    5 AS sort_order,
    '5. Product SKU Uniqueness' AS section,
    'products (workspace + norm sku)' AS target,
    CASE WHEN count(*) = 0 THEN 'OK (0 duplicates)' ELSE 'DUPLICATES: ' || count(*)::text END AS status,
    COALESCE(string_agg(k, '; '), 'All SKUs unique per workspace') AS details
  FROM (
    SELECT workspace_id::text || '/' || lower(btrim(sku)) AS k
    FROM public.products
    GROUP BY workspace_id, lower(btrim(sku))
    HAVING count(*) > 1
  ) d
)
SELECT section, target, status, details
FROM (
  SELECT * FROM colours_constraints
  UNION ALL SELECT * FROM colours_indexes
  UNION ALL SELECT * FROM rls_status
  UNION ALL SELECT * FROM parl_igns
  UNION ALL SELECT * FROM dup_skus
) v
ORDER BY sort_order, target;
