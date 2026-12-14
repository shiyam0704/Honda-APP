CREATE OR REPLACE FUNCTION public.purge_old_load_plans() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  DELETE FROM public.load_plan_items WHERE load_plan_id IN (SELECT id FROM public.load_plans WHERE planned_date < DATE '2026-09-01');
  DELETE FROM public.load_plans WHERE planned_date < DATE '2026-09-01';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.purge_old_load_plans() FROM public, anon, authenticated;