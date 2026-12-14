CREATE OR REPLACE FUNCTION public.dispatch_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF t.status <> 'draft' THEN RAISE EXCEPTION 'Only draft transfers can be dispatched'; END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stock_transfer_items WHERE transfer_id = _id) THEN
    RAISE EXCEPTION 'Add at least one vehicle before dispatching';
  END IF;

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.vehicle_unit_id IS NOT NULL THEN
      UPDATE public.vehicle_units
        SET dealer_id = COALESCE(t.to_dealer_id, dealer_id),
            location_id = NULL,
            received_date = NULL,
            vehicle_status = 'In Transit',
            physical_status = 'In Transit',
            updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'in_transit', dispatched_at = now(), dispatched_by = auth.uid()
   WHERE id = _id;
END;
$function$;