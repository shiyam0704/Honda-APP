
CREATE OR REPLACE FUNCTION private.my_platform() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT private.is_platform_admin(auth.uid()) $$;
CREATE OR REPLACE FUNCTION private.my_all_ws() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(wm.workspace_id),'{}') FROM public.workspace_members wm
  WHERE wm.user_id=auth.uid() AND private.scope_level(wm.workspace_id)='all' $$;
CREATE OR REPLACE FUNCTION private.my_mgr_ws() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(wm.workspace_id),'{}') FROM public.workspace_members wm
  WHERE wm.user_id=auth.uid() AND private.scope_level(wm.workspace_id)='dealer' $$;
CREATE OR REPLACE FUNCTION private.my_mgr_dealers() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(private.my_dealer(w)),'{}') FROM unnest(private.my_mgr_ws()) w $$;
CREATE OR REPLACE FUNCTION private.my_own_ws() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(wm.workspace_id),'{}') FROM public.workspace_members wm
  WHERE wm.user_id=auth.uid() AND private.scope_level(wm.workspace_id)='own' $$;
CREATE OR REPLACE FUNCTION private.my_emp_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(e.id),'{}') FROM public.employees e JOIN auth.users u ON lower(u.email)=lower(e.email)
  WHERE u.id=auth.uid() AND e.workspace_id = ANY(private.my_own_ws()) $$;
CREATE OR REPLACE FUNCTION private.my_booking_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(b.id),'{}') FROM public.sales_bookings b
  WHERE b.workspace_id = ANY(private.my_own_ws()) AND (
    b.booked_by_employee_id = ANY(private.my_emp_ids())
    OR (b.booked_by_employee_id IS NULL AND private.dealer_ok(b.workspace_id, b.dealer_id))) $$;
CREATE OR REPLACE FUNCTION private.my_allocation_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH bk AS (SELECT private.my_booking_ids() ids), em AS (SELECT private.my_emp_ids() ids)
  SELECT coalesce(array_agg(a.id),'{}') FROM public.sales_allocations a, bk, em
  WHERE a.workspace_id = ANY(private.my_own_ws()) AND (
    a.booked_by_employee_id = ANY(em.ids) OR a.booking_id = ANY(bk.ids)
    OR (a.booked_by_employee_id IS NULL AND a.booking_id IS NULL AND a.created_by = auth.uid())) $$;
CREATE OR REPLACE FUNCTION private.my_invoice_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH bk AS (SELECT private.my_booking_ids() ids), al AS (SELECT private.my_allocation_ids() ids), em AS (SELECT private.my_emp_ids() ids)
  SELECT coalesce(array_agg(i.id),'{}') FROM public.sales_invoices i, bk, al, em
  WHERE i.workspace_id = ANY(private.my_own_ws()) AND (
    i.booked_by_employee_id = ANY(em.ids) OR i.booking_id = ANY(bk.ids) OR i.allocation_id = ANY(al.ids)) $$;
CREATE OR REPLACE FUNCTION private.base_ok(_ws uuid, _dealer uuid, _all uuid[], _mws uuid[], _md uuid[], _plat boolean) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT _plat OR _ws = ANY(_all) OR (_ws = ANY(_mws) AND (_dealer IS NULL OR _dealer = ANY(_md))) $$;
CREATE OR REPLACE FUNCTION private.in_arr(_v uuid, _arr uuid[]) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$ SELECT _v IS NOT NULL AND _v = ANY(_arr) $$;

DROP POLICY "scoped select bookings" ON public.sales_bookings;
DROP POLICY "scoped update bookings" ON public.sales_bookings;
CREATE POLICY "scoped select bookings" ON public.sales_bookings FOR SELECT TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(id, (select private.my_booking_ids())));
CREATE POLICY "scoped update bookings" ON public.sales_bookings FOR UPDATE TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(id, (select private.my_booking_ids())))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY "scoped select allocations" ON public.sales_allocations;
DROP POLICY "scoped update allocations" ON public.sales_allocations;
CREATE POLICY "scoped select allocations" ON public.sales_allocations FOR SELECT TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(id, (select private.my_allocation_ids())));
CREATE POLICY "scoped update allocations" ON public.sales_allocations FOR UPDATE TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(id, (select private.my_allocation_ids())))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY "scoped select invoices" ON public.sales_invoices;
DROP POLICY "scoped update invoices" ON public.sales_invoices;
CREATE POLICY "scoped select invoices" ON public.sales_invoices FOR SELECT TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(id, (select private.my_invoice_ids())));
CREATE POLICY "scoped update invoices" ON public.sales_invoices FOR UPDATE TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(id, (select private.my_invoice_ids())))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY "scoped select insurances" ON public.sales_insurances;
DROP POLICY "scoped update insurances" ON public.sales_insurances;
CREATE POLICY "scoped select insurances" ON public.sales_insurances FOR SELECT TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(booked_by_employee_id, (select private.my_emp_ids())) OR private.in_arr(invoice_id, (select private.my_invoice_ids())));
CREATE POLICY "scoped update insurances" ON public.sales_insurances FOR UPDATE TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(booked_by_employee_id, (select private.my_emp_ids())) OR private.in_arr(invoice_id, (select private.my_invoice_ids())))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY "scoped select regs" ON public.sales_registrations;
DROP POLICY "scoped update regs" ON public.sales_registrations;
CREATE POLICY "scoped select regs" ON public.sales_registrations FOR SELECT TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(booked_by_employee_id, (select private.my_emp_ids())) OR private.in_arr(invoice_id, (select private.my_invoice_ids())));
CREATE POLICY "scoped update regs" ON public.sales_registrations FOR UPDATE TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(booked_by_employee_id, (select private.my_emp_ids())) OR private.in_arr(invoice_id, (select private.my_invoice_ids())))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY lead_enquiries_select ON public.lead_enquiries;
CREATE POLICY lead_enquiries_select ON public.lead_enquiries FOR SELECT TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(dse_employee_id, (select private.my_emp_ids())));
