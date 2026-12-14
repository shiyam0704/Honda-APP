CREATE OR REPLACE FUNCTION public.next_purchase_number(_ws uuid, _dealer uuid, _doc_type text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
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

INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT w.id, r.role, 'purchases.transit.upload',
       r.role IN ('admin','senior_manager','general_manager','manager')
FROM public.workspaces w
CROSS JOIN (SELECT unnest(enum_range(NULL::public.app_role)) AS role) r
WHERE r.role <> 'platform_admin'
ON CONFLICT DO NOTHING;

UPDATE public.role_permissions rp
SET allowed = true
WHERE rp.permission_key = 'purchases.transit.upload'
  AND EXISTS (
    SELECT 1 FROM public.role_permissions src
    WHERE src.workspace_id = rp.workspace_id
      AND src.role = rp.role
      AND src.permission_key = 'purchases.data.manage'
      AND src.allowed = true
  );

CREATE OR REPLACE FUNCTION public.import_supplier_vehicle_units(_workspace_id uuid, _dealer_id uuid, _location_id uuid, _number text, _supplier text, _file_name text, _items jsonb, _units jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  caller_role public.app_role;
  purchase_id uuid;
  unit_count integer;
  item_count integer;
  is_transit boolean := _location_id IS NULL;
BEGIN
  SELECT wm.role INTO caller_role
  FROM public.workspace_members wm
  WHERE wm.workspace_id = _workspace_id AND wm.user_id = auth.uid();

  IF caller_role IS NULL THEN
    RAISE EXCEPTION 'You are not a member of this company';
  END IF;

  IF caller_role <> 'admin'::public.app_role AND NOT EXISTS (
    SELECT 1 FROM public.role_permissions rp
    WHERE rp.workspace_id = _workspace_id
      AND rp.role = caller_role
      AND rp.permission_key IN ('purchases.transit.upload', 'purchases.data.manage')
      AND rp.allowed = true
  ) THEN
    RAISE EXCEPTION 'You do not have permission to import in-transit units';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = _dealer_id AND l.workspace_id = _workspace_id AND l.kind = 'dealer'
  ) THEN
    RAISE EXCEPTION 'The selected dealer is invalid';
  END IF;

  IF _location_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = _location_id AND l.workspace_id = _workspace_id
      AND l.kind = 'branch' AND l.parent_id = _dealer_id
  ) THEN
    RAISE EXCEPTION 'The selected branch does not belong to this dealer';
  END IF;

  IF jsonb_typeof(_units) IS DISTINCT FROM 'array' OR jsonb_array_length(_units) = 0 THEN
    RAISE EXCEPTION 'No importable vehicle units were supplied';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(_units) u
    WHERE nullif(btrim(u->>'frame_number'), '') IS NULL
       OR nullif(btrim(u->>'engine_number'), '') IS NULL
       OR nullif(u->>'product_id', '') IS NULL
       OR nullif(u->>'vehicle_model_id', '') IS NULL
       OR nullif(u->>'vehicle_variant_id', '') IS NULL
       OR nullif(u->>'colour_id', '') IS NULL
  ) THEN
    RAISE EXCEPTION 'Every unit needs frame, engine, product, model, variant and colour links';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      SELECT lower(btrim(u->>'frame_number')) AS value
      FROM jsonb_array_elements(_units) u
      GROUP BY lower(btrim(u->>'frame_number')) HAVING count(*) > 1
    ) duplicates
  ) THEN
    RAISE EXCEPTION 'The file contains duplicate frame numbers';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      SELECT lower(btrim(u->>'engine_number')) AS value
      FROM jsonb_array_elements(_units) u
      GROUP BY lower(btrim(u->>'engine_number')) HAVING count(*) > 1
    ) duplicates
  ) THEN
    RAISE EXCEPTION 'The file contains duplicate engine numbers';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(_units) u
    JOIN public.vehicle_units vu ON vu.workspace_id = _workspace_id
      AND lower(btrim(vu.frame_number)) = lower(btrim(u->>'frame_number'))
  ) THEN
    RAISE EXCEPTION 'One or more frame numbers already exist; refresh the preview and retry';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(_units) u
    JOIN public.vehicle_units vu ON vu.workspace_id = _workspace_id
      AND lower(btrim(vu.engine_number)) = lower(btrim(u->>'engine_number'))
  ) THEN
    RAISE EXCEPTION 'One or more engine numbers already exist; refresh the preview and retry';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(_units) u
    LEFT JOIN public.products p ON p.id = (u->>'product_id')::uuid
      AND p.workspace_id = _workspace_id AND p.active = true
    LEFT JOIN public.vehicle_models vm ON vm.id = (u->>'vehicle_model_id')::uuid
      AND vm.workspace_id = _workspace_id
    LEFT JOIN public.vehicle_variants vv ON vv.id = (u->>'vehicle_variant_id')::uuid
      AND vv.workspace_id = _workspace_id
    LEFT JOIN public.colours c ON c.id = (u->>'colour_id')::uuid
      AND c.workspace_id = _workspace_id
    WHERE p.id IS NULL OR vm.id IS NULL OR vv.id IS NULL OR c.id IS NULL
  ) THEN
    RAISE EXCEPTION 'One or more units have missing or invalid catalog links';
  END IF;

  INSERT INTO public.purchases (
    workspace_id, dealer_id, location_id, number, reference, supplier,
    date, status, notes, created_by
  ) VALUES (
    _workspace_id, _dealer_id, _location_id, _number, _number,
    coalesce(nullif(btrim(_supplier), ''), 'HMSI'), current_date, 'draft',
    'Imported from supplier file: ' || coalesce(_file_name, ''), auth.uid()
  ) RETURNING id INTO purchase_id;

  INSERT INTO public.purchase_items (
    purchase_id, workspace_id, product_id, vehicle_model_id,
    vehicle_variant_id, colour_id, quantity
  )
  SELECT purchase_id, _workspace_id,
    (i->>'product_id')::uuid, (i->>'vehicle_model_id')::uuid,
    (i->>'vehicle_variant_id')::uuid, (i->>'colour_id')::uuid,
    (i->>'quantity')::numeric
  FROM jsonb_array_elements(_items) i;
  GET DIAGNOSTICS item_count = ROW_COUNT;

  INSERT INTO public.vehicle_units
  SELECT (jsonb_populate_record(
    NULL::public.vehicle_units,
    (u - 'id' - 'workspace_id' - 'dealer_id' - 'location_id' - 'purchase_id'
       - 'vehicle_status' - 'physical_status' - 'received_date' - 'created_at' - 'updated_at')
    || jsonb_build_object(
      'id', gen_random_uuid(),
      'workspace_id', _workspace_id,
      'dealer_id', _dealer_id,
      'location_id', _location_id,
      'purchase_id', purchase_id,
      'vehicle_status', CASE WHEN is_transit THEN 'In Transit' ELSE 'Available' END,
      'physical_status', CASE WHEN is_transit THEN 'In Transit' ELSE 'Available' END,
      'received_date', CASE WHEN is_transit THEN NULL ELSE current_date END,
      'created_at', now(),
      'updated_at', now()
    )
  )).*
  FROM jsonb_array_elements(_units) u;
  GET DIAGNOSTICS unit_count = ROW_COUNT;

  IF NOT is_transit THEN
    UPDATE public.purchases
    SET status = 'received', received_at = now()
    WHERE id = purchase_id;
  END IF;

  RETURN jsonb_build_object(
    'purchaseId', purchase_id,
    'number', _number,
    'units', unit_count,
    'items', item_count,
    'inTransit', CASE WHEN is_transit THEN unit_count ELSE 0 END
  );
END;
$function$;