DELETE FROM public.role_permissions WHERE permission_key IN ('sales.leads.view','sales.leads.manage','sales.leads.delete','sales.leads.convert');

INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT w.id, r.role::app_role, k.key, true
FROM public.workspaces w
CROSS JOIN (VALUES ('senior_manager'),('general_manager'),('manager'),('executive'),('officer'),('staff')) r(role)
CROSS JOIN (VALUES ('dashboard.self'),('uploads.view'),('sales.archive.view'),('stocks.current.manage')) k(key)
WHERE (k.key='dashboard.self' AND r.role IN ('executive','officer','staff'))
   OR (k.key='uploads.view' AND r.role IN ('senior_manager','general_manager','manager'))
   OR (k.key='sales.archive.view' AND r.role IN ('senior_manager','general_manager','manager'))
   OR (k.key='stocks.current.manage' AND r.role IN ('senior_manager','general_manager','manager'))
ON CONFLICT (workspace_id, role, permission_key) DO NOTHING;

-- Existing roles with delete switches previously ignored: keep current behaviour (admin-only) for bookings/invoices by leaving grants as stored.

CREATE OR REPLACE FUNCTION public.seed_new_permission_defaults()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
  SELECT NEW.id, r.role::app_role, k.key, true
  FROM (VALUES ('senior_manager'),('general_manager'),('manager'),('executive'),('officer'),('staff')) r(role)
  CROSS JOIN (VALUES ('dashboard.self'),('uploads.view'),('sales.archive.view'),('stocks.current.manage')) k(key)
  WHERE (k.key='dashboard.self' AND r.role IN ('executive','officer','staff'))
     OR (k.key<>'dashboard.self' AND r.role IN ('senior_manager','general_manager','manager'))
  ON CONFLICT (workspace_id, role, permission_key) DO NOTHING;
  DELETE FROM public.role_permissions WHERE workspace_id = NEW.id AND permission_key LIKE 'sales.leads.%';
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.seed_new_permission_defaults() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zz_seed_new_permission_defaults ON public.workspaces;
CREATE TRIGGER zz_seed_new_permission_defaults AFTER INSERT ON public.workspaces
FOR EACH ROW EXECUTE FUNCTION public.seed_new_permission_defaults();