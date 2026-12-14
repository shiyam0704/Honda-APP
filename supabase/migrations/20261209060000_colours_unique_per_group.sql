-- Align public.colours uniqueness with its parent colour_groups hierarchy:
-- replace legacy UNIQUE (workspace_id, name) with UNIQUE (workspace_id, colour_group_id, lower(btrim(name)))
-- so identical Honda colour names can exist cleanly under distinct colour groups (e.g. Yellow vs Multi).

DO $$
DECLARE
  v_dup_count integer;
  v_mismatch_count integer;
BEGIN
  SELECT count(*) INTO v_dup_count
  FROM (
    SELECT workspace_id, colour_group_id, lower(btrim(name))
    FROM public.colours
    GROUP BY workspace_id, colour_group_id, lower(btrim(name))
    HAVING count(*) > 1
  ) dups;

  IF v_dup_count > 0 THEN
    RAISE EXCEPTION 'Cannot migrate public.colours: % duplicate (workspace_id, colour_group_id, normalized name) group(s) exist.', v_dup_count;
  END IF;

  SELECT count(*) INTO v_mismatch_count
  FROM public.colours col
  JOIN public.colour_groups g ON g.id = col.colour_group_id
  WHERE col.workspace_id <> g.workspace_id;

  IF v_mismatch_count > 0 THEN
    RAISE EXCEPTION 'Cannot migrate public.colours: % colour row(s) belong to a different workspace than their colour_group.', v_mismatch_count;
  END IF;
END $$;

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

CREATE UNIQUE INDEX IF NOT EXISTS colours_workspace_group_norm_name_uidx
  ON public.colours (workspace_id, colour_group_id, lower(btrim(name)));
