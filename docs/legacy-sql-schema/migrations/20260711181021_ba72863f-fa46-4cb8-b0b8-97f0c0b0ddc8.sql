-- Rename vehicle_types → categories, add code, rename FK columns
ALTER TABLE public.vehicle_types RENAME TO categories;
ALTER TABLE public.vehicle_models RENAME COLUMN vehicle_type_id TO category_id;
ALTER TABLE public.products RENAME COLUMN vehicle_type_id TO category_id;

ALTER TABLE public.categories ADD COLUMN code text;

-- Backfill code from uppercased slug of name, ensure uniqueness per workspace
WITH base AS (
  SELECT id, workspace_id,
    NULLIF(regexp_replace(upper(coalesce(name,'')), '[^A-Z0-9]+', '', 'g'), '') AS raw_code
  FROM public.categories
),
prepared AS (
  SELECT id, workspace_id,
    COALESCE(NULLIF(substring(raw_code from 1 for 8), ''), 'CAT') AS base_code
  FROM base
),
numbered AS (
  SELECT id, workspace_id, base_code,
    row_number() OVER (PARTITION BY workspace_id, base_code ORDER BY id) AS rn
  FROM prepared
)
UPDATE public.categories c
SET code = CASE WHEN n.rn = 1 THEN n.base_code ELSE n.base_code || n.rn::text END
FROM numbered n
WHERE c.id = n.id;

ALTER TABLE public.categories ALTER COLUMN code SET NOT NULL;
ALTER TABLE public.categories ADD CONSTRAINT categories_workspace_code_unique UNIQUE (workspace_id, code);
