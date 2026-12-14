CREATE OR REPLACE FUNCTION public.validate_vehicle_unit_workspace_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.dealer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = NEW.dealer_id AND l.workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'Vehicle unit dealer must belong to the same workspace';
  END IF;

  IF NEW.location_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = NEW.location_id AND l.workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'Vehicle unit location must belong to the same workspace';
  END IF;

  IF NEW.product_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = NEW.product_id AND p.workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'Vehicle unit product must belong to the same workspace';
  END IF;

  IF NEW.vehicle_model_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.vehicle_models m
    WHERE m.id = NEW.vehicle_model_id AND m.workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'Vehicle unit model must belong to the same workspace';
  END IF;

  IF NEW.vehicle_variant_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.vehicle_variants v
    WHERE v.id = NEW.vehicle_variant_id AND v.workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'Vehicle unit variant must belong to the same workspace';
  END IF;

  IF NEW.colour_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.colours c
    WHERE c.id = NEW.colour_id AND c.workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'Vehicle unit colour must belong to the same workspace';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_vehicle_unit_workspace_links() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_vehicle_unit_workspace_links() TO service_role;

DROP TRIGGER IF EXISTS trg_validate_vehicle_unit_workspace_links ON public.vehicle_units;
CREATE TRIGGER trg_validate_vehicle_unit_workspace_links
BEFORE INSERT OR UPDATE OF workspace_id, dealer_id, location_id, product_id, vehicle_model_id, vehicle_variant_id, colour_id
ON public.vehicle_units
FOR EACH ROW EXECUTE FUNCTION public.validate_vehicle_unit_workspace_links();