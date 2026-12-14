CREATE OR REPLACE FUNCTION public.log_audit_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  row_data jsonb;
  old_data jsonb;
  new_data jsonb;
  diff jsonb := '{}'::jsonb;
  k text;
  act text;
  label text;
  actor_email text;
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

  IF act IN ('insert', 'delete') THEN
    diff := jsonb_build_object('__row', row_data);
  END IF;

  SELECT p.full_name INTO label FROM public.profiles p WHERE p.id = auth.uid();

  IF label IS NULL AND auth.uid() IS NOT NULL THEN
    SELECT u.email INTO actor_email FROM auth.users u WHERE u.id = auth.uid();
    IF actor_email IS NOT NULL THEN
      SELECT e.name INTO label
      FROM public.employees e
      WHERE lower(e.email) = lower(actor_email)
      LIMIT 1;
    END IF;
  END IF;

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
$function$;