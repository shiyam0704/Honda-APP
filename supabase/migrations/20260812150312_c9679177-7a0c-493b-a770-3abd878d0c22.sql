CREATE TABLE public.lead_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  enquiry_no text NOT NULL,
  first_name text,
  last_name text,
  customer_name text,
  mobile text,
  mobile_norm text,
  customer_email text,
  sales_cycle text,
  enquiry_date timestamptz,
  quotation_date timestamptz,
  booking_date timestamptz,
  invoiced_date timestamptz,
  division_name text,
  main_dealer_code text,
  main_dealer_name text,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  dse_name text,
  dse_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  sales_team text,
  enquiry_source text,
  classification text,
  customer_type text,
  gender text,
  date_of_birth date,
  buying_time_frame text,
  purchase_type text,
  financier text,
  model_name text,
  model_variant text,
  model_code text,
  model_category text,
  colour_name text,
  reason_for_closure text,
  test_ride_date date,
  demo text,
  status text,
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  captured_lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, enquiry_no)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.lead_enquiries TO authenticated;
GRANT ALL ON public.lead_enquiries TO service_role;
ALTER TABLE public.lead_enquiries ENABLE ROW LEVEL SECURITY;

CREATE POLICY lead_enquiries_select ON public.lead_enquiries FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY lead_enquiries_insert ON public.lead_enquiries FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY lead_enquiries_update ON public.lead_enquiries FOR UPDATE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY lead_enquiries_delete ON public.lead_enquiries FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE INDEX idx_lead_enquiries_ws_date ON public.lead_enquiries (workspace_id, enquiry_date DESC);
CREATE INDEX idx_lead_enquiries_mobile ON public.lead_enquiries (workspace_id, mobile_norm);

CREATE TRIGGER trg_lead_enquiries_updated_at BEFORE UPDATE ON public.lead_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.lead_enquiry_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  file_name text,
  rows_read integer NOT NULL DEFAULT 0,
  rows_inserted integer NOT NULL DEFAULT 0,
  rows_updated integer NOT NULL DEFAULT 0,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.lead_enquiry_imports TO authenticated;
GRANT ALL ON public.lead_enquiry_imports TO service_role;
ALTER TABLE public.lead_enquiry_imports ENABLE ROW LEVEL SECURITY;

CREATE POLICY lead_enquiry_imports_select ON public.lead_enquiry_imports FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY lead_enquiry_imports_insert ON public.lead_enquiry_imports FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY lead_enquiry_imports_delete ON public.lead_enquiry_imports FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT DISTINCT rp.workspace_id, rp.role, k.key,
       COALESCE((SELECT r2.allowed FROM public.role_permissions r2
                 WHERE r2.workspace_id = rp.workspace_id AND r2.role = rp.role
                   AND r2.permission_key = 'leads.view'), false)
FROM public.role_permissions rp
CROSS JOIN (VALUES ('leads.import'), ('leads.enquiries.view')) AS k(key)
ON CONFLICT DO NOTHING;