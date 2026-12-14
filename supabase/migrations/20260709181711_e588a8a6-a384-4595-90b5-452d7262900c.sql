
-- 1) Restrict colour_groups writes to workspace admins (align with other setting tables)
DROP POLICY IF EXISTS "Workspace admins manage colour_groups" ON public.colour_groups;
CREATE POLICY "Workspace admins manage colour_groups"
  ON public.colour_groups FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workspace_members wm
    WHERE wm.workspace_id = colour_groups.workspace_id
      AND wm.user_id = auth.uid()
      AND wm.role = 'admin'
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.workspace_members wm
    WHERE wm.workspace_id = colour_groups.workspace_id
      AND wm.user_id = auth.uid()
      AND wm.role = 'admin'
  ));

-- 2) Revoke EXECUTE on SECURITY DEFINER functions from anon/authenticated/PUBLIC.
-- Trigger functions are invoked by the database itself and don't need caller EXECUTE.
-- Callable branding/slug lookups are now routed through server functions using the service role.
REVOKE EXECUTE ON FUNCTION public.get_workspace_branding(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_workspace_by_slug(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.grant_super_admin_on_confirm() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seed_role_permissions() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.validate_location_hierarchy() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_dealer_from_branch() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
