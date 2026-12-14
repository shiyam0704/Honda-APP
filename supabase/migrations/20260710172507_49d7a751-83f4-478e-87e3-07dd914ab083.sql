
-- =========================================================================
-- 1. Helper: dealer access check (permissive: any workspace member for MVP;
--    tightened later by adding user↔dealer mapping without changing callers)
-- =========================================================================
CREATE OR REPLACE FUNCTION private.has_dealer_access(_user uuid, _dealer uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = _dealer
      AND private.is_workspace_member(_user, l.workspace_id)
  );
$$;

-- =========================================================================
-- 2. Extend purchases table
-- =========================================================================
ALTER TABLE public.purchases
  ADD COLUMN IF NOT EXISTS load_plan_id uuid,
  ADD COLUMN IF NOT EXISTS paid_by text,
  ADD COLUMN IF NOT EXISTS payment_ref text,
  ADD COLUMN IF NOT EXISTS received_at timestamptz,
  ADD COLUMN IF NOT EXISTS number text,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- =========================================================================
-- 3. Number config
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.purchase_number_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('request','order','load_plan','purchase')),
  prefix text NOT NULL DEFAULT 'PR-',
  next_seq integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS purchase_number_config_ws_dealer_type_key
  ON public.purchase_number_config (workspace_id, COALESCE(dealer_id, '00000000-0000-0000-0000-000000000000'::uuid), doc_type);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_number_config TO authenticated;
GRANT ALL ON public.purchase_number_config TO service_role;
ALTER TABLE public.purchase_number_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pnc_select" ON public.purchase_number_config FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "pnc_write" ON public.purchase_number_config FOR ALL TO authenticated
  USING (private.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_admin(auth.uid(), workspace_id));

