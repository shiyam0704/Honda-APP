ALTER TABLE public.load_plans DROP CONSTRAINT IF EXISTS load_plans_status_check;

ALTER TABLE public.load_plans
  ADD CONSTRAINT load_plans_status_check CHECK (
    status = ANY (ARRAY['draft','submitted','approved','rejected','planned','dispatched','received','cancelled'])
  );