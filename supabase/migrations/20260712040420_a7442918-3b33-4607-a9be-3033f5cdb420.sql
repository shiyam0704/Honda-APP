
CREATE TABLE public.vehicle_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  purchase_id uuid REFERENCES public.purchases(id) ON DELETE SET NULL,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL,

  frame_number text NOT NULL,
  engine_number text,

  model_name text,
  model_category text,
  model_variant text,
  colour_name text,
  model_code text,
  type_code text,
  colour_code text,
  mtoc text,
  hsn_code text,
  key_no text,

  vehicle_status text,
  physical_status text,

  manufacturing_date date,
  mrn_date date,
  dispatch_date date,
  actual_delivery_date date,

  hmsi_load_ref text,
  hmsi_invoice_no text,
  hmsi_invoice_amount numeric(14,2),
  net_dealer_price numeric(14,2),
  dealer_billing_price numeric(14,2),
  ex_showroom_price numeric(14,2),
  cgst_amount numeric(14,2),
  sgst_amount numeric(14,2),
  igst_amount numeric(14,2),
  credit_of_gst numeric(14,2),

  truck_number text,
  transporter_code text,
  transporter_name text,
  plant_code text,

  selling_dealer_code text,
  selling_dealer_name text,
  inventory_location text,

  emission_norms text,
  reference_no text,
  purchase_order_no text,
  gr_no text,
  gr_date date,

  raw jsonb,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vehicle_units_frame_unique UNIQUE (workspace_id, frame_number)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_units TO authenticated;
GRANT ALL ON public.vehicle_units TO service_role;

ALTER TABLE public.vehicle_units ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vehicle_units_all" ON public.vehicle_units
  FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

CREATE INDEX vehicle_units_ws_idx ON public.vehicle_units (workspace_id);
CREATE INDEX vehicle_units_purchase_idx ON public.vehicle_units (purchase_id);
CREATE INDEX vehicle_units_product_idx ON public.vehicle_units (product_id);
CREATE INDEX vehicle_units_status_idx ON public.vehicle_units (workspace_id, vehicle_status);

CREATE TRIGGER trg_vehicle_units_updated_at
  BEFORE UPDATE ON public.vehicle_units
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
