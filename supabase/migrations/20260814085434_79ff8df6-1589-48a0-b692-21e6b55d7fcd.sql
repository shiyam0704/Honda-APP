CREATE TABLE public.sales_insurances (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  number text,
  policy_number text,
  insurance_date date NOT NULL DEFAULT current_date,
  cover_start_date date,
  cover_end_date date,
  agency_name text,
  agent_name text,
  agent_phone text,
  premium_amount numeric,
  policy_type text,
  invoice_id uuid REFERENCES public.sales_invoices(id) ON DELETE SET NULL,
  vehicle_unit_id uuid REFERENCES public.vehicle_units(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  chassis_no text,
  engine_no text,
  booked_by_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_insurances TO authenticated;
GRANT ALL ON public.sales_insurances TO service_role;

ALTER TABLE public.sales_insurances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ws members select insurances" ON public.sales_insurances
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert insurances" ON public.sales_insurances
  FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update insurances" ON public.sales_insurances
  FOR UPDATE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete insurances" ON public.sales_insurances
  FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE INDEX sales_insurances_ws_idx ON public.sales_insurances (workspace_id);
CREATE INDEX sales_insurances_invoice_idx ON public.sales_insurances (invoice_id);
CREATE INDEX sales_insurances_unit_idx ON public.sales_insurances (vehicle_unit_id);

CREATE TRIGGER update_sales_insurances_updated_at
  BEFORE UPDATE ON public.sales_insurances
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_sync_dealer_insurances
  BEFORE INSERT OR UPDATE ON public.sales_insurances
  FOR EACH ROW EXECUTE FUNCTION public.sync_dealer_from_branch();

-- Backfill from invoices that already carry insurance details.
INSERT INTO public.sales_insurances (
  workspace_id, insurance_date, cover_start_date, cover_end_date, agency_name,
  invoice_id, vehicle_unit_id, customer_id, customer_name, dealer_id, location_id,
  booked_by_employee_id, status, notes
)
SELECT i.workspace_id,
       COALESCE(i.insurance_start_date, i.invoice_date),
       i.insurance_start_date,
       i.insurance_end_date,
       i.insurance_name,
       i.id, i.vehicle_unit_id, i.customer_id, i.customer_name,
       i.dealer_id, i.location_id, i.booked_by_employee_id,
       CASE WHEN i.insurance_end_date IS NOT NULL AND i.insurance_end_date < current_date
            THEN 'expired' ELSE 'active' END,
       'Created from invoice insurance details'
FROM public.sales_invoices i
WHERE nullif(btrim(i.insurance_name), '') IS NOT NULL;

-- Role permissions: mirror registration rights.
INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT rp.workspace_id, rp.role,
       replace(rp.permission_key, 'sales.registrations.', 'sales.insurance.'),
       rp.allowed
FROM public.role_permissions rp
WHERE rp.permission_key IN ('sales.registrations.view', 'sales.registrations.manage', 'sales.registrations.delete')
ON CONFLICT DO NOTHING;