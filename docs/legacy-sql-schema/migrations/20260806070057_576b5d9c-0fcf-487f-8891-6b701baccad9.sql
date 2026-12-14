ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS code text;

WITH base AS (
  SELECT id, workspace_id,
         UPPER(REGEXP_REPLACE(
           CASE WHEN array_length(regexp_split_to_array(trim(name), '\s+'), 1) > 1
                THEN array_to_string(ARRAY(SELECT left(w,1) FROM unnest(regexp_split_to_array(trim(name), '\s+')) w WHERE w <> ''), '')
                ELSE left(trim(name), 3)
           END, '[^A-Za-z0-9]', '', 'g')) AS raw
  FROM public.locations
  WHERE code IS NULL
), fixed AS (
  SELECT id, workspace_id, CASE WHEN raw = '' THEN 'LOC' ELSE raw END AS c FROM base
), numbered AS (
  SELECT id, c, ROW_NUMBER() OVER (PARTITION BY workspace_id, c ORDER BY id) AS rn FROM fixed
)
UPDATE public.locations l
SET code = CASE WHEN n.rn = 1 THEN n.c ELSE n.c || n.rn::text END
FROM numbered n
WHERE l.id = n.id;

ALTER TABLE public.locations ALTER COLUMN code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS locations_workspace_code_unique
  ON public.locations (workspace_id, upper(code));