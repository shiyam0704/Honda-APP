
CREATE OR REPLACE FUNCTION private.my_emp_ids() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE ws uuid[] := private.my_own_ws(); r uuid[];
BEGIN
  SELECT coalesce(array_agg(e.id),'{}') INTO r FROM public.employees e JOIN auth.users u ON lower(u.email)=lower(e.email)
  WHERE u.id=auth.uid() AND e.workspace_id = ANY(ws);
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION private.my_booking_ids() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE ws uuid[] := private.my_own_ws(); em uuid[]; dl uuid[]; r uuid[];
BEGIN
  IF cardinality(ws)=0 THEN RETURN '{}'; END IF;
  em := private.my_emp_ids();
  SELECT coalesce(array_agg(e.dealer_id),'{}') INTO dl FROM public.employees e WHERE e.id = ANY(em) AND e.dealer_id IS NOT NULL;
  SELECT coalesce(array_agg(b.id),'{}') INTO r FROM public.sales_bookings b
  WHERE b.workspace_id = ANY(ws) AND (
    b.booked_by_employee_id = ANY(em)
    OR (b.booked_by_employee_id IS NULL AND (b.dealer_id IS NULL OR b.dealer_id = ANY(dl) OR cardinality(dl)=0)));
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION private.my_allocation_ids() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE ws uuid[] := private.my_own_ws(); em uuid[]; bk uuid[]; r uuid[]; me uuid := auth.uid();
BEGIN
  IF cardinality(ws)=0 THEN RETURN '{}'; END IF;
  em := private.my_emp_ids(); bk := private.my_booking_ids();
  SELECT coalesce(array_agg(a.id),'{}') INTO r FROM public.sales_allocations a
  WHERE a.workspace_id = ANY(ws) AND (
    a.booked_by_employee_id = ANY(em) OR a.booking_id = ANY(bk)
    OR (a.booked_by_employee_id IS NULL AND a.booking_id IS NULL AND a.created_by = me));
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION private.my_invoice_ids() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE ws uuid[] := private.my_own_ws(); em uuid[]; bk uuid[]; al uuid[]; r uuid[];
BEGIN
  IF cardinality(ws)=0 THEN RETURN '{}'; END IF;
  em := private.my_emp_ids(); bk := private.my_booking_ids(); al := private.my_allocation_ids();
  SELECT coalesce(array_agg(i.id),'{}') INTO r FROM public.sales_invoices i
  WHERE i.workspace_id = ANY(ws) AND (i.booked_by_employee_id = ANY(em) OR i.booking_id = ANY(bk) OR i.allocation_id = ANY(al));
  RETURN r;
END $$;