-- =========================================================================
-- 4. Approval config
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.purchase_approval_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('request','order','load_plan','purchase')),
  approver_roles app_role[] NOT NULL DEFAULT ARRAY[]::app_role[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS purchase_approval_config_ws_dealer_type_key
  ON public.purchase_approval_config (workspace_id, COALESCE(dealer_id, '00000000-0000-0000-0000-000000000000'::uuid), doc_type);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_approval_config TO authenticated;
GRANT ALL ON public.purchase_approval_config TO service_role;
ALTER TABLE public.purchase_approval_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pac_select" ON public.purchase_approval_config FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "pac_write" ON public.purchase_approval_config FOR ALL TO authenticated
  USING (private.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_admin(auth.uid(), workspace_id));

-- =========================================================================
-- 5. Number generator (SECURITY DEFINER)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.next_purchase_number(_ws uuid, _dealer uuid, _doc_type text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cfg_id uuid;
  new_prefix text;
  new_seq integer;
BEGIN
  -- Prefer dealer-scoped config, fallback to workspace default (dealer_id IS NULL)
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
    -- No config at all → seed a workspace default lazily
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
$$;
GRANT EXECUTE ON FUNCTION public.next_purchase_number(uuid, uuid, text) TO authenticated;

-- =========================================================================
-- 6. Purchase Requests
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.purchase_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE RESTRICT,
  number text NOT NULL,
  period text,
  date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected','converted')),
  remark text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_requests TO authenticated;
GRANT ALL ON public.purchase_requests TO service_role;
ALTER TABLE public.purchase_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pr_select" ON public.purchase_requests FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "pr_insert" ON public.purchase_requests FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "pr_update" ON public.purchase_requests FOR UPDATE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "pr_delete" ON public.purchase_requests FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE TABLE IF NOT EXISTS public.purchase_request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.purchase_requests(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL,
  quantity numeric(12,2) NOT NULL DEFAULT 0,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pri_request_idx ON public.purchase_request_items(request_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_request_items TO authenticated;
GRANT ALL ON public.purchase_request_items TO service_role;
ALTER TABLE public.purchase_request_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pri_all" ON public.purchase_request_items FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

-- =========================================================================
-- 7. Purchase Orders
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE RESTRICT,
  purchase_request_id uuid REFERENCES public.purchase_requests(id) ON DELETE SET NULL,
  number text NOT NULL,
  supplier text NOT NULL,
  date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected','sent','closed','cancelled')),
  remark text,
  total numeric(12,2) NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_orders TO authenticated;
GRANT ALL ON public.purchase_orders TO service_role;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "po_all" ON public.purchase_orders FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL,
  quantity numeric(12,2) NOT NULL DEFAULT 0,
  unit_price numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS poi_order_idx ON public.purchase_order_items(order_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_order_items TO authenticated;
GRANT ALL ON public.purchase_order_items TO service_role;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "poi_all" ON public.purchase_order_items FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

-- =========================================================================
-- 8. Load Plans
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.load_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE RESTRICT,
  purchase_order_id uuid REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  number text NOT NULL,
  planned_date date NOT NULL DEFAULT CURRENT_DATE,
  carrier text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected','dispatched','received')),
  remark text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.load_plans TO authenticated;
GRANT ALL ON public.load_plans TO service_role;
ALTER TABLE public.load_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "lp_all" ON public.load_plans FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

CREATE TABLE IF NOT EXISTS public.load_plan_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  load_plan_id uuid NOT NULL REFERENCES public.load_plans(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL,
  quantity numeric(12,2) NOT NULL DEFAULT 0,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lpi_lp_idx ON public.load_plan_items(load_plan_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.load_plan_items TO authenticated;
GRANT ALL ON public.load_plan_items TO service_role;
ALTER TABLE public.load_plan_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "lpi_all" ON public.load_plan_items FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

-- =========================================================================
-- 9. Purchase items (child rows on existing purchases table)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.purchase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id uuid NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL,
  quantity numeric(12,2) NOT NULL DEFAULT 0,
  unit_price numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pi_purchase_idx ON public.purchase_items(purchase_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_items TO authenticated;
GRANT ALL ON public.purchase_items TO service_role;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pi_all" ON public.purchase_items FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

-- =========================================================================
-- 10. Stock ledger
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.stock_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL,
  qty_delta numeric(12,2) NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  source_type text NOT NULL,
  source_id uuid,
  reference text,
  note text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_ledger_ws_idx ON public.stock_ledger(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS stock_ledger_source_idx ON public.stock_ledger(source_type, source_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stock_ledger TO authenticated;
GRANT ALL ON public.stock_ledger TO service_role;
ALTER TABLE public.stock_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "sl_select" ON public.stock_ledger FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
-- Writes only via SECURITY DEFINER trigger; block direct writes for safety.
CREATE POLICY "sl_admin_write" ON public.stock_ledger FOR ALL TO authenticated
  USING (private.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_admin(auth.uid(), workspace_id));

-- =========================================================================
-- 11. Auto-post received purchases to stock ledger + stocks table
-- =========================================================================
CREATE OR REPLACE FUNCTION public.post_purchase_stock_delta(
  _purchase_id uuid,
  _direction text,  -- 'in' or 'out'
  _ref text,
  _actor uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  it record;
  target_loc uuid;
  sign int;
  new_qty numeric;
BEGIN
  sign := CASE WHEN _direction = 'in' THEN 1 ELSE -1 END;

  FOR it IN
    SELECT pi.*, p.workspace_id AS ws, COALESCE(p.location_id, p.dealer_id) AS loc, p.dealer_id
      FROM public.purchase_items pi
      JOIN public.purchases p ON p.id = pi.purchase_id
     WHERE pi.purchase_id = _purchase_id
  LOOP
    target_loc := it.loc;
    -- Update / insert stocks row keyed by (ws, product, location).
    INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
    VALUES (it.ws, it.product_id, target_loc, it.dealer_id, sign * it.quantity, now())
    ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
      SET quantity = public.stocks.quantity + (sign * it.quantity),
          updated_at = now(),
          dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id)
    RETURNING quantity INTO new_qty;

    IF new_qty < 0 THEN
      RAISE EXCEPTION 'Stock would go negative for product % at location %', it.product_id, target_loc;
    END IF;

    INSERT INTO public.stock_ledger (
      workspace_id, dealer_id, location_id, product_id, vehicle_model_id,
      vehicle_variant_id, colour_id, qty_delta, direction, source_type,
      source_id, reference, created_by
    ) VALUES (
      it.ws, it.dealer_id, target_loc, it.product_id, it.vehicle_model_id,
      it.vehicle_variant_id, it.colour_id, sign * it.quantity, _direction, 'purchase',
      _purchase_id, _ref, _actor
    );
  END LOOP;
END;
$$;
GRANT EXECUTE ON FUNCTION public.post_purchase_stock_delta(uuid, text, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.trg_purchase_stock_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  was_received boolean;
  is_received boolean;
BEGIN
  is_received := (NEW.status = 'received' AND NEW.received_at IS NOT NULL);
  IF TG_OP = 'INSERT' THEN
    was_received := false;
  ELSE
    was_received := (OLD.status = 'received' AND OLD.received_at IS NOT NULL);
  END IF;

  IF is_received AND NOT was_received THEN
    PERFORM public.post_purchase_stock_delta(NEW.id, 'in', COALESCE(NEW.number, NEW.reference), auth.uid());
  ELSIF was_received AND NOT is_received THEN
    PERFORM public.post_purchase_stock_delta(NEW.id, 'out', COALESCE(NEW.number, NEW.reference), auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_purchases_stock_post ON public.purchases;
CREATE TRIGGER trg_purchases_stock_post
  AFTER INSERT OR UPDATE OF status, received_at ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.trg_purchase_stock_posting();

CREATE OR REPLACE FUNCTION public.trg_purchase_delete_reverse()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.status = 'received' AND OLD.received_at IS NOT NULL THEN
    PERFORM public.post_purchase_stock_delta(OLD.id, 'out', COALESCE(OLD.number, OLD.reference), auth.uid());
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_purchases_stock_delete ON public.purchases;
CREATE TRIGGER trg_purchases_stock_delete
  BEFORE DELETE ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.trg_purchase_delete_reverse();

-- =========================================================================
-- 12. updated_at triggers on new tables
-- =========================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_pr_updated_at') THEN
    CREATE TRIGGER trg_pr_updated_at BEFORE UPDATE ON public.purchase_requests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_po_updated_at') THEN
    CREATE TRIGGER trg_po_updated_at BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_lp_updated_at') THEN
    CREATE TRIGGER trg_lp_updated_at BEFORE UPDATE ON public.load_plans FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_purchases_updated_at') THEN
    CREATE TRIGGER trg_purchases_updated_at BEFORE UPDATE ON public.purchases FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_pnc_updated_at') THEN
    CREATE TRIGGER trg_pnc_updated_at BEFORE UPDATE ON public.purchase_number_config FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_pac_updated_at') THEN
    CREATE TRIGGER trg_pac_updated_at BEFORE UPDATE ON public.purchase_approval_config FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $$;

-- =========================================================================
-- 13. Permission keys — update seeder function and seed existing workspaces
-- =========================================================================
CREATE OR REPLACE FUNCTION public.seed_role_permissions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  defaults JSONB := '{
    "senior_manager": ["locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.delete","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","sales.view","sales.manage","sales.delete","leads.view","leads.manage","leads.delete","leads.report","settings.company","settings.users","audit.view"],
    "general_manager": ["locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","sales.view","sales.manage","leads.view","leads.manage","leads.report","settings.users"],
    "manager": ["locations.view","departments.view","employees.view","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.loadplan.view","purchases.data.view","sales.view","sales.manage","leads.view","leads.manage","leads.report"],
    "executive": ["products.view","products.manage","stocks.view","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.data.view","sales.view","sales.manage","leads.view","leads.manage"],
    "officer": ["products.view","stocks.view","purchases.request.view","purchases.request.manage","sales.view","sales.manage","leads.view","leads.manage"],
    "staff": ["products.view","stocks.view","purchases.request.view","sales.view","leads.view"]
  }'::jsonb;
  r TEXT;
  p TEXT;
  all_perms TEXT[] := ARRAY[
    'locations.view','locations.manage','departments.view','departments.manage',
    'employees.view','employees.manage','products.view','products.manage',
    'stocks.view','stocks.adjust','purchases.view','purchases.manage','purchases.delete',
    'purchases.request.view','purchases.request.manage','purchases.request.approve',
    'purchases.order.view','purchases.order.manage','purchases.order.approve',
    'purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve',
    'purchases.data.view','purchases.data.manage',
    'sales.view','sales.manage','sales.delete','leads.view','leads.manage','leads.delete','leads.report',
    'settings.company','settings.roles','settings.users','audit.view'
  ];
BEGIN
  FOR r IN SELECT jsonb_object_keys(defaults) LOOP
    FOREACH p IN ARRAY all_perms LOOP
      INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
      VALUES (NEW.id, r::app_role, p, (defaults -> r) ? p)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  INSERT INTO public.workspace_modules (workspace_id, module_key, enabled)
  SELECT NEW.id, m, true FROM unnest(ARRAY['locations','departments','employees','products','stocks','purchases','sales','leads']) m
  ON CONFLICT DO NOTHING;

  -- Seed default number-config rows (workspace-level; dealer overrides created on demand)
  INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
  VALUES
    (NEW.id, NULL, 'request', 'PR-', 1),
    (NEW.id, NULL, 'order', 'PO-', 1),
    (NEW.id, NULL, 'load_plan', 'LP-', 1),
    (NEW.id, NULL, 'purchase', 'PUR-', 1)
  ON CONFLICT DO NOTHING;

  -- Seed default approval-config rows
  INSERT INTO public.purchase_approval_config (workspace_id, dealer_id, doc_type, approver_roles)
  VALUES
    (NEW.id, NULL, 'request', ARRAY['senior_manager','general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'order', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'load_plan', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'purchase', ARRAY['general_manager','admin']::app_role[])
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

-- Backfill: apply new keys/configs to every existing workspace
DO $$
DECLARE
  ws record;
  role_key text;
  perm text;
  defaults JSONB := '{
    "senior_manager": ["purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage"],
    "general_manager": ["purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage"],
    "manager": ["purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.loadplan.view","purchases.data.view"],
    "executive": ["purchases.request.view","purchases.request.manage","purchases.order.view","purchases.data.view"],
    "officer": ["purchases.request.view","purchases.request.manage"],
    "staff": ["purchases.request.view"]
  }'::jsonb;
  new_perms TEXT[] := ARRAY[
    'purchases.request.view','purchases.request.manage','purchases.request.approve',
    'purchases.order.view','purchases.order.manage','purchases.order.approve',
    'purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve',
    'purchases.data.view','purchases.data.manage'
  ];
BEGIN
  FOR ws IN SELECT id FROM public.workspaces LOOP
    FOR role_key IN SELECT jsonb_object_keys(defaults) LOOP
      FOREACH perm IN ARRAY new_perms LOOP
        INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
        VALUES (ws.id, role_key::app_role, perm, (defaults -> role_key) ? perm)
        ON CONFLICT DO NOTHING;
      END LOOP;
    END LOOP;

    INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
    VALUES
      (ws.id, NULL, 'request', 'PR-', 1),
      (ws.id, NULL, 'order', 'PO-', 1),
      (ws.id, NULL, 'load_plan', 'LP-', 1),
      (ws.id, NULL, 'purchase', 'PUR-', 1)
    ON CONFLICT DO NOTHING;

    INSERT INTO public.purchase_approval_config (workspace_id, dealer_id, doc_type, approver_roles)
    VALUES
      (ws.id, NULL, 'request', ARRAY['senior_manager','general_manager','admin']::app_role[]),
      (ws.id, NULL, 'order', ARRAY['general_manager','admin']::app_role[]),
      (ws.id, NULL, 'load_plan', ARRAY['general_manager','admin']::app_role[]),
      (ws.id, NULL, 'purchase', ARRAY['general_manager','admin']::app_role[])
    ON CONFLICT DO NOTHING;
  END LOOP;
END $$;
