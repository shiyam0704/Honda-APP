
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS date_format TEXT NOT NULL DEFAULT 'dd MMM yyyy',
  ADD COLUMN IF NOT EXISTS time_format TEXT NOT NULL DEFAULT 'HH:mm';

DROP FUNCTION IF EXISTS public.get_workspace_by_slug(text);

CREATE OR REPLACE FUNCTION public.get_workspace_by_slug(_slug text)
RETURNS TABLE(id uuid, name text, slug text, is_active boolean, logo_url text, date_format text, time_format text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT w.id, w.name, w.slug, w.is_active, w.logo_url, w.date_format, w.time_format
  FROM public.workspaces w
  WHERE lower(w.slug) = lower(_slug)
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.get_workspace_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_by_slug(text) TO anon, authenticated;

DROP POLICY IF EXISTS "Workspace logos are publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Workspace admins can upload logos" ON storage.objects;
DROP POLICY IF EXISTS "Workspace admins can update logos" ON storage.objects;
DROP POLICY IF EXISTS "Workspace admins can delete logos" ON storage.objects;

CREATE POLICY "Workspace logos are publicly readable"
ON storage.objects FOR SELECT
USING (bucket_id = 'workspace-logos');

CREATE POLICY "Workspace admins can upload logos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'workspace-logos'
  AND (
    public.is_platform_admin(auth.uid())
    OR public.is_workspace_admin(auth.uid(), (split_part(name, '/', 1))::uuid)
  )
);

CREATE POLICY "Workspace admins can update logos"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'workspace-logos'
  AND (
    public.is_platform_admin(auth.uid())
    OR public.is_workspace_admin(auth.uid(), (split_part(name, '/', 1))::uuid)
  )
);

CREATE POLICY "Workspace admins can delete logos"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'workspace-logos'
  AND (
    public.is_platform_admin(auth.uid())
    OR public.is_workspace_admin(auth.uid(), (split_part(name, '/', 1))::uuid)
  )
);
