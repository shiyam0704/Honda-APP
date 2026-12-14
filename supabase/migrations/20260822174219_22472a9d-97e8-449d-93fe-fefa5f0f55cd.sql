CREATE TABLE public.financiers (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  contact_name text,
  phone text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.hypothecations (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  contact_name text,
  phone text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.financiers TO authenticated;
GRANT ALL ON public.financiers TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hypothecations TO authenticated;
GRANT ALL ON public.hypothecations TO service_role;
ALTER TABLE public.financiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hypothecations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Workspace members read financiers" ON public.financiers FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = financiers.workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "ws members manage financiers" ON public.financiers FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = financiers.workspace_id AND m.user_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = financiers.workspace_id AND m.user_id = auth.uid()));
CREATE POLICY "Workspace members read hypothecations" ON public.hypothecations FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = hypothecations.workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "ws members manage hypothecations" ON public.hypothecations FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = hypothecations.workspace_id AND m.user_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = hypothecations.workspace_id AND m.user_id = auth.uid()));
CREATE UNIQUE INDEX financiers_ws_name_key ON public.financiers (workspace_id, lower(name));
CREATE UNIQUE INDEX hypothecations_ws_name_key ON public.hypothecations (workspace_id, lower(name));
CREATE TRIGGER update_financiers_updated_at BEFORE UPDATE ON public.financiers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_hypothecations_updated_at BEFORE UPDATE ON public.hypothecations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();