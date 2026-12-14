
CREATE OR REPLACE FUNCTION private.scope_level(_ws uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN private.is_platform_admin(auth.uid()) THEN 'all'
    ELSE (SELECT CASE
      WHEN wm.role IN ('admin','senior_manager','platform_admin') THEN 'all'
      WHEN wm.role IN ('general_manager','manager') THEN
        CASE WHEN (SELECT e.dealer_id FROM public.employees e JOIN auth.users u ON lower(u.email)=lower(e.email)
                   WHERE u.id=auth.uid() AND e.workspace_id=_ws LIMIT 1) IS NULL THEN 'all' ELSE 'dealer' END
      ELSE 'own' END
      FROM public.workspace_members wm WHERE wm.user_id=auth.uid() AND wm.workspace_id=_ws LIMIT 1)
  END
$$;

CREATE OR REPLACE FUNCTION private.my_employee(_ws uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT e.id FROM public.employees e JOIN auth.users u ON lower(u.email)=lower(e.email)
  WHERE u.id=auth.uid() AND e.workspace_id=_ws LIMIT 1
$$;

CREATE OR REPLACE FUNCTION private.my_dealer(_ws uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT e.dealer_id FROM public.employees e JOIN auth.users u ON lower(u.email)=lower(e.email)
  WHERE u.id=auth.uid() AND e.workspace_id=_ws LIMIT 1
$$;

CREATE OR REPLACE FUNCTION private.dealer_ok(_ws uuid, _dealer uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _dealer IS NULL OR _dealer = private.my_dealer(_ws) OR private.my_dealer(_ws) IS NULL
$$;

CREATE OR REPLACE FUNCTION private.booking_owned(_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _id IS NOT NULL AND EXISTS (SELECT 1 FROM public.sales_bookings b WHERE b.id=_id
    AND ((b.booked_by_employee_id IS NOT NULL AND b.booked_by_employee_id = private.my_employee(b.workspace_id))
      OR (b.booked_by_employee_id IS NULL AND private.dealer_ok(b.workspace_id, b.dealer_id))))
$$;

CREATE OR REPLACE FUNCTION private.allocation_owned(_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _id IS NOT NULL AND EXISTS (SELECT 1 FROM public.sales_allocations a WHERE a.id=_id
    AND ((a.booked_by_employee_id IS NOT NULL AND a.booked_by_employee_id = private.my_employee(a.workspace_id))
      OR private.booking_owned(a.booking_id)
      OR (a.booked_by_employee_id IS NULL AND a.booking_id IS NULL AND a.created_by = auth.uid())))
$$;

CREATE OR REPLACE FUNCTION private.invoice_owned(_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _id IS NOT NULL AND EXISTS (SELECT 1 FROM public.sales_invoices i WHERE i.id=_id
    AND ((i.booked_by_employee_id IS NOT NULL AND i.booked_by_employee_id = private.my_employee(i.workspace_id))
      OR private.booking_owned(i.booking_id)
      OR private.allocation_owned(i.allocation_id)))
$$;

CREATE OR REPLACE FUNCTION private.sale_visible(_ws uuid, _dealer uuid, _owner uuid, _linked boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE private.scope_level(_ws)
    WHEN 'all' THEN true
    WHEN 'dealer' THEN private.dealer_ok(_ws, _dealer)
    WHEN 'own' THEN (_owner IS NOT NULL AND _owner = private.my_employee(_ws)) OR coalesce(_linked,false)
    ELSE false END
$$;

-- bookings
DROP POLICY IF EXISTS "ws members select bookings" ON public.sales_bookings;
DROP POLICY IF EXISTS "ws members update bookings" ON public.sales_bookings;
DROP POLICY IF EXISTS "admins delete bookings" ON public.sales_bookings;
CREATE POLICY "scoped select bookings" ON public.sales_bookings FOR SELECT TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id,
    booked_by_employee_id IS NULL AND private.dealer_ok(workspace_id, dealer_id)));
CREATE POLICY "scoped update bookings" ON public.sales_bookings FOR UPDATE TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id,
    booked_by_employee_id IS NULL AND private.dealer_ok(workspace_id, dealer_id)))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "perm delete bookings" ON public.sales_bookings FOR DELETE TO authenticated
  USING (private.has_permission(auth.uid(), workspace_id, 'sales.bookings.delete'));

-- allocations
DROP POLICY IF EXISTS "ws members select allocations" ON public.sales_allocations;
DROP POLICY IF EXISTS "ws members update allocations" ON public.sales_allocations;
DROP POLICY IF EXISTS "admins delete allocations" ON public.sales_allocations;
CREATE POLICY "scoped select allocations" ON public.sales_allocations FOR SELECT TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id,
    private.booking_owned(booking_id) OR (booked_by_employee_id IS NULL AND created_by = auth.uid())));
CREATE POLICY "scoped update allocations" ON public.sales_allocations FOR UPDATE TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id,
    private.booking_owned(booking_id) OR (booked_by_employee_id IS NULL AND created_by = auth.uid())))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "perm delete allocations" ON public.sales_allocations FOR DELETE TO authenticated
  USING (private.has_permission(auth.uid(), workspace_id, 'sales.allocations.delete'));

