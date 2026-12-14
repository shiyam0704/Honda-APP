-- 1. Seed the new capture-lead keys for every existing workspace/role
WITH new_keys(k) AS (
  VALUES ('sales.leads.view'), ('sales.leads.manage'), ('sales.leads.delete'), ('sales.leads.convert')
), grants(role_name, k) AS (
  VALUES
    ('admin','sales.leads.view'),('admin','sales.leads.manage'),('admin','sales.leads.delete'),('admin','sales.leads.convert'),
    ('senior_manager','sales.leads.view'),('senior_manager','sales.leads.manage'),('senior_manager','sales.leads.delete'),('senior_manager','sales.leads.convert'),
    ('general_manager','sales.leads.view'),('general_manager','sales.leads.manage'),('general_manager','sales.leads.convert'),
    ('manager','sales.leads.view'),('manager','sales.leads.manage'),('manager','sales.leads.convert'),
    ('executive','sales.leads.view'),('executive','sales.leads.manage'),('executive','sales.leads.convert'),
    ('officer','sales.leads.view'),('officer','sales.leads.manage'),
    ('staff','sales.leads.view')
)
INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT w.id, r.role, n.k,
       EXISTS (SELECT 1 FROM grants g WHERE g.role_name = r.role::text AND g.k = n.k)
FROM public.workspaces w
CROSS JOIN (SELECT unnest(enum_range(NULL::app_role)) AS role) r
CROSS JOIN new_keys n
WHERE r.role <> 'platform_admin'
ON CONFLICT DO NOTHING;

-- 2. Insurance defaults for roles that should have it
UPDATE public.role_permissions SET allowed = true
WHERE permission_key IN ('sales.insurance.view','sales.insurance.manage')
  AND role IN ('admin','senior_manager','general_manager','manager','executive');
UPDATE public.role_permissions SET allowed = true
WHERE permission_key = 'sales.insurance.view' AND role IN ('officer','staff');

-- 3. Retire the shared convert key
DELETE FROM public.role_permissions WHERE permission_key = 'leads.convert';

-- 4. New companies get the full, current catalog
CREATE OR REPLACE FUNCTION public.seed_role_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  defaults JSONB := '{
    "senior_manager": ["dashboard.view","assistant.use","sales.view","sales.dashboard.view","sales.search.view","sales.leads.view","sales.leads.manage","sales.leads.delete","sales.leads.convert","sales.bookings.view","sales.bookings.manage","sales.bookings.delete","sales.allocations.view","sales.allocations.manage","sales.allocations.delete","sales.invoices.view","sales.invoices.manage","sales.invoices.delete","sales.insurance.view","sales.insurance.manage","sales.insurance.delete","sales.registrations.view","sales.registrations.manage","sales.registrations.delete","sales.customers.view","sales.customers.manage","sales.customers.delete","sales.retail.view","leads.view","leads.manage","leads.delete","leads.report","leads.import","stocks.view","stocks.dashboard.view","stocks.current.view","stocks.aged.view","stocks.units.manage","stocks.transfers.view","stocks.transfers.manage","purchases.view","purchases.manage","purchases.delete","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","purchases.transit.upload","service.view","service.manage","marketing.view","marketing.manage","products.view","products.manage","employees.view","employees.manage","employees.logins","departments.view","departments.manage","locations.view","locations.manage","settings.company","settings.appearance","settings.roles","settings.users","settings.purchases","settings.modules"],
    "general_manager": ["dashboard.view","assistant.use","sales.view","sales.dashboard.view","sales.search.view","sales.leads.view","sales.leads.manage","sales.leads.convert","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.insurance.view","sales.insurance.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","sales.retail.view","leads.view","leads.manage","leads.report","leads.import","stocks.view","stocks.dashboard.view","stocks.current.view","stocks.aged.view","stocks.units.manage","stocks.transfers.view","stocks.transfers.manage","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","purchases.transit.upload","service.view","service.manage","marketing.view","marketing.manage","products.view","products.manage","employees.view","employees.manage","employees.logins","departments.view","departments.manage","locations.view","locations.manage","settings.users","settings.purchases"],
    "manager": ["dashboard.view","assistant.use","sales.view","sales.dashboard.view","sales.search.view","sales.leads.view","sales.leads.manage","sales.leads.convert","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.insurance.view","sales.insurance.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","sales.retail.view","leads.view","leads.manage","leads.report","leads.import","stocks.view","stocks.dashboard.view","stocks.current.view","stocks.aged.view","stocks.units.manage","stocks.transfers.view","stocks.transfers.manage","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.loadplan.view","purchases.loadplan.manage","purchases.data.view","purchases.data.manage","purchases.transit.upload","service.view","marketing.view","products.view","products.manage","employees.view","departments.view","locations.view"],
    "executive": ["sales.view","sales.dashboard.view","sales.search.view","sales.leads.view","sales.leads.manage","sales.leads.convert","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.insurance.view","sales.insurance.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","sales.retail.view","leads.view"],
    "officer": ["products.view","stocks.view","stocks.current.view","purchases.view","purchases.request.view","purchases.request.manage","sales.view","sales.search.view","sales.leads.view","sales.leads.manage","sales.bookings.view","sales.bookings.manage","sales.insurance.view","sales.customers.view","sales.customers.manage"],
    "staff": ["products.view","stocks.view","stocks.current.view","purchases.view","purchases.request.view","sales.view","sales.search.view","sales.leads.view","sales.bookings.view","sales.invoices.view","sales.insurance.view","sales.registrations.view","sales.customers.view"]
  }'::jsonb;
  r TEXT;
  p TEXT;
  all_perms TEXT[] := ARRAY[
    'dashboard.view','assistant.use',
    'sales.view','sales.dashboard.view','sales.search.view',
    'sales.leads.view','sales.leads.manage','sales.leads.delete','sales.leads.convert',
    'sales.bookings.view','sales.bookings.manage','sales.bookings.delete',
    'sales.allocations.view','sales.allocations.manage','sales.allocations.delete',
    'sales.invoices.view','sales.invoices.manage','sales.invoices.delete',
    'sales.insurance.view','sales.insurance.manage','sales.insurance.delete',
    'sales.registrations.view','sales.registrations.manage','sales.registrations.delete',
    'sales.customers.view','sales.customers.manage','sales.customers.delete',
    'sales.retail.view',
    'leads.view','leads.manage','leads.delete','leads.report','leads.import',
    'stocks.view','stocks.dashboard.view','stocks.current.view','stocks.aged.view',
    'stocks.units.manage','stocks.transfers.view','stocks.transfers.manage',
    'purchases.view','purchases.manage','purchases.delete',
    'purchases.request.view','purchases.request.manage','purchases.request.approve',
    'purchases.order.view','purchases.order.manage','purchases.order.approve',
    'purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve',
    'purchases.data.view','purchases.data.manage','purchases.transit.upload',
    'service.view','service.manage','marketing.view','marketing.manage',
    'products.view','products.manage',
    'employees.view','employees.manage','employees.logins',
    'departments.view','departments.manage',
    'locations.view','locations.manage',
    'settings.company','settings.appearance','settings.roles','settings.users',
    'settings.purchases','settings.modules'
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