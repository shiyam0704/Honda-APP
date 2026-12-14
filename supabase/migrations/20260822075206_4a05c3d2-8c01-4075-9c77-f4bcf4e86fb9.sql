CREATE TABLE public.insurance_agencies (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  contact_name text,
  phone text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX insurance_agencies_ws_name_unique ON public.insurance_agencies (workspace_id, lower(name));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.insurance_agencies TO authenticated;
GRANT ALL ON public.insurance_agencies TO service_role;

ALTER TABLE public.insurance_agencies ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Workspace members read insurance_agencies"
ON public.insurance_agencies FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = insurance_agencies.workspace_id AND wm.user_id = auth.uid()));

CREATE POLICY "ws members manage insurance_agencies"
ON public.insurance_agencies FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = insurance_agencies.workspace_id AND m.user_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = insurance_agencies.workspace_id AND m.user_id = auth.uid()));

CREATE TRIGGER update_insurance_agencies_updated_at
BEFORE UPDATE ON public.insurance_agencies
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.insurance_agencies (workspace_id, name)
SELECT DISTINCT si.workspace_id, btrim(si.agency_name)
FROM public.sales_insurances si
WHERE nullif(btrim(si.agency_name), '') IS NOT NULL
ON CONFLICT DO NOTHING;