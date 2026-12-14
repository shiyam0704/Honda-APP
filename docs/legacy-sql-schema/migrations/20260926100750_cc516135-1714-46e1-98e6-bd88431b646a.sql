DELETE FROM public.load_plan_items
WHERE load_plan_id IN (SELECT id FROM public.load_plans WHERE planned_date IS NULL OR planned_date < DATE '2026-09-21');

DELETE FROM public.load_plans
WHERE planned_date IS NULL OR planned_date < DATE '2026-09-21';

CREATE OR REPLACE FUNCTION public.purge_old_load_plans()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  removed integer;
BEGIN
  DELETE FROM public.load_plan_items
  WHERE load_plan_id IN (
    SELECT id FROM public.load_plans
    WHERE planned_date IS NULL OR planned_date < DATE '2026-09-21'
  );

  WITH gone AS (
    DELETE FROM public.load_plans
    WHERE planned_date IS NULL OR planned_date < DATE '2026-09-21'
    RETURNING 1
  )
  SELECT count(*) INTO removed FROM gone;

  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_old_load_plans() FROM public, anon, authenticated;