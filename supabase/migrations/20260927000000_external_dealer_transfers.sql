CREATE TABLE public.external_dealers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX external_dealers_ws_name_key ON public.external_dealers (workspace_id, lower(name));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.external_dealers TO authenticated;
GRANT ALL ON public.external_dealers TO service_role;
ALTER TABLE public.external_dealers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members read external dealers" ON public.external_dealers FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members add external dealers" ON public.external_dealers FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "managers edit external dealers" ON public.external_dealers FOR UPDATE TO authenticated
  USING (public.can_manage_transfer_dealer(workspace_id, NULL) OR EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = external_dealers.workspace_id AND m.user_id = auth.uid() AND m.role::text IN ('general_manager','manager')))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "admins delete external dealers" ON public.external_dealers FOR DELETE TO authenticated
  USING (public.can_manage_transfer_dealer(workspace_id, NULL));
CREATE TRIGGER external_dealers_updated_at BEFORE UPDATE ON public.external_dealers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.stock_transfers ADD COLUMN to_external_dealer_id uuid REFERENCES public.external_dealers(id);
CREATE INDEX stock_transfers_ext_dealer_idx ON public.stock_transfers (to_external_dealer_id) WHERE to_external_dealer_id IS NOT NULL;
ALTER TABLE public.stock_transfers DROP CONSTRAINT stock_transfers_status_chk;
ALTER TABLE public.stock_transfers ADD CONSTRAINT stock_transfers_status_chk CHECK (status = ANY (ARRAY['draft','in_transit','received','sent_out','cancelled']));

CREATE OR REPLACE FUNCTION public.dispatch_stock_transfer(_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  t record; it record; committed text; ext boolean;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id); PERFORM public.assert_transfer_side(_id, 'from');
  IF t.status <> 'draft' THEN RAISE EXCEPTION 'Only draft transfers can be dispatched'; END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN RAISE EXCEPTION 'Source dealer/branch is required'; END IF;
  ext := t.to_external_dealer_id IS NOT NULL;
  IF NOT ext THEN
    IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN RAISE EXCEPTION 'Destination dealer/branch is required'; END IF;
    IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
      RAISE EXCEPTION 'Source and destination must differ';
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stock_transfer_items WHERE transfer_id = _id) THEN
    RAISE EXCEPTION 'Add at least one vehicle before dispatching';
  END IF;

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.vehicle_unit_id IS NOT NULL THEN
      committed := public.unit_is_committed(it.vehicle_unit_id);
      IF committed = 'invoiced' THEN RAISE EXCEPTION 'This vehicle is already invoiced and cannot be transferred'; END IF;
      IF ext THEN
        IF committed IS NOT NULL THEN RAISE EXCEPTION 'An allocated vehicle cannot be sent to an outside dealer'; END IF;
        UPDATE public.vehicle_units
          SET vehicle_status = 'Transferred Out', physical_status = 'Transferred Out', updated_at = now()
        WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
      ELSE
        UPDATE public.vehicle_units
          SET dealer_id = COALESCE(t.to_dealer_id, dealer_id), location_id = NULL, received_date = NULL,
              vehicle_status = CASE WHEN committed IS NULL THEN 'In Transit' ELSE vehicle_status END,
              physical_status = CASE WHEN committed IS NULL THEN 'In Transit' ELSE physical_status END,
              updated_at = now()
        WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
      END IF;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = CASE WHEN ext THEN 'sent_out' ELSE 'in_transit' END,
         dispatched_at = now(), dispatched_by = auth.uid()
   WHERE id = _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_stock_transfer(_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t record; it record; committed text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id); PERFORM public.assert_transfer_side(_id, 'from');
  IF t.status NOT IN ('draft', 'in_transit', 'sent_out') THEN
    RAISE EXCEPTION 'Only draft, in-transit or sent-out transfers can be cancelled';
  END IF;
  IF t.status IN ('in_transit', 'sent_out') THEN
    FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
      IF it.vehicle_unit_id IS NOT NULL THEN
        committed := public.unit_is_committed(it.vehicle_unit_id);
        UPDATE public.vehicle_units
          SET dealer_id = COALESCE(t.from_dealer_id, dealer_id), location_id = t.from_location_id,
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