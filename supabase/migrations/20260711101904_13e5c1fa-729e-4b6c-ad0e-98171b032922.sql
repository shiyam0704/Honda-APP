
-- 1. stock_transfers
CREATE TABLE public.stock_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  number text,
  transfer_date date NOT NULL DEFAULT CURRENT_DATE,
  from_dealer_id uuid REFERENCES public.locations(id),
  from_location_id uuid REFERENCES public.locations(id),
  to_dealer_id uuid REFERENCES public.locations(id),
  to_location_id uuid REFERENCES public.locations(id),
  note text,
  status text NOT NULL DEFAULT 'draft',
  posted_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_transfers_status_chk CHECK (status IN ('draft','posted','cancelled'))
);
CREATE INDEX ON public.stock_transfers(workspace_id);
CREATE UNIQUE INDEX stock_transfers_ws_number_key ON public.stock_transfers(workspace_id, number) WHERE number IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.stock_transfers TO authenticated;
GRANT ALL ON public.stock_transfers TO service_role;
ALTER TABLE public.stock_transfers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ws members read transfers" ON public.stock_transfers
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members write transfers" ON public.stock_transfers
  FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update transfers" ON public.stock_transfers
  FOR UPDATE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete draft transfers" ON public.stock_transfers
  FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id) AND status <> 'posted');

CREATE TRIGGER trg_stock_transfers_updated_at
  BEFORE UPDATE ON public.stock_transfers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2. stock_transfer_items
CREATE TABLE public.stock_transfer_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id uuid NOT NULL REFERENCES public.stock_transfers(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  quantity numeric NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.stock_transfer_items(transfer_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.stock_transfer_items TO authenticated;
GRANT ALL ON public.stock_transfer_items TO service_role;
ALTER TABLE public.stock_transfer_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ws members read transfer items" ON public.stock_transfer_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.stock_transfers t
                  WHERE t.id = transfer_id
                    AND private.is_workspace_member(auth.uid(), t.workspace_id)));
CREATE POLICY "ws members write transfer items" ON public.stock_transfer_items
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.stock_transfers t
                  WHERE t.id = transfer_id
                    AND private.is_workspace_member(auth.uid(), t.workspace_id)
                    AND t.status = 'draft'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.stock_transfers t
                       WHERE t.id = transfer_id
                         AND private.is_workspace_member(auth.uid(), t.workspace_id)
                         AND t.status = 'draft'));

-- 3. next_stock_transfer_number
CREATE OR REPLACE FUNCTION public.next_stock_transfer_number(_ws uuid)
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  n int;
BEGIN
  IF NOT private.is_workspace_member(auth.uid(), _ws) THEN
    RAISE EXCEPTION 'Not a member of this workspace';
  END IF;
  SELECT COALESCE(MAX(NULLIF(regexp_replace(number, '\D', '', 'g'), '')::int), 0) + 1
    INTO n FROM public.stock_transfers WHERE workspace_id = _ws;
  RETURN 'ST-' || LPAD(n::text, 4, '0');
END;
$$;
REVOKE ALL ON FUNCTION public.next_stock_transfer_number(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_stock_transfer_number(uuid) TO authenticated;

-- 4. post_stock_transfer — SECURITY DEFINER (writes ledger + stocks atomically)
CREATE OR REPLACE FUNCTION public.post_stock_transfer(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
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
  IF NOT private.is_workspace_member(auth.uid(), t.workspace_id) THEN
    RAISE EXCEPTION 'Not a member of this workspace';
  END IF;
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
    -- OUT at source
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

    -- IN at destination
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
REVOKE ALL ON FUNCTION public.post_stock_transfer(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.post_stock_transfer(uuid) TO authenticated;
