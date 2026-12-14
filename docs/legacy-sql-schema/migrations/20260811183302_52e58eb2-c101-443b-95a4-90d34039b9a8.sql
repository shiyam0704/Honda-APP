INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT w.id, r.role, 'sales.retail.view', true
FROM public.workspaces w
CROSS JOIN (VALUES ('admin'::app_role), ('senior_manager'::app_role), ('general_manager'::app_role), ('manager'::app_role), ('executive'::app_role)) AS r(role)
ON CONFLICT (workspace_id, role, permission_key) DO UPDATE SET allowed = true;