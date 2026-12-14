
REVOKE EXECUTE ON FUNCTION public.has_role(UUID, app_role) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.is_platform_admin(UUID) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.is_workspace_member(UUID, UUID) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.workspace_role(UUID, UUID) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.is_workspace_admin(UUID, UUID) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.has_permission(UUID, UUID, TEXT) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.seed_role_permissions() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.grant_super_admin_on_confirm() FROM anon, public;
