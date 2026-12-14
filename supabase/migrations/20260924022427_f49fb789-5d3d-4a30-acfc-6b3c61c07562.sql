ALTER TABLE public.load_plans DROP CONSTRAINT IF EXISTS load_plans_status_check;
ALTER TABLE public.load_plans ADD CONSTRAINT load_plans_status_check CHECK (status = ANY (ARRAY['draft','submitted','approved','rejected','planned','part_dispatched','dispatched','received','cancelled']));

CREATE OR REPLACE FUNCTION public.purge_old_load_plans() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer; cutoff date := date_trunc('month', (now() at time zone 'Asia/Kolkata'))::date;
BEGIN
  DELETE FROM public.load_plan_items WHERE load_plan_id IN (SELECT id FROM public.load_plans WHERE planned_date < cutoff);
  DELETE FROM public.load_plans WHERE planned_date < cutoff;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.purge_old_load_plans() FROM public, anon, authenticated;

CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('purge-old-load-plans', '40 18 * * *', $$SELECT public.purge_old_load_plans()$$);