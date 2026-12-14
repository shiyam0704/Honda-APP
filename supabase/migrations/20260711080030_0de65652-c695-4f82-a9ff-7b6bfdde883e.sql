CREATE UNIQUE INDEX IF NOT EXISTS purchase_requests_ws_dealer_period_active_uidx
ON public.purchase_requests (workspace_id, dealer_id, period)
WHERE period IS NOT NULL AND status NOT IN ('cancelled', 'rejected');