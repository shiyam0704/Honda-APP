CREATE OR REPLACE FUNCTION public.unit_is_committed(_unit uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.sales_invoices i WHERE i.vehicle_unit_id = _unit AND lower(coalesce(i.status,'')) <> 'cancelled') THEN 'invoiced'
    WHEN EXISTS (SELECT 1 FROM public.sales_allocations a WHERE a.vehicle_unit_id = _unit AND lower(coalesce(a.status,'')) <> 'cancelled') THEN 'allocated'
    ELSE NULL
  END
$$;

REVOKE ALL ON FUNCTION public.unit_is_committed(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.unit_is_committed(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.dispatch_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
  committed text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id);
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
      committed := public.unit_is_committed(it.vehicle_unit_id);
      IF committed = 'invoiced' THEN
        RAISE EXCEPTION 'This vehicle is already invoiced and cannot be transferred';
      END IF;
      UPDATE public.vehicle_units
        SET dealer_id = COALESCE(t.to_dealer_id, dealer_id),
            location_id = NULL,
            received_date = NULL,
            vehicle_status = CASE WHEN committed IS NULL THEN 'In Transit' ELSE vehicle_status END,
            physical_status = CASE WHEN committed IS NULL THEN 'In Transit' ELSE physical_status END,
            updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'in_transit', dispatched_at = now(), dispatched_by = auth.uid()
   WHERE id = _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.post_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
  new_qty numeric;
  ref text;
  committed text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id);
  IF t.status NOT IN ('draft', 'in_transit') THEN
    RAISE EXCEPTION 'Only draft or in-transit transfers can be received';
  END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;

  ref := COALESCE(t.number, t.id::text);

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.vehicle_unit_id IS NULL AND it.product_id IS NOT NULL THEN
      INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
      VALUES (t.workspace_id, it.product_id, t.from_location_id, t.from_dealer_id, -it.quantity, now())
      ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
        SET quantity = public.stocks.quantity - it.quantity,
            updated_at = now(),
            dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id)
      RETURNING quantity INTO new_qty;
      IF new_qty < 0 THEN
        RAISE EXCEPTION 'Insufficient stock at source for product %', it.product_id;
      END IF;

      INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
      VALUES (t.workspace_id, it.product_id, t.to_location_id, t.to_dealer_id, it.quantity, now())
      ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
        SET quantity = public.stocks.quantity + it.quantity,
            updated_at = now(),
            dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id);
    END IF;

    IF it.product_id IS NOT NULL THEN
      INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
        qty_delta, direction, source_type, source_id, reference, created_by)
      VALUES (t.workspace_id, t.from_dealer_id, t.from_location_id, it.product_id,
        -it.quantity, 'out', 'transfer', t.id, ref, auth.uid());

      INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
        qty_delta, direction, source_type, source_id, reference, created_by)
      VALUES (t.workspace_id, t.to_dealer_id, t.to_location_id, it.product_id,
        it.quantity, 'in', 'transfer', t.id, ref, auth.uid());
    END IF;

    IF it.vehicle_unit_id IS NOT NULL THEN
      committed := public.unit_is_committed(it.vehicle_unit_id);
      UPDATE public.vehicle_units
        SET dealer_id = COALESCE(t.to_dealer_id, dealer_id),
            location_id = t.to_location_id,
            vehicle_status = CASE WHEN committed IS NULL THEN 'Available' ELSE vehicle_status END,
            physical_status = CASE WHEN committed IS NULL THEN 'Available' ELSE physical_status END,
            received_date = CURRENT_DATE,
            updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'received', posted_at = COALESCE(posted_at, now()), received_at = now(), received_by = auth.uid()
   WHERE id = _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
  committed text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id);
  IF t.status NOT IN ('draft', 'in_transit') THEN
    RAISE EXCEPTION 'Only draft or in-transit transfers can be cancelled';
  END IF;

  IF t.status = 'in_transit' THEN
    FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
      IF it.vehicle_unit_id IS NOT NULL THEN
        committed := public.unit_is_committed(it.vehicle_unit_id);
        UPDATE public.vehicle_units
          SET dealer_id = COALESCE(t.from_dealer_id, dealer_id),
              location_id = t.from_location_id,
              vehicle_status = CASE WHEN committed IS NULL THEN 'Available' ELSE vehicle_status END,
              physical_status = CASE WHEN committed IS NULL THEN 'Available' ELSE physical_status END,
              updated_at = now()
        WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.stock_transfers SET status = 'cancelled' WHERE id = _id;
END;
$function$;