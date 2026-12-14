ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS executive_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sales_team_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS enquiry_no text,
  ADD COLUMN IF NOT EXISTS sales_cycle text,
  ADD COLUMN IF NOT EXISTS classification text,
  ADD COLUMN IF NOT EXISTS buying_time_frame text,
  ADD COLUMN IF NOT EXISTS purchase_type text,
  ADD COLUMN IF NOT EXISTS financier text,
  ADD COLUMN IF NOT EXISTS closure_reason text,
  ADD COLUMN IF NOT EXISTS customer_type text,
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS demo_done boolean,
  ADD COLUMN IF NOT EXISTS quotation_date date,
  ADD COLUMN IF NOT EXISTS booking_date date,
  ADD COLUMN IF NOT EXISTS invoiced_date date,
  ADD COLUMN IF NOT EXISTS lost_date date,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS leads_workspace_created_idx ON public.leads (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS leads_executive_idx ON public.leads (executive_employee_id);
CREATE UNIQUE INDEX IF NOT EXISTS leads_workspace_enquiry_no_unique
  ON public.leads (workspace_id, enquiry_no) WHERE enquiry_no IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS customers_workspace_mobile_unique
  ON public.customers (workspace_id, mobile)
  WHERE mobile IS NOT NULL AND btrim(mobile) <> '';

DROP TRIGGER IF EXISTS trg_leads_updated_at ON public.leads;
CREATE TRIGGER trg_leads_updated_at BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

UPDATE public.leads l
   SET executive_employee_id = e.id
  FROM public.employees e
 WHERE l.executive_employee_id IS NULL
   AND l.owner IS NOT NULL
   AND e.workspace_id = l.workspace_id
   AND lower(btrim(e.name)) = lower(btrim(l.owner));