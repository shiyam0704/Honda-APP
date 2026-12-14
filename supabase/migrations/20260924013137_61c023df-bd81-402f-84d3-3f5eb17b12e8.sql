ALTER TABLE public.load_plans
  ADD COLUMN IF NOT EXISTS plan_group text,
  ADD COLUMN IF NOT EXISTS source_file text;

ALTER TABLE public.load_plan_items
  ADD COLUMN IF NOT EXISTS option_code text,
  ADD COLUMN IF NOT EXISTS model_name text,
  ADD COLUMN IF NOT EXISTS variant_name text,
  ADD COLUMN IF NOT EXISTS colour_name text;

CREATE INDEX IF NOT EXISTS load_plans_ws_planned_date_idx
  ON public.load_plans (workspace_id, planned_date DESC);

CREATE INDEX IF NOT EXISTS load_plan_items_ws_model_idx
  ON public.load_plan_items (workspace_id, vehicle_model_id, colour_id);