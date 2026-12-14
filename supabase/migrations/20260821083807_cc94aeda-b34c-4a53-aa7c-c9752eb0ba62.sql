ALTER TABLE public.vehicle_units
  ADD COLUMN IF NOT EXISTS fitting_status text,
  ADD COLUMN IF NOT EXISTS condition_status text,
  ADD COLUMN IF NOT EXISTS damage_note text;

ALTER TABLE public.vehicle_units
  DROP CONSTRAINT IF EXISTS vehicle_units_condition_status_check;
ALTER TABLE public.vehicle_units
  ADD CONSTRAINT vehicle_units_condition_status_check
  CHECK (condition_status IS NULL OR condition_status IN ('Good','Damaged'));

ALTER TABLE public.vehicle_units
  DROP CONSTRAINT IF EXISTS vehicle_units_fitting_status_check;
ALTER TABLE public.vehicle_units
  ADD CONSTRAINT vehicle_units_fitting_status_check
  CHECK (fitting_status IS NULL OR fitting_status IN ('Full Fitting','Unfitted'));

UPDATE public.vehicle_units
   SET fitting_status = 'Full Fitting', customer_name = NULL
 WHERE upper(btrim(coalesce(customer_name,''))) IN ('FULL FITTING','FULL FITTINGS');

UPDATE public.vehicle_units
   SET condition_status = 'Damaged',
       damage_note = COALESCE(damage_note, sub_status)
 WHERE condition_status IS NULL
   AND sub_status IS NOT NULL
   AND (sub_status ILIKE '%damage%' OR sub_status ILIKE '%painting%');