
-- Workspaces: drop broad SELECT policies; keep members + platform admin
DROP POLICY IF EXISTS "Workspaces: anon slug lookup" ON public.workspaces;
DROP POLICY IF EXISTS "Workspaces: authenticated slug lookup" ON public.workspaces;

-- Slug lookup helper (limited columns), safe for anon
CREATE OR REPLACE FUNCTION public.get_workspace_by_slug(_slug text)
RETURNS TABLE(id uuid, name text, slug text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT w.id, w.name, w.slug FROM public.workspaces w WHERE lower(w.slug) = lower(_slug) LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_workspace_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_by_slug(text) TO anon, authenticated;

-- Profiles: replace broad SELECT with own + co-members
DROP POLICY IF EXISTS "Users can view all profiles" ON public.profiles;

CREATE OR REPLACE FUNCTION public.shares_workspace_with(_viewer uuid, _target uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members m1
    JOIN public.workspace_members m2 ON m1.workspace_id = m2.workspace_id
    WHERE m1.user_id = _viewer AND m2.user_id = _target
  );
$$;
REVOKE ALL ON FUNCTION public.shares_workspace_with(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.shares_workspace_with(uuid, uuid) TO authenticated;

CREATE POLICY "Profiles: self or co-member view"
ON public.profiles FOR SELECT TO authenticated
USING (auth.uid() = id OR public.shares_workspace_with(auth.uid(), id) OR public.is_platform_admin(auth.uid()));

-- Revoke EXECUTE from broad roles on trigger-only / policy-only SECURITY DEFINER functions
REVOKE EXECUTE ON FUNCTION public.seed_role_permissions() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.grant_super_admin_on_confirm() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_permission(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_platform_admin(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.workspace_role(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_workspace_admin(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_workspace_member(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
