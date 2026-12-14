CREATE UNIQUE INDEX IF NOT EXISTS vehicle_units_engine_unique
  ON public.vehicle_units (workspace_id, lower(engine_number))
  WHERE engine_number IS NOT NULL AND engine_number <> '';