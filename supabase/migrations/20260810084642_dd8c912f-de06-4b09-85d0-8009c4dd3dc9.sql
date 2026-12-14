CREATE OR REPLACE FUNCTION public.seed_role_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  defaults JSONB := '{
    "senior_manager": ["dashboard.view","assistant.use","locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","stocks.search.view","stocks.transfers.view","stocks.transfers.manage","stocks.ledger.view","stocks.units.manage","purchases.view","purchases.manage","purchases.delete","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","service.view","service.manage","marketing.view","marketing.manage","sales.view","sales.manage","sales.delete","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.bookings.delete","sales.allocations.view","sales.allocations.manage","sales.allocations.delete","sales.invoices.view","sales.invoices.manage","sales.invoices.delete","sales.registrations.view","sales.registrations.manage","sales.registrations.delete","sales.customers.view","sales.customers.manage","sales.customers.delete","leads.view","leads.manage","leads.delete","leads.report","leads.convert","settings.company","settings.users","settings.modules","audit.view"],
    "general_manager": ["dashboard.view","assistant.use","locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","stocks.search.view","stocks.transfers.view","stocks.transfers.manage","stocks.ledger.view","stocks.units.manage","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","service.view","marketing.view","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","leads.view","leads.manage","leads.report","leads.convert","settings.users"],
    "manager": ["dashboard.view","assistant.use","locations.view","departments.view","employees.view","products.view","products.manage","stocks.view","stocks.adjust","stocks.search.view","stocks.transfers.view","stocks.transfers.manage","stocks.ledger.view","stocks.units.manage","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.loadplan.view","purchases.data.view","service.view","marketing.view","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","leads.view","leads.manage","leads.report","leads.convert"],
    "executive": ["sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","leads.view","leads.manage","leads.report","leads.convert"],
    "officer": ["products.view","stocks.view","stocks.search.view","purchases.request.view","purchases.request.manage","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.customers.view","sales.customers.manage","leads.view","leads.manage"],
    "staff": ["products.view","stocks.view","purchases.request.view","sales.view","sales.search.view","sales.bookings.view","sales.invoices.view","sales.registrations.view","sales.customers.view","leads.view"]
  }'::jsonb;
  r TEXT;
  p TEXT;
  all_perms TEXT[] := ARRAY[
    'dashboard.view','assistant.use',
    'locations.view','locations.manage','departments.view','departments.manage',
    'employees.view','employees.manage','products.view','products.manage',
    'stocks.view','stocks.adjust','stocks.search.view','stocks.transfers.view','stocks.transfers.manage','stocks.ledger.view','stocks.units.manage',
    'purchases.view','purchases.manage','purchases.delete',
    'purchases.request.view','purchases.request.manage','purchases.request.approve',
    'purchases.order.view','purchases.order.manage','purchases.order.approve',
    'purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve',
    'purchases.data.view','purchases.data.manage',
    'service.view','service.manage','marketing.view','marketing.manage',
    'sales.view','sales.manage','sales.delete',
    'sales.search.view',
    'sales.bookings.view','sales.bookings.manage','sales.bookings.delete',
    'sales.allocations.view','sales.allocations.manage','sales.allocations.delete',
    'sales.invoices.view','sales.invoices.manage','sales.invoices.delete',
    'sales.registrations.view','sales.registrations.manage','sales.registrations.delete',
    'sales.customers.view','sales.customers.manage','sales.customers.delete',
    'leads.view','leads.manage','leads.delete','leads.report','leads.convert',
    'settings.company','settings.roles','settings.users','settings.modules','audit.view'
  ];
BEGIN
  FOR r IN SELECT jsonb_object_keys(defaults) LOOP
    FOREACH p IN ARRAY all_perms LOOP
      INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
      VALUES (NEW.id, r::app_role, p, (defaults -> r) ? p)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  FOREACH p IN ARRAY all_perms LOOP
    INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
    VALUES (NEW.id, 'admin'::app_role, p, true)
    ON CONFLICT DO NOTHING;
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