-- invoices
DROP POLICY IF EXISTS "ws members select invoices" ON public.sales_invoices;
DROP POLICY IF EXISTS "ws members update invoices" ON public.sales_invoices;
DROP POLICY IF EXISTS "admins delete invoices" ON public.sales_invoices;
CREATE POLICY "scoped select invoices" ON public.sales_invoices FOR SELECT TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id,
    private.booking_owned(booking_id) OR private.allocation_owned(allocation_id)));
CREATE POLICY "scoped update invoices" ON public.sales_invoices FOR UPDATE TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id,
    private.booking_owned(booking_id) OR private.allocation_owned(allocation_id)))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "perm delete invoices" ON public.sales_invoices FOR DELETE TO authenticated
  USING (private.has_permission(auth.uid(), workspace_id, 'sales.invoices.delete'));

-- insurances
DROP POLICY IF EXISTS "ws members select insurances" ON public.sales_insurances;
DROP POLICY IF EXISTS "ws members update insurances" ON public.sales_insurances;
DROP POLICY IF EXISTS "ws members delete insurances" ON public.sales_insurances;
CREATE POLICY "scoped select insurances" ON public.sales_insurances FOR SELECT TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id, private.invoice_owned(invoice_id)));
CREATE POLICY "scoped update insurances" ON public.sales_insurances FOR UPDATE TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id, private.invoice_owned(invoice_id)))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "perm delete insurances" ON public.sales_insurances FOR DELETE TO authenticated
  USING (private.has_permission(auth.uid(), workspace_id, 'sales.insurance.delete'));

-- registrations
DROP POLICY IF EXISTS "ws members select regs" ON public.sales_registrations;
DROP POLICY IF EXISTS "ws members update regs" ON public.sales_registrations;
DROP POLICY IF EXISTS "ws members delete regs" ON public.sales_registrations;
CREATE POLICY "scoped select regs" ON public.sales_registrations FOR SELECT TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id, private.invoice_owned(invoice_id)));
CREATE POLICY "scoped update regs" ON public.sales_registrations FOR UPDATE TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id, private.invoice_owned(invoice_id)))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "perm delete regs" ON public.sales_registrations FOR DELETE TO authenticated
  USING (private.has_permission(auth.uid(), workspace_id, 'sales.registrations.delete'));

-- lead enquiries
DROP POLICY IF EXISTS lead_enquiries_select ON public.lead_enquiries;
CREATE POLICY lead_enquiries_select ON public.lead_enquiries FOR SELECT TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, dse_employee_id, false));
