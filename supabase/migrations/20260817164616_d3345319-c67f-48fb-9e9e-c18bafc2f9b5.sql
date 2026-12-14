DROP POLICY IF EXISTS "leads_delete" ON public.leads;
CREATE POLICY "leads_delete_admin" ON public.leads FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));

DROP POLICY IF EXISTS "ws members delete bookings" ON public.sales_bookings;
CREATE POLICY "admins delete bookings" ON public.sales_bookings FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));

DROP POLICY IF EXISTS "ws members delete invoices" ON public.sales_invoices;
CREATE POLICY "admins delete invoices" ON public.sales_invoices FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));

DROP POLICY IF EXISTS "ws members delete allocations" ON public.sales_allocations;
CREATE POLICY "admins delete allocations" ON public.sales_allocations FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));