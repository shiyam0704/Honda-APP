
-- 1) New colour_groups table
CREATE TABLE public.colour_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.colour_groups TO authenticated;
GRANT ALL ON public.colour_groups TO service_role;

ALTER TABLE public.colour_groups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Workspace members read colour_groups"
  ON public.colour_groups FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = colour_groups.workspace_id AND wm.user_id = auth.uid()));

CREATE POLICY "Workspace admins manage colour_groups"
  ON public.colour_groups FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = colour_groups.workspace_id AND wm.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = colour_groups.workspace_id AND wm.user_id = auth.uid()));

CREATE TRIGGER update_colour_groups_updated_at BEFORE UPDATE ON public.colour_groups
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_colour_groups_workspace ON public.colour_groups(workspace_id);

-- 2) Reset existing colours (clear FKs first)
UPDATE public.products SET colour_id = NULL WHERE colour_id IS NOT NULL;
DELETE FROM public.colours;

-- 3) Add colour_group_id (NOT NULL) on colours
ALTER TABLE public.colours
  ADD COLUMN colour_group_id uuid NOT NULL REFERENCES public.colour_groups(id) ON DELETE RESTRICT;

CREATE INDEX idx_colours_group ON public.colours(colour_group_id);

-- 4) Add colour_group_id (nullable) on products
ALTER TABLE public.products
  ADD COLUMN colour_group_id uuid REFERENCES public.colour_groups(id) ON DELETE RESTRICT;

CREATE INDEX idx_products_colour_group ON public.products(colour_group_id);
