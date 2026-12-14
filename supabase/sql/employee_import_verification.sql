-- =============================================================================
-- Employee Bulk Import — Read-Only Post-Import Verification Script
-- Target: Honda Smart Work Plus (Supabase / PostgreSQL)
-- Mode:   READ-ONLY (run after completing the Employee Bulk Import in the UI)
-- =============================================================================
-- Verifies:
--   1. Final counts per workspace (dealers, branches, departments, employees)
--   2. Employee counts grouped by Dealer and Branch
--   3. Zero duplicate emails within the same workspace
--   4. Zero cross-workspace or mismatched dealer/branch references
-- =============================================================================

WITH
  counts AS (
    SELECT
      10 AS sort_order,
      '1_workspace_counts' AS section,
      w.slug AS workspace_slug,
      jsonb_build_object(
        'dealers', (SELECT count(*) FROM public.locations l WHERE l.workspace_id = w.id AND l.kind = 'dealer'),
        'branches', (SELECT count(*) FROM public.locations l WHERE l.workspace_id = w.id AND l.kind = 'branch'),
        'departments', (SELECT count(*) FROM public.departments d WHERE d.workspace_id = w.id),
        'employees_total', (SELECT count(*) FROM public.employees e WHERE e.workspace_id = w.id),
        'employees_active', (SELECT count(*) FROM public.employees e WHERE e.workspace_id = w.id AND e.active IS TRUE),
        'employees_inactive', (SELECT count(*) FROM public.employees e WHERE e.workspace_id = w.id AND e.active IS FALSE)
      ) AS details
    FROM public.workspaces w
  ),
  by_dealer_branch AS (
    SELECT
      20 AS sort_order,
      '2_employees_by_dealer_branch' AS section,
      w.slug AS workspace_slug,
      jsonb_build_object(
        'dealer_code', d.code,
        'dealer_name', d.name,
        'branch_code', b.code,
        'branch_name', b.name,
        'employee_count', count(e.id)
      ) AS details
    FROM public.employees e
    JOIN public.workspaces w ON w.id = e.workspace_id
    LEFT JOIN public.locations d ON d.id = e.dealer_id
    LEFT JOIN public.locations b ON b.id = e.location_id
    GROUP BY w.slug, d.code, d.name, b.code, b.name
  ),
  dup_emails AS (
    SELECT
      30 AS sort_order,
      '3_duplicate_employee_emails' AS section,
      w.slug AS workspace_slug,
      jsonb_build_object(
        'email', lower(btrim(e.email)),
        'count', count(*),
        'ids', jsonb_agg(e.id)
      ) AS details
    FROM public.employees e
    JOIN public.workspaces w ON w.id = e.workspace_id
    WHERE e.email IS NOT NULL AND btrim(e.email) <> ''
    GROUP BY w.slug, e.workspace_id, lower(btrim(e.email))
    HAVING count(*) > 1
  ),
  integrity_issues AS (
    SELECT
      40 AS sort_order,
      '4_integrity_issues' AS section,
      w.slug AS workspace_slug,
      jsonb_build_object(
        'employee_id', e.id,
        'employee_name', e.name,
        'dealer_id', e.dealer_id,
        'location_id', e.location_id,
        'issue', CASE
          WHEN d.id IS NOT NULL AND d.workspace_id IS DISTINCT FROM e.workspace_id THEN 'cross_workspace_dealer'
          WHEN b.id IS NOT NULL AND b.workspace_id IS DISTINCT FROM e.workspace_id THEN 'cross_workspace_branch'
          WHEN b.id IS NOT NULL AND b.parent_id IS DISTINCT FROM e.dealer_id THEN 'branch_dealer_mismatch'
          WHEN dep.id IS NOT NULL AND dep.workspace_id IS DISTINCT FROM e.workspace_id THEN 'cross_workspace_department'
        END
      ) AS details
    FROM public.employees e
    JOIN public.workspaces w ON w.id = e.workspace_id
    LEFT JOIN public.locations d ON d.id = e.dealer_id
    LEFT JOIN public.locations b ON b.id = e.location_id
    LEFT JOIN public.departments dep ON dep.id = e.department_id
    WHERE (d.id IS NOT NULL AND d.workspace_id IS DISTINCT FROM e.workspace_id)
       OR (b.id IS NOT NULL AND (b.workspace_id IS DISTINCT FROM e.workspace_id OR b.parent_id IS DISTINCT FROM e.dealer_id))
       OR (dep.id IS NOT NULL AND dep.workspace_id IS DISTINCT FROM e.workspace_id)
  )
SELECT section, workspace_slug, details
FROM (
  SELECT * FROM counts
  UNION ALL SELECT * FROM by_dealer_branch
  UNION ALL SELECT * FROM dup_emails
  UNION ALL SELECT * FROM integrity_issues
) combined
ORDER BY sort_order, workspace_slug, details::text;
