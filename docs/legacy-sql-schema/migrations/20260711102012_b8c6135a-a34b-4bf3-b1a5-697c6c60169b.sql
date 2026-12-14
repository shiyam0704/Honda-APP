
-- Allow ws members to insert adjustment/transfer ledger rows (needed for
-- Stock Adjustment and Stock Transfer features). Admin-write policy remains.
CREATE POLICY "sl_member_insert_ops" ON public.stock_ledger
  FOR INSERT TO authenticated
  WITH CHECK (
    private.is_workspace_member(auth.uid(), workspace_id)
    AND source_type IN ('adjustment','transfer')
  );

-- Make post_stock_transfer SECURITY INVOKER so it runs under RLS
CREATE OR REPLACE FUNCTION public.post_stock_transfer(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  t record;
  it record;
  new_qty numeric;
  ref text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF t.status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft transfers can be posted';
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

    INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
      qty_delta, direction, source_type, source_id, reference, created_by)
    VALUES (t.workspace_id, t.from_dealer_id, t.from_location_id, it.product_id,
      -it.quantity, 'out', 'transfer', t.id, ref, auth.uid());

    INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
    VALUES (t.workspace_id, it.product_id, t.to_location_id, t.to_dealer_id, it.quantity, now())
    ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
      SET quantity = public.stocks.quantity + it.quantity,
          updated_at = now(),
          dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id);

    INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
      qty_delta, direction, source_type, source_id, reference, created_by)
    VALUES (t.workspace_id, t.to_dealer_id, t.to_location_id, it.product_id,
      it.quantity, 'in', 'transfer', t.id, ref, auth.uid());
  END LOOP;

  UPDATE public.stock_transfers SET status = 'posted', posted_at = now() WHERE id = _id;
END;
$$;
