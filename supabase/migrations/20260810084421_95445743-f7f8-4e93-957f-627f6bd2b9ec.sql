CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid REFERENCES public.locations(id),
  name text NOT NULL,
  mobile text,
  alt_mobile text,
  email text,
  gender text,
  date_of_birth date,
  marriage_date date,
  relative_name text,
  relation text,
  customer_category text,
  address_line1 text,
  address_line2 text,
  city text,
  state text,
  zip text,
  country text,
  temp_address_line1 text,
  temp_address_line2 text,
  temp_city text,
  temp_state text,
  temp_zip text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers TO authenticated;
GRANT ALL ON public.customers TO service_role;

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ws members select customers" ON public.customers FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert customers" ON public.customers FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update customers" ON public.customers FOR UPDATE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete customers" ON public.customers FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE UNIQUE INDEX customers_workspace_mobile_unique
  ON public.customers (workspace_id, mobile) WHERE mobile IS NOT NULL AND mobile <> '';
CREATE INDEX customers_workspace_name_idx ON public.customers (workspace_id, name);

CREATE TRIGGER customers_updated_at BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.sales_bookings ADD COLUMN customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE public.sales_allocations ADD COLUMN customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE public.sales_invoices ADD COLUMN customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE public.sales_registrations ADD COLUMN customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL;

ALTER TABLE public.sales_invoices
  ADD COLUMN purchase_type text,
  ADD COLUMN financier text,
  ADD COLUMN hypothecation text,
  ADD COLUMN reference_no text,
  ADD COLUMN booklet_number text,
  ADD COLUMN pdsa_given boolean,
  ADD COLUMN riding_trainer_experienced boolean,
  ADD COLUMN area_incharge text,
  ADD COLUMN division_area text,
  ADD COLUMN network_name text,
  ADD COLUMN insurance_name text,
  ADD COLUMN insurance_start_date date,
  ADD COLUMN insurance_end_date date,
  ADD COLUMN exe_name text;

ALTER TABLE public.vehicle_units ADD COLUMN battery_number text;