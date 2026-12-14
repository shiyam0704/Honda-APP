DROP INDEX IF EXISTS public.purchase_requests_ws_dealer_period_active_uidx;

CREATE UNIQUE INDEX IF NOT EXISTS purchase_requests_ws_dealer_period_approved_uidx
ON public.purchase_requests (workspace_id, dealer_id, period)
WHERE period IS NOT NULL AND status = 'approved';

CREATE OR REPLACE FUNCTION public.enforce_unique_request_per_period()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.period IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM 'approved' THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.purchase_requests
    WHERE workspace_id = NEW.workspace_id
      AND dealer_id = NEW.dealer_id
      AND period = NEW.period
      AND status = 'approved'
      AND id <> NEW.id
  ) THEN
    RAISE EXCEPTION 'An approved purchase request for this dealer and period already exists.'
      USING ERRCODE = '23505';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_unique_request_per_period ON public.purchase_requests;
CREATE TRIGGER trg_enforce_unique_request_per_period
BEFORE INSERT OR UPDATE OF workspace_id, dealer_id, period, status
ON public.purchase_requests
FOR EACH ROW
EXECUTE FUNCTION public.enforce_unique_request_per_period();

REVOKE EXECUTE ON FUNCTION public.enforce_unique_request_per_period() FROM PUBLIC, anon, authenticated;