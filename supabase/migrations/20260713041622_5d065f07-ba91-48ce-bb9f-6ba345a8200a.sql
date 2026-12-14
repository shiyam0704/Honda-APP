ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL;