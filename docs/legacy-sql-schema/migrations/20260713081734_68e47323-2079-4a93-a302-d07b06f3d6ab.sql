ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_theme_check;
ALTER TABLE public.workspaces ADD CONSTRAINT workspaces_theme_check
  CHECK (theme = ANY (ARRAY['wooden'::text,'slate'::text,'emerald'::text,'navy'::text,'red'::text]));
UPDATE public.workspaces SET theme = 'red' WHERE theme IS NULL OR theme = 'wooden';
ALTER TABLE public.workspaces ALTER COLUMN theme SET DEFAULT 'red';