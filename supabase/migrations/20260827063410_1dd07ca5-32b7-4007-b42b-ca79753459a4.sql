CREATE TABLE public.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  table_name text NOT NULL,
  record_id uuid,
  record_number text,
  customer_name text,
  dealer_id uuid,
  location_id uuid,
  action text NOT NULL,
  changed_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id uuid,
  actor_label text,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.audit_events TO authenticated;
GRANT ALL ON public.audit_events TO service_role;

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members can read their company audit history"
ON public.audit_events FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.workspace_members m
  WHERE m.workspace_id = audit_events.workspace_id AND m.user_id = auth.uid()
));

CREATE INDEX idx_audit_events_ws_created ON public.audit_events (workspace_id, created_at DESC);
CREATE INDEX idx_audit_events_record ON public.audit_events (record_id);

CREATE OR REPLACE FUNCTION public.log_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  row_data jsonb;
  old_data jsonb;
  new_data jsonb;
  diff jsonb := '{}'::jsonb;
  k text;
  act text;
  label text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    row_data := to_jsonb(OLD);
    act := 'delete';
  ELSIF TG_OP = 'INSERT' THEN
    row_data := to_jsonb(NEW);
    act := 'insert';
  ELSE
    row_data := to_jsonb(NEW);
    act := 'update';
    old_data := to_jsonb(OLD);
    new_data := to_jsonb(NEW);
    FOR k IN SELECT jsonb_object_keys(new_data) LOOP
      IF k IN ('updated_at', 'created_at') THEN CONTINUE; END IF;
      IF (old_data -> k) IS DISTINCT FROM (new_data -> k) THEN
        diff := diff || jsonb_build_object(k, jsonb_build_object('from', old_data -> k, 'to', new_data -> k));
      END IF;
    END LOOP;
    IF diff = '{}'::jsonb THEN RETURN NEW; END IF;
  END IF;

  IF act = 'insert' THEN
    diff := jsonb_build_object('__row', row_data);
  ELSIF act = 'delete' THEN
    diff := jsonb_build_object('__row', row_data);
  END IF;

  SELECT COALESCE(p.full_name, e.name) INTO label
  FROM public.profiles p
  FULL JOIN public.employees e ON e.user_id = auth.uid()
  WHERE p.id = auth.uid() OR e.user_id = auth.uid()
  LIMIT 1;

  INSERT INTO public.audit_events (
    workspace_id, table_name, record_id, record_number, customer_name,
    dealer_id, location_id, action, changed_fields, actor_user_id, actor_label
  ) VALUES (
    (row_data ->> 'workspace_id')::uuid,
    TG_TABLE_NAME,
    (row_data ->> 'id')::uuid,
    row_data ->> 'number',
    row_data ->> 'customer_name',
    NULLIF(row_data ->> 'dealer_id', '')::uuid,
    NULLIF(row_data ->> 'location_id', '')::uuid,
    act,
    diff,
    auth.uid(),
    COALESCE(label, CASE WHEN auth.uid() IS NULL THEN 'System / data sync' ELSE NULL END)
  );

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_audit_sales_invoices
AFTER INSERT OR UPDATE OR DELETE ON public.sales_invoices
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

CREATE TRIGGER trg_audit_sales_insurances
AFTER INSERT OR UPDATE OR DELETE ON public.sales_insurances
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

CREATE TRIGGER trg_audit_sales_registrations
AFTER INSERT OR UPDATE OR DELETE ON public.sales_registrations
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();