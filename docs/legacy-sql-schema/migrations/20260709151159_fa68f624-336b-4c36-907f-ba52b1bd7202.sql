ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

DROP FUNCTION IF EXISTS public.get_workspace_by_slug(text);

CREATE OR REPLACE FUNCTION public.get_workspace_by_slug(_slug text)
 RETURNS TABLE(id uuid, name text, slug text, is_active boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT w.id, w.name, w.slug, w.is_active FROM public.workspaces w WHERE lower(w.slug) = lower(_slug) LIMIT 1;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_workspace_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_by_slug(text) TO anon, authenticated;