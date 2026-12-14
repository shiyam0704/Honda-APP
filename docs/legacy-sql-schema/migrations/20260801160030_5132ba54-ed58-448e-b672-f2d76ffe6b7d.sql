CREATE TABLE public.sales_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  number text,
  allocation_date date NOT NULL DEFAULT current_date,
  booking_id uuid REFERENCES public.sales_bookings(id) ON DELETE SET NULL,
  vehicle_unit_id uuid REFERENCES public.vehicle_units(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_phone text,
  dealer_id uuid REFERENCES public.locations(id),
  location_id uuid REFERENCES public.locations(id),
  vehicle_model_id uuid REFERENCES public.vehicle_models(id),
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id),
  colour_id uuid REFERENCES public.colours(id),
  frame_number text,
  engine_number text,
  status text NOT NULL DEFAULT 'allocated',
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_allocations TO authenticated;
GRANT ALL ON public.sales_allocations TO service_role;

ALTER TABLE public.sales_allocations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ws members select allocations" ON public.sales_allocations
  FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert allocations" ON public.sales_allocations
  FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update allocations" ON public.sales_allocations
  FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete allocations" ON public.sales_allocations
  FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE UNIQUE INDEX sales_allocations_unit_active_uidx
  ON public.sales_allocations (vehicle_unit_id)
  WHERE status <> 'cancelled' AND vehicle_unit_id IS NOT NULL;

CREATE INDEX sales_allocations_ws_idx ON public.sales_allocations (workspace_id, allocation_date DESC);
CREATE INDEX sales_allocations_booking_idx ON public.sales_allocations (booking_id);

CREATE TRIGGER update_sales_allocations_updated_at
  BEFORE UPDATE ON public.sales_allocations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.sales_invoices
  ADD COLUMN allocation_id uuid REFERENCES public.sales_allocations(id) ON DELETE SET NULL;