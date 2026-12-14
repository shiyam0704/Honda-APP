CREATE OR REPLACE FUNCTION public.can_manage_transfer_dealer(_ws uuid, _dealer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = _ws AND m.user_id = auth.uid()
      AND m.role::text IN ('platform_admin','admin','senior_manager')
  ) OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text = 'platform_admin')
  OR (_dealer IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.workspace_members m
    JOIN auth.users u ON u.id = m.user_id
    JOIN public.employees e ON e.workspace_id = _ws AND lower(e.email) = lower(u.email) AND e.active IS NOT FALSE
    WHERE m.workspace_id = _ws AND m.user_id = auth.uid()
      AND m.role::text IN ('general_manager','manager')
      AND e.dealer_id = _dealer
  ));
$$;
GRANT EXECUTE ON FUNCTION public.can_manage_transfer_dealer(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.transfer_dealer_label(_dealer uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT code FROM public.locations WHERE id = _dealer), 'the dealer');
$$;

CREATE OR REPLACE FUNCTION public.trg_stock_transfer_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.status = 'draft' AND NOT public.can_manage_transfer_dealer(NEW.workspace_id, NEW.from_dealer_id) THEN
    RAISE EXCEPTION 'Only % managers can create or edit this transfer', public.transfer_dealer_label(NEW.from_dealer_id);
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS stock_transfer_guard ON public.stock_transfers;
CREATE TRIGGER stock_transfer_guard BEFORE INSERT OR UPDATE OF from_dealer_id, from_location_id, to_dealer_id, to_location_id, transfer_date
ON public.stock_transfers FOR EACH ROW EXECUTE FUNCTION public.trg_stock_transfer_guard();

DROP POLICY IF EXISTS "ws members write transfer items" ON public.stock_transfer_items;
CREATE POLICY "source managers write transfer items" ON public.stock_transfer_items FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.stock_transfers t WHERE t.id = transfer_id AND t.status = 'draft'
  AND public.can_manage_transfer_dealer(t.workspace_id, t.from_dealer_id)))
WITH CHECK (EXISTS (SELECT 1 FROM public.stock_transfers t WHERE t.id = transfer_id AND t.status = 'draft'
  AND public.can_manage_transfer_dealer(t.workspace_id, t.from_dealer_id)));

DROP POLICY IF EXISTS "ws members delete draft transfers" ON public.stock_transfers;
CREATE POLICY "source managers delete draft transfers" ON public.stock_transfers FOR DELETE TO authenticated
USING (status = 'draft' AND public.can_manage_transfer_dealer(workspace_id, from_dealer_id));

CREATE OR REPLACE FUNCTION public.assert_transfer_side(_id uuid, _side text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; d uuid;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id;
  d := CASE WHEN _side = 'to' THEN t.to_dealer_id ELSE t.from_dealer_id END;
  IF NOT public.can_manage_transfer_dealer(t.workspace_id, d) THEN
    IF _side = 'to' THEN
      RAISE EXCEPTION 'Only % managers can receive this transfer', public.transfer_dealer_label(d);
    ELSE
      RAISE EXCEPTION 'Only % managers can send or cancel this transfer', public.transfer_dealer_label(d);
    END IF;
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.dispatch_stock_transfer_guarded(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.assert_transfer_side(_id,'from'); END; $$;

DO $$
DECLARE src text;
BEGIN
  src := pg_get_functiondef('public.dispatch_stock_transfer'::regproc);
  src := replace(src, 'PERFORM public.assert_transfer_member(t.workspace_id);', 'PERFORM public.assert_transfer_member(t.workspace_id); PERFORM public.assert_transfer_side(_id, ''from'');');
  EXECUTE src;
  src := pg_get_functiondef('public.cancel_stock_transfer'::regproc);
  src := replace(src, 'PERFORM public.assert_transfer_member(t.workspace_id);', 'PERFORM public.assert_transfer_member(t.workspace_id); PERFORM public.assert_transfer_side(_id, ''from'');');
  EXECUTE src;
  src := pg_get_functiondef('public.post_stock_transfer'::regproc);
  src := replace(src, 'PERFORM public.assert_transfer_member(t.workspace_id);', 'PERFORM public.assert_transfer_member(t.workspace_id); PERFORM public.assert_transfer_side(_id, ''to'');');
  EXECUTE src;
END $$;
DROP FUNCTION public.dispatch_stock_transfer_guarded(uuid);