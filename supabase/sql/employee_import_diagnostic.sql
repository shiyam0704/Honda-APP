-- =============================================================================
-- Employee Bulk Import — Read-Only Database Diagnostic Script
-- Target: Honda Smart Work Plus (Supabase / PostgreSQL)
-- Mode:   READ-ONLY (safe to run directly in Supabase Dashboard -> SQL Editor)
-- =============================================================================
-- Inspects:
--   1. Workspaces (companies)
--   2. Existing dealers & branches in public.locations (including AKSHARA Honda / Balu Honda)
--   3. Existing departments and employee counts per workspace
--   4. Duplicate dealer/branch names or codes within the same workspace
--   5. Orphaned/invalid location hierarchy or employee references
--   6. Relevant foreign keys, unique constraints/indexes, triggers, and RLS policies
-- =============================================================================

WITH
  ws_summary AS (
    SELECT
      10 AS sort_order,
      '1_workspace_summary' AS section,
      w.slug AS workspace_slug,
      jsonb_build_object(
        'workspace_id', w.id,
        'workspace_name', w.name,
        'dealers_count', (SELECT count(*) FROM public.locations l WHERE l.workspace_id = w.id AND l.kind = 'dealer'),
        'branches_count', (SELECT count(*) FROM public.locations l WHERE l.workspace_id = w.id AND l.kind = 'branch'),
        'departments_count', (SELECT count(*) FROM public.departments d WHERE d.workspace_id = w.id),
        'employees_count', (SELECT count(*) FROM public.employees e WHERE e.workspace_id = w.id),
        'active_employees_count', (SELECT count(*) FROM public.employees e WHERE e.workspace_id = w.id AND e.active IS TRUE)
      ) AS details
    FROM public.workspaces w
  ),
  target_dealers AS (
    SELECT
      20 AS sort_order,
      '2_target_dealers_akshara_balu' AS section,
      w.slug AS workspace_slug,
      jsonb_build_object(
        'location_id', l.id,
        'kind', l.kind,
        'code', l.code,
        'name', l.name,
        'parent_id', l.parent_id,
        'active', l.active
      ) AS details
    FROM public.locations l
    JOIN public.workspaces w ON w.id = l.workspace_id
    WHERE lower(l.name) LIKE '%akshara%'
       OR lower(l.name) LIKE '%balu%'
  ),
  all_locations AS (
    SELECT
      30 AS sort_order,
      '3_existing_dealers_and_branches' AS section,
      w.slug AS workspace_slug,
      jsonb_build_object(
        'id', l.id,
        'kind', l.kind,
        'code', l.code,
        'name', l.name,
        'parent_id', l.parent_id,
        'parent_name', p.name,
        'active', l.active
      ) AS details
    FROM public.locations l
    JOIN public.workspaces w ON w.id = l.workspace_id
    LEFT JOIN public.locations p ON p.id = l.parent_id
  ),
  all_departments AS (
    SELECT
      40 AS sort_order,
      '4_existing_departments' AS section,
      w.slug AS workspace_slug,
      jsonb_build_object(
        'id', d.id,
        'name', d.name,
        'head', d.head
      ) AS details
    FROM public.departments d
    JOIN public.workspaces w ON w.id = d.workspace_id
  ),
  dup_location_names AS (
    SELECT
      50 AS sort_order,
      '5_duplicate_location_names' AS section,
      w.slug AS workspace_slug,
      jsonb_build_object(
        'kind', l.kind,
        'parent_id', l.parent_id,
        'normalized_name', lower(regexp_replace(btrim(l.name), '\s+', ' ', 'g')),
        'duplicate_count', count(*),
        'ids', jsonb_agg(l.id)
      ) AS details
    FROM public.locations l
    JOIN public.workspaces w ON w.id = l.workspace_id
    GROUP BY w.slug, l.workspace_id, l.kind, l.parent_id, lower(regexp_replace(btrim(l.name), '\s+', ' ', 'g'))
    HAVING count(*) > 1
  ),
  dup_location_codes AS (
    SELECT
      55 AS sort_order,
      '5b_duplicate_location_codes' AS section,
      w.slug AS workspace_slug,
      jsonb_build_object(
        'upper_code', upper(btrim(l.code)),
        'duplicate_count', count(*),
        'ids', jsonb_agg(l.id)
      ) AS details
    FROM public.locations l
    JOIN public.workspaces w ON w.id = l.workspace_id
    GROUP BY w.slug, l.workspace_id, upper(btrim(l.code))
    HAVING count(*) > 1
  ),
  invalid_hierarchy AS (
    SELECT
      60 AS sort_order,
      '6_invalid_location_or_employee_refs' AS section,
      w.slug AS workspace_slug,
      jsonb_build_object(
        'issue', CASE
          WHEN l.kind = 'dealer' AND l.parent_id IS NOT NULL THEN 'dealer_has_parent'
          WHEN l.kind = 'branch' AND l.parent_id IS NULL THEN 'branch_missing_parent'
          WHEN l.kind = 'branch' AND p.workspace_id IS DISTINCT FROM l.workspace_id THEN 'cross_workspace_parent'
          WHEN l.kind = 'branch' AND p.kind IS DISTINCT FROM 'dealer' THEN 'branch_parent_not_dealer'
        END,
        'location_id', l.id,
        'name', l.name,
        'parent_id', l.parent_id
      ) AS details
    FROM public.locations l
    JOIN public.workspaces w ON w.id = l.workspace_id
    LEFT JOIN public.locations p ON p.id = l.parent_id
    WHERE (l.kind = 'dealer' AND l.parent_id IS NOT NULL)
       OR (l.kind = 'branch' AND (l.parent_id IS NULL OR p.workspace_id IS DISTINCT FROM l.workspace_id OR p.kind IS DISTINCT FROM 'dealer'))
  ),
  constraints_and_indexes AS (
    SELECT
      70 AS sort_order,
      '7_constraints_and_indexes' AS section,
      'schema' AS workspace_slug,
      jsonb_build_object(
        'table', t.relname,
        'index_name', i.relname,
        'is_unique', ix.indisunique,
        'definition', pg_get_indexdef(ix.indexrelid)
      ) AS details
    FROM pg_index ix
    JOIN pg_class t ON t.oid = ix.indrelid
    JOIN pg_class i ON i.oid = ix.indexrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname IN ('locations', 'departments', 'employees')
  ),
  foreign_keys AS (
    SELECT
      75 AS sort_order,
      '7b_foreign_keys' AS section,
      'schema' AS workspace_slug,
      jsonb_build_object(
        'table', conrelid::regclass::text,
        'constraint_name', conname,
        'definition', pg_get_constraintdef(oid)
      ) AS details
    FROM pg_constraint
    WHERE contype = 'f'
      AND conrelid IN ('public.locations'::regclass, 'public.departments'::regclass, 'public.employees'::regclass)
  ),
  rls_policies AS (
    SELECT
      80 AS sort_order,
      '8_rls_policies' AS section,
      'schema' AS workspace_slug,
      jsonb_build_object(
        'table', tablename,
        'policy_name', policyname,
        'cmd', cmd,
        'roles', roles,
        'qual', qual,
        'with_check', with_check
      ) AS details
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('locations', 'departments', 'employees')
  )
SELECT section, workspace_slug, details
FROM (
  SELECT * FROM ws_summary
  UNION ALL SELECT * FROM target_dealers
  UNION ALL SELECT * FROM all_locations
  UNION ALL SELECT * FROM all_departments
  UNION ALL SELECT * FROM dup_location_names
  UNION ALL SELECT * FROM dup_location_codes
  UNION ALL SELECT * FROM invalid_hierarchy
  UNION ALL SELECT * FROM constraints_and_indexes
  UNION ALL SELECT * FROM foreign_keys
  UNION ALL SELECT * FROM rls_policies
) combined
ORDER BY sort_order, workspace_slug, details::text;
