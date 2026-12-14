ALTER TABLE public.vehicle_units
  ADD COLUMN IF NOT EXISTS sold_location_id uuid REFERENCES public.locations(id);

CREATE INDEX IF NOT EXISTS vehicle_units_sold_location_idx ON public.vehicle_units(sold_location_id);