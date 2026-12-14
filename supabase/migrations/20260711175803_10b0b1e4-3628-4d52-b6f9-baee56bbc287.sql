-- Revoke public/anon/authenticated EXECUTE on SECURITY DEFINER functions
-- that are not meant to be called as RPCs. Triggers still fire because they
-- execute as the table owner regardless of EXECUTE grants.

REVOKE EXECUTE ON FUNCTION public.grant_super_admin_on_confirm() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_purchase_stock_posting() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_purchase_delete_reverse() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.post_purchase_stock_delta(uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_unique_request_per_period() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seed_role_permissions() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_workspace_branding(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_workspace_by_slug(text) FROM PUBLIC, anon, authenticated;
