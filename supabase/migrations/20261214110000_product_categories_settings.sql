-- Product Categories Management in Settings
-- Adds optional description & display_order columns to public.categories,
-- seeds settings.product_categories.view / .manage from existing products.view / .manage grants,
-- and enforces permission-based RLS for category mutations while preserving company isolation.

-- 1. Add optional metadata columns safely (idempotent)
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;

-- 2. Case-insensitive uniqueness per workspace (prevents duplicate names/codes with differing case)
CREATE UNIQUE INDEX IF NOT EXISTS categories_workspace_code_lower_uidx
  ON public.categories (workspace_id, lower(btrim(code)));

CREATE UNIQUE INDEX IF NOT EXISTS categories_workspace_name_lower_uidx
  ON public.categories (workspace_id, lower(btrim(name)));

-- 3. Seed settings.product_categories.view and settings.product_categories.manage
--    for every existing workspace & role based on existing products.view / products.manage access
INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT
  rp.workspace_id,
  rp.role,
  'settings.product_categories.view' AS permission_key,
  rp.allowed
FROM public.role_permissions rp
WHERE rp.permission_key = 'products.view'
ON CONFLICT (workspace_id, role, permission_key) DO NOTHING;

INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT
  rp.workspace_id,
  rp.role,
  'settings.product_categories.manage' AS permission_key,
  rp.allowed
FROM public.role_permissions rp
WHERE rp.permission_key = 'products.manage'
ON CONFLICT (workspace_id, role, permission_key) DO NOTHING;

-- 4. Enforce permission-aware RLS on public.categories mutations (keep read open to workspace members)
DROP POLICY IF EXISTS "ws members manage vehicle_types" ON public.categories;
DROP POLICY IF EXISTS "ws admins manage vehicle_types" ON public.categories;
DROP POLICY IF EXISTS "ws authorized manage categories" ON public.categories;

CREATE POLICY "ws authorized manage categories" ON public.categories
  FOR ALL TO authenticated
  USING (
    private.is_workspace_admin(auth.uid(), workspace_id)
    OR private.has_permission(auth.uid(), workspace_id, 'settings.product_categories.manage')
    OR private.has_permission(auth.uid(), workspace_id, 'products.manage')
  )
  WITH CHECK (
    private.is_workspace_admin(auth.uid(), workspace_id)
    OR private.has_permission(auth.uid(), workspace_id, 'settings.product_categories.manage')
    OR private.has_permission(auth.uid(), workspace_id, 'products.manage')
  );
