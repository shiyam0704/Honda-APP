CREATE OR REPLACE FUNCTION public.unit_is_committed(_unit uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.sales_invoices i WHERE i.vehicle_unit_id = _unit AND lower(coalesce(i.status,'')) <> 'cancelled') THEN 'invoiced'
    WHEN EXISTS (SELECT 1 FROM public.sales_allocations a WHERE a.vehicle_unit_id = _unit AND lower(coalesce(a.status,'')) <> 'cancelled') THEN 'allocated'
    ELSE NULL
  END
$$;

REVOKE ALL ON FUNCTION public.unit_is_committed(uuid) FROM public, anon, authenticated;