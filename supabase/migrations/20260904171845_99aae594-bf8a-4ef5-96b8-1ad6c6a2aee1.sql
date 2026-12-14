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
  transit_count integer;
  invalid_frame text;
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
    RAISE EXCEPTION 'You do not have permission to import stock units';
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

  SELECT u->>'frame_number' INTO invalid_frame
  FROM jsonb_array_elements(_units) u
  WHERE nullif(btrim(u->>'frame_number'), '') IS NULL
     OR nullif(btrim(u->>'engine_number'), '') IS NULL
     OR nullif(u->>'product_id', '') IS NULL
     OR nullif(u->>'vehicle_model_id', '') IS NULL
     OR nullif(u->>'vehicle_variant_id', '') IS NULL
     OR nullif(u->>'colour_id', '') IS NULL
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Frame % needs frame, engine, product, model, variant and colour links', coalesce(nullif(invalid_frame, ''), '(blank)');
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      SELECT lower(btrim(u->>'frame_number')) AS value
      FROM jsonb_array_elements(_units) u
      GROUP BY lower(btrim(u->>'frame_number')) HAVING count(*) > 1
    ) duplicates
  ) THEN
    RAISE EXCEPTION 'The selected rows contain duplicate frame numbers';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      SELECT lower(btrim(u->>'engine_number')) AS value
      FROM jsonb_array_elements(_units) u
      GROUP BY lower(btrim(u->>'engine_number')) HAVING count(*) > 1
    ) duplicates
  ) THEN
    RAISE EXCEPTION 'The selected rows contain duplicate engine numbers';
  END IF;

  SELECT u->>'frame_number' INTO invalid_frame
  FROM jsonb_array_elements(_units) u
  JOIN public.vehicle_units vu ON vu.workspace_id = _workspace_id
    AND lower(btrim(vu.frame_number)) = lower(btrim(u->>'frame_number'))
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Frame % already exists; refresh the preview and retry', invalid_frame;
  END IF;

  SELECT u->>'frame_number' INTO invalid_frame
  FROM jsonb_array_elements(_units) u
  JOIN public.vehicle_units vu ON vu.workspace_id = _workspace_id
    AND lower(btrim(vu.engine_number)) = lower(btrim(u->>'engine_number'))
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'The engine for frame % already belongs to another unit', invalid_frame;
  END IF;

  SELECT u->>'frame_number' INTO invalid_frame
  FROM jsonb_array_elements(_units) u
  LEFT JOIN public.products p ON p.id = (u->>'product_id')::uuid
    AND p.workspace_id = _workspace_id AND p.active = true
  LEFT JOIN public.vehicle_models vm ON vm.id = (u->>'vehicle_model_id')::uuid
    AND vm.workspace_id = _workspace_id
  LEFT JOIN public.vehicle_variants vv ON vv.id = (u->>'vehicle_variant_id')::uuid
    AND vv.workspace_id = _workspace_id
  LEFT JOIN public.colours c ON c.id = (u->>'colour_id')::uuid
    AND c.workspace_id = _workspace_id
  WHERE p.id IS NULL OR vm.id IS NULL OR vv.id IS NULL OR c.id IS NULL
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Frame % has missing or invalid product links', invalid_frame;
  END IF;

  SELECT u->>'frame_number' INTO invalid_frame
  FROM jsonb_array_elements(_units) u
  LEFT JOIN public.locations l ON l.id = nullif(u->>'location_id', '')::uuid
    AND l.workspace_id = _workspace_id AND l.kind = 'branch' AND l.parent_id = _dealer_id
  WHERE nullif(u->>'location_id', '') IS NOT NULL AND l.id IS NULL
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Frame % has a branch that does not belong to the selected dealer', invalid_frame;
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
    (u - 'id' - 'workspace_id' - 'dealer_id' - 'purchase_id' - 'created_at' - 'updated_at')
    || jsonb_build_object(
      'id', gen_random_uuid(),
      'workspace_id', _workspace_id,
      'dealer_id', _dealer_id,
      'location_id', CASE
        WHEN lower(coalesce(u->>'vehicle_status', '')) LIKE '%transit%' OR nullif(u->>'location_id', '') IS NULL THEN NULL
        ELSE (u->>'location_id')::uuid
      END,
      'purchase_id', purchase_id,
      'vehicle_status', CASE
        WHEN lower(coalesce(u->>'vehicle_status', '')) LIKE '%transit%' OR nullif(u->>'location_id', '') IS NULL THEN 'In Transit'
        ELSE 'Available'
      END,
      'physical_status', CASE
        WHEN lower(coalesce(u->>'vehicle_status', '')) LIKE '%transit%' OR nullif(u->>'location_id', '') IS NULL THEN 'In Transit'
        ELSE 'Available'
      END,
      'received_date', CASE
        WHEN lower(coalesce(u->>'vehicle_status', '')) LIKE '%transit%' OR nullif(u->>'location_id', '') IS NULL THEN NULL
        ELSE coalesce(nullif(u->>'received_date', '')::date, current_date)
      END,
      'created_at', now(),
      'updated_at', now()
    )
  )).*
  FROM jsonb_array_elements(_units) u;
  GET DIAGNOSTICS unit_count = ROW_COUNT;

  SELECT count(*) INTO transit_count
  FROM jsonb_array_elements(_units) u
  WHERE lower(coalesce(u->>'vehicle_status', '')) LIKE '%transit%'
     OR nullif(u->>'location_id', '') IS NULL;

  RETURN jsonb_build_object(
    'purchaseId', purchase_id,
    'number', _number,
    'units', unit_count,
    'items', item_count,
    'inTransit', transit_count
  );
END;
$function$;