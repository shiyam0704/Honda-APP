
-- 1. Locations hierarchy
ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'dealer',
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.locations(id) ON DELETE RESTRICT;

ALTER TABLE public.locations
  DROP CONSTRAINT IF EXISTS locations_kind_check;
ALTER TABLE public.locations
  ADD CONSTRAINT locations_kind_check CHECK (kind IN ('dealer','branch'));

-- Backfill: any existing rows already default to 'dealer' with no parent.
UPDATE public.locations SET kind = 'dealer', parent_id = NULL WHERE kind IS NULL;

CREATE OR REPLACE FUNCTION public.validate_location_hierarchy()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  parent_kind text;
  parent_ws uuid;
BEGIN
  IF NEW.kind = 'dealer' THEN
    IF NEW.parent_id IS NOT NULL THEN
      RAISE EXCEPTION 'Dealer locations cannot have a parent';
    END IF;
  ELSIF NEW.kind = 'branch' THEN
    IF NEW.parent_id IS NULL THEN
      RAISE EXCEPTION 'Branch locations require a parent dealer';
    END IF;
    SELECT kind, workspace_id INTO parent_kind, parent_ws
      FROM public.locations WHERE id = NEW.parent_id;
    IF parent_kind IS DISTINCT FROM 'dealer' THEN
      RAISE EXCEPTION 'Branch parent must be a dealer';
    END IF;
    IF parent_ws IS DISTINCT FROM NEW.workspace_id THEN
      RAISE EXCEPTION 'Branch and dealer must be in the same workspace';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_location_hierarchy ON public.locations;
CREATE TRIGGER trg_validate_location_hierarchy
  BEFORE INSERT OR UPDATE ON public.locations
  FOR EACH ROW EXECUTE FUNCTION public.validate_location_hierarchy();

-- 2. Add dealer_id to transactional tables; add location_id to leads
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;
ALTER TABLE public.purchases
  ADD COLUMN IF NOT EXISTS dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;
ALTER TABLE public.stocks
  ADD COLUMN IF NOT EXISTS dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;

-- Backfill: existing rows had location_id as the (dealer-level) location.
UPDATE public.sales     SET dealer_id = location_id WHERE dealer_id IS NULL AND location_id IS NOT NULL;
UPDATE public.purchases SET dealer_id = location_id WHERE dealer_id IS NULL AND location_id IS NOT NULL;
UPDATE public.employees SET dealer_id = location_id WHERE dealer_id IS NULL AND location_id IS NOT NULL;
UPDATE public.stocks    SET dealer_id = location_id WHERE dealer_id IS NULL AND location_id IS NOT NULL;

-- Since existing locations became dealers, existing location_id points at a dealer,
-- not a branch. Move it to dealer_id and null the branch reference.
UPDATE public.sales     SET location_id = NULL WHERE location_id = dealer_id;
UPDATE public.purchases SET location_id = NULL WHERE location_id = dealer_id;
UPDATE public.employees SET location_id = NULL WHERE location_id = dealer_id;
-- stocks.location_id is NOT NULL; keep it pointing at the dealer for now — a branch is optional.
-- We relax the NOT NULL to allow future rows to store branch OR dealer separately.
ALTER TABLE public.stocks ALTER COLUMN location_id DROP NOT NULL;
UPDATE public.stocks    SET location_id = NULL WHERE location_id = dealer_id;

-- 3. Trigger to derive/validate dealer from branch on transactional tables
CREATE OR REPLACE FUNCTION public.sync_dealer_from_branch()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  branch_parent uuid;
  branch_kind text;
BEGIN
  IF NEW.location_id IS NOT NULL THEN
    SELECT parent_id, kind INTO branch_parent, branch_kind
      FROM public.locations WHERE id = NEW.location_id;
    IF branch_kind = 'branch' THEN
      IF NEW.dealer_id IS NULL THEN
        NEW.dealer_id := branch_parent;
      ELSIF NEW.dealer_id <> branch_parent THEN
        RAISE EXCEPTION 'Branch does not belong to the selected dealer';
      END IF;
    ELSIF branch_kind = 'dealer' THEN
      -- location_id points at a dealer directly; treat as dealer-level
      IF NEW.dealer_id IS NULL THEN
        NEW.dealer_id := NEW.location_id;
      END IF;
      NEW.location_id := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_dealer_sales ON public.sales;
CREATE TRIGGER trg_sync_dealer_sales BEFORE INSERT OR UPDATE ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.sync_dealer_from_branch();

DROP TRIGGER IF EXISTS trg_sync_dealer_purchases ON public.purchases;
CREATE TRIGGER trg_sync_dealer_purchases BEFORE INSERT OR UPDATE ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.sync_dealer_from_branch();

DROP TRIGGER IF EXISTS trg_sync_dealer_employees ON public.employees;
CREATE TRIGGER trg_sync_dealer_employees BEFORE INSERT OR UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.sync_dealer_from_branch();

DROP TRIGGER IF EXISTS trg_sync_dealer_stocks ON public.stocks;
CREATE TRIGGER trg_sync_dealer_stocks BEFORE INSERT OR UPDATE ON public.stocks
  FOR EACH ROW EXECUTE FUNCTION public.sync_dealer_from_branch();

DROP TRIGGER IF EXISTS trg_sync_dealer_leads ON public.leads;
CREATE TRIGGER trg_sync_dealer_leads BEFORE INSERT OR UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.sync_dealer_from_branch();
