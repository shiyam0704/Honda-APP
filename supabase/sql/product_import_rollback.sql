-- ============================================================================
-- product_import_rollback.sql
-- Safe, transaction-safe rollback for product_import_fix.sql.
--
-- WARNING:
--   Will abort safely if any workspace currently has the same colour name in
--   more than one colour group (e.g. PARL IGNS BLCK+YELOW under both Yellow
--   and Multi). Reconcile or merge those colour records before rolling back.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_conflicts integer;
BEGIN
  SELECT count(*) INTO v_conflicts
  FROM (
    SELECT workspace_id, name
    FROM public.colours
    GROUP BY workspace_id, name
    HAVING count(*) > 1
  ) c;

  IF v_conflicts > 0 THEN
    RAISE EXCEPTION 'Rollback aborted: % colour name(s) exist in multiple colour groups within the same workspace. Merge or reassign them before restoring UNIQUE (workspace_id, name).', v_conflicts;
  END IF;
END $$;

DROP INDEX IF EXISTS public.colours_workspace_group_norm_name_uidx;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.colours'::regclass
      AND conname = 'colours_workspace_id_name_key'
  ) THEN
    ALTER TABLE public.colours
      ADD CONSTRAINT colours_workspace_id_name_key UNIQUE (workspace_id, name);
  END IF;
END $$;

COMMIT;
