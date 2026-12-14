UPDATE public.role_permissions
   SET allowed = true
 WHERE role = 'manager'::public.app_role
   AND permission_key IN ('employees.manage', 'employees.logins');

INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT w.id, 'manager'::public.app_role, p.k, true
FROM public.workspaces w
CROSS JOIN (VALUES ('employees.manage'), ('employees.logins')) AS p(k)
ON CONFLICT DO NOTHING;