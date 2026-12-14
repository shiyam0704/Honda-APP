
-- Bookings
CREATE TABLE public.sales_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  number text,
  booking_date date NOT NULL DEFAULT current_date,
  customer_name text NOT NULL,
  customer_phone text,
  customer_email text,
  dealer_id uuid,
  location_id uuid,
  vehicle_variant_id uuid,
  colour_id uuid,
  vehicle_unit_id uuid,
  price numeric NOT NULL DEFAULT 0,
  advance numeric NOT NULL DEFAULT 0,
  balance numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft',
  notes text,
  booked_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_bookings TO authenticated;
GRANT ALL ON public.sales_bookings TO service_role;
ALTER TABLE public.sales_bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select bookings" ON public.sales_bookings FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert bookings" ON public.sales_bookings FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update bookings" ON public.sales_bookings FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete bookings" ON public.sales_bookings FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE TRIGGER update_sales_bookings_updated_at BEFORE UPDATE ON public.sales_bookings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE INDEX sales_bookings_ws_idx ON public.sales_bookings(workspace_id);

-- Invoices
CREATE TABLE public.sales_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  number text,
  invoice_date date NOT NULL DEFAULT current_date,
  booking_id uuid REFERENCES public.sales_bookings(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_phone text,
  customer_email text,
  dealer_id uuid,
  location_id uuid,
  vehicle_unit_id uuid,
  ex_showroom numeric NOT NULL DEFAULT 0,
  discount numeric NOT NULL DEFAULT 0,
  insurance numeric NOT NULL DEFAULT 0,
  accessories numeric NOT NULL DEFAULT 0,
  other_charges numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_invoices TO authenticated;
GRANT ALL ON public.sales_invoices TO service_role;
ALTER TABLE public.sales_invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select invoices" ON public.sales_invoices FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert invoices" ON public.sales_invoices FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update invoices" ON public.sales_invoices FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete invoices" ON public.sales_invoices FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE TRIGGER update_sales_invoices_updated_at BEFORE UPDATE ON public.sales_invoices FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE INDEX sales_invoices_ws_idx ON public.sales_invoices(workspace_id);

-- Registrations
CREATE TABLE public.sales_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  number text,
  registration_date date NOT NULL DEFAULT current_date,
  invoice_id uuid REFERENCES public.sales_invoices(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  dealer_id uuid,
  location_id uuid,
  vehicle_unit_id uuid,
  chassis_no text,
  engine_no text,
  temp_reg_no text,
  permanent_reg_no text,
  rto_office text,
  status text NOT NULL DEFAULT 'pending',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_registrations TO authenticated;
GRANT ALL ON public.sales_registrations TO service_role;
ALTER TABLE public.sales_registrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select regs" ON public.sales_registrations FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert regs" ON public.sales_registrations FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update regs" ON public.sales_registrations FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete regs" ON public.sales_registrations FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE TRIGGER update_sales_registrations_updated_at BEFORE UPDATE ON public.sales_registrations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE INDEX sales_registrations_ws_idx ON public.sales_registrations(workspace_id);

-- Backfill new permission defaults for existing workspaces
DO $$
DECLARE
  ws record;
  new_perms text[] := ARRAY[
    'sales.search.view',
    'sales.bookings.view','sales.bookings.manage','sales.bookings.delete',
    'sales.invoices.view','sales.invoices.manage','sales.invoices.delete',
    'sales.registrations.view','sales.registrations.manage','sales.registrations.delete'
  ];
  view_perms text[] := ARRAY[
    'sales.search.view','sales.bookings.view','sales.invoices.view','sales.registrations.view'
  ];
  manage_perms text[] := ARRAY[
    'sales.bookings.manage','sales.invoices.manage','sales.registrations.manage'
  ];
  delete_perms text[] := ARRAY[
    'sales.bookings.delete','sales.invoices.delete','sales.registrations.delete'
  ];
  p text;
  r app_role;
  allow boolean;
BEGIN
  FOR ws IN SELECT id FROM public.workspaces LOOP
    FOREACH p IN ARRAY new_perms LOOP
      FOR r IN SELECT unnest(ARRAY['admin','senior_manager','general_manager','manager','executive','officer','staff']::app_role[]) LOOP
        allow := CASE
          WHEN r IN ('admin','senior_manager') THEN true
          WHEN r = 'general_manager' THEN (p = ANY(view_perms) OR p = ANY(manage_perms))
          WHEN r = 'manager' THEN (p = ANY(view_perms) OR p = ANY(manage_perms))
          WHEN r = 'executive' THEN (p = ANY(view_perms) OR p = ANY(manage_perms))
          WHEN r = 'officer' THEN (p = ANY(view_perms) OR p = ANY(manage_perms))
          WHEN r = 'staff' THEN (p = ANY(view_perms))
          ELSE false
        END;
        INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
        VALUES (ws.id, r, p, allow)
        ON CONFLICT DO NOTHING;
      END LOOP;
    END LOOP;
  END LOOP;
END $$;

-- Update seed function so future workspaces get the new permissions
CREATE OR REPLACE FUNCTION public.seed_role_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  defaults JSONB := '{
    "senior_manager": ["locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.delete","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","sales.view","sales.manage","sales.delete","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.bookings.delete","sales.invoices.view","sales.invoices.manage","sales.invoices.delete","sales.registrations.view","sales.registrations.manage","sales.registrations.delete","leads.view","leads.manage","leads.delete","leads.report","settings.company","settings.users","audit.view"],
    "general_manager": ["locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","leads.view","leads.manage","leads.report","settings.users"],
    "manager": ["locations.view","departments.view","employees.view","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.loadplan.view","purchases.data.view","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","leads.view","leads.manage","leads.report"],
    "executive": ["products.view","products.manage","stocks.view","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.data.view","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.invoices.view","sales.invoices.manage","leads.view","leads.manage"],
    "officer": ["products.view","stocks.view","purchases.request.view","purchases.request.manage","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","leads.view","leads.manage"],
    "staff": ["products.view","stocks.view","purchases.request.view","sales.view","sales.search.view","sales.bookings.view","sales.invoices.view","sales.registrations.view","leads.view"]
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
    'sales.view','sales.manage','sales.delete',
    'sales.search.view',
    'sales.bookings.view','sales.bookings.manage','sales.bookings.delete',
    'sales.invoices.view','sales.invoices.manage','sales.invoices.delete',
    'sales.registrations.view','sales.registrations.manage','sales.registrations.delete',
    'leads.view','leads.manage','leads.delete','leads.report',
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

  INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
  VALUES
    (NEW.id, NULL, 'request', 'PR-', 1),
    (NEW.id, NULL, 'order', 'PO-', 1),
    (NEW.id, NULL, 'load_plan', 'LP-', 1),
    (NEW.id, NULL, 'purchase', 'PUR-', 1)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.purchase_approval_config (workspace_id, dealer_id, doc_type, approver_roles)
  VALUES
    (NEW.id, NULL, 'request', ARRAY['senior_manager','general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'order', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'load_plan', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'purchase', ARRAY['general_manager','admin']::app_role[])
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$function$;
