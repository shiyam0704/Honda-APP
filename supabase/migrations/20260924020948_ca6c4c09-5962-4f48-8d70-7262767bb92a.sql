ALTER TABLE public.load_plans DROP CONSTRAINT load_plans_workspace_id_number_key;
ALTER TABLE public.load_plans ADD CONSTRAINT load_plans_ws_dealer_number_key UNIQUE (workspace_id, dealer_id, number);