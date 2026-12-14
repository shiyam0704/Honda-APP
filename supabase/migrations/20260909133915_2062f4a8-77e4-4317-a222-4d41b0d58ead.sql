DROP INDEX IF EXISTS public.sales_allocations_unit_active_uidx;
CREATE UNIQUE INDEX sales_allocations_unit_active_uidx
  ON public.sales_allocations (vehicle_unit_id)
  WHERE (status NOT IN ('cancelled','canceled','void','voided') AND vehicle_unit_id IS NOT NULL);