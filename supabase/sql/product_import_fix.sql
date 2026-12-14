-- ============================================================================
-- product_import_fix.sql
-- Non-destructive, transaction-safe, idempotent schema fix for public.colours.
--
-- Purpose:
--   Replaces the legacy workspace-wide unique constraint on public.colours
--   (`UNIQUE (workspace_id, name)`, added before colour_groups existed) with a
--   group-scoped, whitespace/case-normalized unique index:
--     UNIQUE (workspace_id, colour_group_id, lower(btrim(name)))
--
--   This aligns public.colours with vehicle_models (unique per category) and
--   vehicle_variants (unique per model), allowing distinct Honda colour records
--   such as:
--     - PARL IGNS BLCK+YELOW under Yellow
--     - PARL IGNS BLCK+YELOW under Multi
--   while preserving all existing rows, foreign keys, and RLS policies.
-- ============================================================================

BEGIN;

-- 1. Precondition checks (abort safely if unexpected schema or data conflicts exist)
DO $$
DECLARE
  v_dup_count integer;
  v_mismatch_count integer;
BEGIN
  IF to_regclass('public.colours') IS NULL OR to_regclass('public.colour_groups') IS NULL THEN
    RAISE EXCEPTION 'Precondition failed: public.colours or public.colour_groups does not exist.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'colours'
      AND column_name = 'colour_group_id'
  ) THEN
    RAISE EXCEPTION 'Precondition failed: public.colours.colour_group_id column is missing.';
  END IF;

  -- Check for duplicate (workspace_id, colour_group_id, lower(btrim(name))) rows
  SELECT count(*) INTO v_dup_count
  FROM (
    SELECT workspace_id, colour_group_id, lower(btrim(name))
    FROM public.colours
    GROUP BY workspace_id, colour_group_id, lower(btrim(name))
    HAVING count(*) > 1
  ) dups;

  IF v_dup_count > 0 THEN
    RAISE EXCEPTION 'Precondition failed: % duplicate (workspace_id, colour_group_id, normalized name) group(s) found in public.colours. Resolve duplicates before applying this fix.', v_dup_count;
  END IF;

  -- Check for cross-workspace colour -> colour_group mismatches
  SELECT count(*) INTO v_mismatch_count
  FROM public.colours col
  JOIN public.colour_groups g ON g.id = col.colour_group_id
  WHERE col.workspace_id <> g.workspace_id;

  IF v_mismatch_count > 0 THEN
    RAISE EXCEPTION 'Precondition failed: % colour row(s) reference a colour_group in a different workspace.', v_mismatch_count;
  END IF;
END $$;

-- 2. Drop ONLY the legacy UNIQUE (workspace_id, name) constraint on public.colours (idempotent)
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.colours'::regclass
      AND con.contype = 'u'
      AND (
        SELECT array_agg(att.attname::text ORDER BY u.ord)
        FROM unnest(con.conkey) WITH ORDINALITY AS u(attnum, ord)
        JOIN pg_attribute att
          ON att.attrelid = con.conrelid
         AND att.attnum = u.attnum
      ) = ARRAY['workspace_id', 'name']
  LOOP
    EXECUTE format('ALTER TABLE public.colours DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

-- 3. Create the group-scoped, case/whitespace-normalized unique index (idempotent)
CREATE UNIQUE INDEX IF NOT EXISTS colours_workspace_group_norm_name_uidx
  ON public.colours (workspace_id, colour_group_id, lower(btrim(name)));

COMMIT;
