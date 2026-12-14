
-- Remove the broad anon/authenticated SELECT on public.workspaces
DROP POLICY IF EXISTS "Workspaces: active public branding" ON public.workspaces;

-- Narrow anon-accessible read: only safe branding columns for the sign-in page
CREATE OR REPLACE FUNCTION public.get_workspace_branding(_slug text)
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  logo_url text,
  date_format text,
  time_format text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT w.id, w.name, w.slug, w.logo_url, w.date_format, w.time_format
  FROM public.workspaces w
  WHERE lower(w.slug) = lower(_slug)
    AND w.is_active = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_workspace_branding(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_branding(text) TO anon, authenticated;
