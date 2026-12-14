
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'indigo',
  ADD COLUMN IF NOT EXISTS color_mode text NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS high_contrast boolean NOT NULL DEFAULT false;

ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_theme_check;
ALTER TABLE public.workspaces ADD CONSTRAINT workspaces_theme_check
  CHECK (theme IN ('indigo','emerald','crimson','slate'));

ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_color_mode_check;
ALTER TABLE public.workspaces ADD CONSTRAINT workspaces_color_mode_check
  CHECK (color_mode IN ('light','dark','system'));

DROP FUNCTION IF EXISTS public.get_workspace_branding(text);
CREATE FUNCTION public.get_workspace_branding(_slug text)
RETURNS TABLE (
  id uuid, name text, slug text, logo_url text, date_format text, time_format text,
  theme text, color_mode text, high_contrast boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT w.id, w.name, w.slug, w.logo_url, w.date_format, w.time_format,
         w.theme, w.color_mode, w.high_contrast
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
  theme text, color_mode text, high_contrast boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT w.id, w.name, w.slug, w.is_active, w.logo_url, w.date_format, w.time_format,
         w.theme, w.color_mode, w.high_contrast
  FROM public.workspaces w
  WHERE lower(w.slug) = lower(_slug)
  LIMIT 1;
$$;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_theme_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_color_mode_check;
ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS theme,
  DROP COLUMN IF EXISTS color_mode,
  DROP COLUMN IF EXISTS high_contrast;
