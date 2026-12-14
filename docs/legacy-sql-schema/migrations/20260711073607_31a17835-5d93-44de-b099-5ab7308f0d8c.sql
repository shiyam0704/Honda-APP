
ALTER TABLE public.load_plans ADD COLUMN IF NOT EXISTS purchase_request_id uuid REFERENCES public.purchase_requests(id) ON DELETE SET NULL;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS load_plan_id uuid REFERENCES public.load_plans(id) ON DELETE SET NULL;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS purchase_order_id uuid REFERENCES public.purchase_orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_load_plans_request ON public.load_plans(purchase_request_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_loadplan ON public.purchase_orders(load_plan_id);
CREATE INDEX IF NOT EXISTS idx_purchases_order ON public.purchases(purchase_order_id);
