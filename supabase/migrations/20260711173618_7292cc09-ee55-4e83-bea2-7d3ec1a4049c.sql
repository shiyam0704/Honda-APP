
-- Add color_system + rename existing theme values to premium set (wooden/slate/emerald/navy)
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS color_system text NOT NULL DEFAULT 'single';

ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_color_system_check;
ALTER TABLE public.workspaces ADD CONSTRAINT workspaces_color_system_check
  CHECK (color_system IN ('single','dual'));

-- Migrate legacy theme names before tightening the check constraint
ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_theme_check;
UPDATE public.workspaces SET theme = 'wooden' WHERE theme = 'indigo';
UPDATE public.workspaces SET theme = 'navy'   WHERE theme = 'crimson';
ALTER TABLE public.workspaces ALTER COLUMN theme SET DEFAULT 'wooden';
ALTER TABLE public.workspaces ADD CONSTRAINT workspaces_theme_check
  CHECK (theme IN ('wooden','slate','emerald','navy'));

-- Extend RPCs to expose color_system
DROP FUNCTION IF EXISTS public.get_workspace_branding(text);
CREATE FUNCTION public.get_workspace_branding(_slug text)
RETURNS TABLE (
  id uuid, name text, slug text, logo_url text, date_format text, time_format text,
  theme text, color_mode text, high_contrast boolean, color_system text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT w.id, w.name, w.slug, w.logo_url, w.date_format, w.time_format,
         w.theme, w.color_mode, w.high_contrast, w.color_system
  FROM public.workspaces w
  WHERE lower(w.slug) = lower(_slug) AND w.is_active = true
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_workspace_branding(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_branding(text) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.get_workspace_by_slug(text);
CREATE FUNCTION public.get_workspace_by_slug(_slug text)
RETURNS TABLE (
  id uuid, name text, slug text, is_active boolean, logo_url text, date_format text, time_format text,
  theme text, color_mode text, high_contrast boolean, color_system text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT w.id, w.name, w.slug, w.is_active, w.logo_url, w.date_format, w.time_format,
         w.theme, w.color_mode, w.high_contrast, w.color_system
  FROM public.workspaces w
  WHERE lower(w.slug) = lower(_slug)
  LIMIT 1;
$$;
