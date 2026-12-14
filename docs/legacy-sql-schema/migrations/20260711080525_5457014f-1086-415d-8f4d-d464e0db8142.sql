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
  IF NEW.status IN ('cancelled', 'rejected') THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.purchase_requests
    WHERE workspace_id = NEW.workspace_id
      AND dealer_id = NEW.dealer_id
      AND period = NEW.period
      AND status NOT IN ('cancelled', 'rejected')
      AND id <> NEW.id
  ) THEN
    RAISE EXCEPTION 'A purchase request for this dealer and period already exists.'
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