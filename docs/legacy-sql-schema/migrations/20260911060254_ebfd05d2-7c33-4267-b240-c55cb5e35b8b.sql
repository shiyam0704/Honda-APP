
CREATE TABLE public.service_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  service_no integer NOT NULL,
  label text NOT NULL,
  interval_days integer,
  interval_km integer,
  is_free boolean NOT NULL DEFAULT false,
  is_regular boolean NOT NULL DEFAULT false,
  daily_cap integer,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, service_no)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_types TO authenticated;
GRANT ALL ON public.service_types TO service_role;
ALTER TABLE public.service_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select service_types" ON public.service_types FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert service_types" ON public.service_types FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update service_types" ON public.service_types FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "admins delete service_types" ON public.service_types FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));
CREATE TRIGGER update_service_types_updated_at BEFORE UPDATE ON public.service_types FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.service_capacity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  location_id uuid REFERENCES public.locations(id) ON DELETE CASCADE,
  weekday smallint,
  on_date date,
  daily_total integer NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_capacity_scope_chk CHECK (weekday IS NOT NULL OR on_date IS NOT NULL),
  CONSTRAINT service_capacity_weekday_chk CHECK (weekday IS NULL OR (weekday BETWEEN 0 AND 6))
);
CREATE UNIQUE INDEX service_capacity_weekday_uidx ON public.service_capacity (workspace_id, location_id, weekday) WHERE on_date IS NULL;
CREATE UNIQUE INDEX service_capacity_date_uidx ON public.service_capacity (workspace_id, location_id, on_date) WHERE on_date IS NOT NULL;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_capacity TO authenticated;
GRANT ALL ON public.service_capacity TO service_role;
ALTER TABLE public.service_capacity ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select service_capacity" ON public.service_capacity FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert service_capacity" ON public.service_capacity FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update service_capacity" ON public.service_capacity FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "admins delete service_capacity" ON public.service_capacity FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));
CREATE TRIGGER update_service_capacity_updated_at BEFORE UPDATE ON public.service_capacity FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.service_vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  vehicle_unit_id uuid REFERENCES public.vehicle_units(id) ON DELETE SET NULL,
  sales_invoice_id uuid REFERENCES public.sales_invoices(id) ON DELETE SET NULL,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  mobile text,
  model_name text,
  variant_name text,
  colour_name text,
  frame_number text,
  engine_number text,
  registration_no text,
  sale_date date,
  last_odometer integer,
  last_service_no integer,
  last_service_date date,
  next_service_no integer,
  next_due_date date,
  notes text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX service_vehicles_unit_uidx ON public.service_vehicles (workspace_id, vehicle_unit_id) WHERE vehicle_unit_id IS NOT NULL;
CREATE INDEX service_vehicles_due_idx ON public.service_vehicles (workspace_id, next_due_date);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_vehicles TO authenticated;
GRANT ALL ON public.service_vehicles TO service_role;
ALTER TABLE public.service_vehicles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select service_vehicles" ON public.service_vehicles FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert service_vehicles" ON public.service_vehicles FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update service_vehicles" ON public.service_vehicles FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "admins delete service_vehicles" ON public.service_vehicles FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));
CREATE TRIGGER update_service_vehicles_updated_at BEFORE UPDATE ON public.service_vehicles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.service_appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  service_vehicle_id uuid NOT NULL REFERENCES public.service_vehicles(id) ON DELETE CASCADE,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  service_no integer,
  appointment_date date NOT NULL,
  slot_time text,
  status text NOT NULL DEFAULT 'planned',
  source text NOT NULL DEFAULT 'manual',
  odometer integer,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_appointments_date_idx ON public.service_appointments (workspace_id, appointment_date);
CREATE UNIQUE INDEX service_appointments_live_uidx ON public.service_appointments (service_vehicle_id, appointment_date)
  WHERE status NOT IN ('cancelled', 'completed');
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_appointments TO authenticated;
GRANT ALL ON public.service_appointments TO service_role;
ALTER TABLE public.service_appointments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select service_appointments" ON public.service_appointments FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert service_appointments" ON public.service_appointments FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update service_appointments" ON public.service_appointments FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "admins delete service_appointments" ON public.service_appointments FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));
CREATE TRIGGER update_service_appointments_updated_at BEFORE UPDATE ON public.service_appointments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.service_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  service_vehicle_id uuid NOT NULL REFERENCES public.service_vehicles(id) ON DELETE CASCADE,
  appointment_id uuid REFERENCES public.service_appointments(id) ON DELETE SET NULL,
  target_date date NOT NULL,
  call_date date NOT NULL DEFAULT CURRENT_DATE,
  channel text NOT NULL DEFAULT 'call',
  outcome text NOT NULL DEFAULT 'pending',
  remarks text,
  next_action_date date,
  staff_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_followups_target_idx ON public.service_followups (workspace_id, target_date);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_followups TO authenticated;
GRANT ALL ON public.service_followups TO service_role;
ALTER TABLE public.service_followups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select service_followups" ON public.service_followups FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert service_followups" ON public.service_followups FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update service_followups" ON public.service_followups FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "admins delete service_followups" ON public.service_followups FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));
CREATE TRIGGER update_service_followups_updated_at BEFORE UPDATE ON public.service_followups FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
