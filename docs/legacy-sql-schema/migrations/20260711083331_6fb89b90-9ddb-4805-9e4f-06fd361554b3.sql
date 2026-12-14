REVOKE EXECUTE ON FUNCTION public.get_workspace_by_slug(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_workspace_branding(text) FROM PUBLIC, anon, authenticated;

-- Convert next_purchase_number to SECURITY INVOKER; membership check + RLS on purchase_number_config still apply.
CREATE OR REPLACE FUNCTION public.next_purchase_number(_ws uuid, _dealer uuid, _doc_type text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
DECLARE
  cfg_id uuid;
  new_prefix text;
  new_seq integer;
BEGIN
  IF NOT private.is_workspace_member(auth.uid(), _ws) THEN
    RAISE EXCEPTION 'Not a member of this workspace';
  END IF;

  SELECT id, prefix, next_seq INTO cfg_id, new_prefix, new_seq
    FROM public.purchase_number_config
   WHERE workspace_id = _ws
     AND doc_type = _doc_type
     AND dealer_id = _dealer
   FOR UPDATE;

  IF NOT FOUND THEN
    SELECT id, prefix, next_seq INTO cfg_id, new_prefix, new_seq
      FROM public.purchase_number_config
     WHERE workspace_id = _ws
       AND doc_type = _doc_type
       AND dealer_id IS NULL
     FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    new_prefix := CASE _doc_type
      WHEN 'request' THEN 'PR-'
      WHEN 'order' THEN 'PO-'
      WHEN 'load_plan' THEN 'LP-'
      WHEN 'purchase' THEN 'PUR-'
    END;
    new_seq := 1;
    INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
    VALUES (_ws, NULL, _doc_type, new_prefix, new_seq + 1)
    RETURNING id INTO cfg_id;
  ELSE
    UPDATE public.purchase_number_config SET next_seq = new_seq + 1, updated_at = now() WHERE id = cfg_id;
  END IF;

  RETURN new_prefix || LPAD(new_seq::text, 4, '0');
END;
$function$;
