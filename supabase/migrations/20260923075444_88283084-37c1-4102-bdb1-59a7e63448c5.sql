CREATE TABLE public.operational_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.operational_locations TO authenticated;
GRANT ALL ON public.operational_locations TO service_role;

ALTER TABLE public.operational_locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY operational_locations_select ON public.operational_locations FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY operational_locations_insert ON public.operational_locations FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY operational_locations_update ON public.operational_locations FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY operational_locations_delete ON public.operational_locations FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE UNIQUE INDEX operational_locations_ws_name_uidx ON public.operational_locations (workspace_id, lower(name));
CREATE INDEX operational_locations_ws_idx ON public.operational_locations (workspace_id, sort_order);

CREATE TRIGGER update_operational_locations_updated_at
BEFORE UPDATE ON public.operational_locations
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.operational_locations (workspace_id, name, sort_order)
SELECT w.id, v.name, v.ord
FROM public.workspaces w
CROSS JOIN (VALUES
  ('Showroom Display', 1),
  ('Showroom Outside', 2),
  ('Showroom Test Drive', 3),
  ('PDI Damage', 4),
  ('BigWing', 5),
  ('Demo Van', 6)
) AS v(name, ord)
ON CONFLICT DO NOTHING;