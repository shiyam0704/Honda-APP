
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$
LANGUAGE plpgsql SET search_path = public;

CREATE TABLE public.vehicle_types (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_types TO authenticated;
GRANT ALL ON public.vehicle_types TO service_role;
ALTER TABLE public.vehicle_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members read vehicle_types" ON public.vehicle_types FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_types.workspace_id AND m.user_id = auth.uid()));
CREATE POLICY "ws admins manage vehicle_types" ON public.vehicle_types FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_types.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_types.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'));

CREATE TABLE public.vehicle_models (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  vehicle_type_id UUID NOT NULL REFERENCES public.vehicle_types(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (vehicle_type_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_models TO authenticated;
GRANT ALL ON public.vehicle_models TO service_role;
ALTER TABLE public.vehicle_models ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members read vehicle_models" ON public.vehicle_models FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_models.workspace_id AND m.user_id = auth.uid()));
CREATE POLICY "ws admins manage vehicle_models" ON public.vehicle_models FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_models.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_models.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'));

CREATE TABLE public.vehicle_variants (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  vehicle_model_id UUID NOT NULL REFERENCES public.vehicle_models(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (vehicle_model_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_variants TO authenticated;
GRANT ALL ON public.vehicle_variants TO service_role;
ALTER TABLE public.vehicle_variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members read vehicle_variants" ON public.vehicle_variants FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_variants.workspace_id AND m.user_id = auth.uid()));
CREATE POLICY "ws admins manage vehicle_variants" ON public.vehicle_variants FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_variants.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_variants.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'));

CREATE TABLE public.colours (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  hex TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.colours TO authenticated;
GRANT ALL ON public.colours TO service_role;
ALTER TABLE public.colours ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members read colours" ON public.colours FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colours.workspace_id AND m.user_id = auth.uid()));
CREATE POLICY "ws admins manage colours" ON public.colours FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colours.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colours.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'));

ALTER TABLE public.products
  ADD COLUMN photo_url TEXT,
  ADD COLUMN vehicle_type_id UUID REFERENCES public.vehicle_types(id) ON DELETE RESTRICT,
  ADD COLUMN vehicle_model_id UUID REFERENCES public.vehicle_models(id) ON DELETE RESTRICT,
  ADD COLUMN vehicle_variant_id UUID REFERENCES public.vehicle_variants(id) ON DELETE RESTRICT,
  ADD COLUMN colour_id UUID REFERENCES public.colours(id) ON DELETE RESTRICT;

ALTER TABLE public.products ALTER COLUMN sale_price DROP NOT NULL;
ALTER TABLE public.products ALTER COLUMN cost_price DROP NOT NULL;

CREATE TRIGGER update_vehicle_types_updated_at BEFORE UPDATE ON public.vehicle_types FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_vehicle_models_updated_at BEFORE UPDATE ON public.vehicle_models FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_vehicle_variants_updated_at BEFORE UPDATE ON public.vehicle_variants FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_colours_updated_at BEFORE UPDATE ON public.colours FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
