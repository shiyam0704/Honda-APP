
-- vehicle_types
DROP POLICY IF EXISTS "ws admins manage vehicle_types" ON public.vehicle_types;
CREATE POLICY "ws members manage vehicle_types" ON public.vehicle_types
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_types.workspace_id AND m.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_types.workspace_id AND m.user_id = auth.uid()));

-- vehicle_models
DROP POLICY IF EXISTS "ws admins manage vehicle_models" ON public.vehicle_models;
CREATE POLICY "ws members manage vehicle_models" ON public.vehicle_models
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_models.workspace_id AND m.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_models.workspace_id AND m.user_id = auth.uid()));

-- vehicle_variants
DROP POLICY IF EXISTS "ws admins manage vehicle_variants" ON public.vehicle_variants;
CREATE POLICY "ws members manage vehicle_variants" ON public.vehicle_variants
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_variants.workspace_id AND m.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_variants.workspace_id AND m.user_id = auth.uid()));

-- colour_groups
DROP POLICY IF EXISTS "Workspace admins manage colour_groups" ON public.colour_groups;
CREATE POLICY "ws members manage colour_groups" ON public.colour_groups
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colour_groups.workspace_id AND m.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colour_groups.workspace_id AND m.user_id = auth.uid()));

-- colours
DROP POLICY IF EXISTS "ws admins manage colours" ON public.colours;
CREATE POLICY "ws members manage colours" ON public.colours
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colours.workspace_id AND m.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colours.workspace_id AND m.user_id = auth.uid()));
