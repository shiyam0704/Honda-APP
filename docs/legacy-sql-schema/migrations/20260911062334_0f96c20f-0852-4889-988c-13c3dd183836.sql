CREATE TABLE public.service_complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  service_vehicle_id uuid NOT NULL REFERENCES public.service_vehicles(id) ON DELETE CASCADE,
  appointment_id uuid REFERENCES public.service_appointments(id) ON DELETE SET NULL,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  complaint_date date NOT NULL DEFAULT CURRENT_DATE,
  category text NOT NULL DEFAULT 'other',
  priority text NOT NULL DEFAULT 'normal',
  status text NOT NULL DEFAULT 'open',
  description text NOT NULL,
  resolution text,
  resolved_date date,
  assigned_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_complaints_ws_idx ON public.service_complaints (workspace_id, complaint_date);
CREATE INDEX service_complaints_vehicle_idx ON public.service_complaints (service_vehicle_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_complaints TO authenticated;
GRANT ALL ON public.service_complaints TO service_role;
ALTER TABLE public.service_complaints ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select service_complaints" ON public.service_complaints FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert service_complaints" ON public.service_complaints FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update service_complaints" ON public.service_complaints FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "admins delete service_complaints" ON public.service_complaints FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));
CREATE TRIGGER update_service_complaints_updated_at BEFORE UPDATE ON public.service_complaints FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.service_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  service_vehicle_id uuid NOT NULL REFERENCES public.service_vehicles(id) ON DELETE CASCADE,
  appointment_id uuid REFERENCES public.service_appointments(id) ON DELETE CASCADE,
  complaint_id uuid REFERENCES public.service_complaints(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  service_no integer,
  service_date date,
  call_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'pending',
  rating integer,
  would_recommend boolean,
  remarks text,
  next_call_date date,
  staff_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_feedback_rating_range CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5))
);
CREATE INDEX service_feedback_ws_idx ON public.service_feedback (workspace_id, call_date);
CREATE UNIQUE INDEX service_feedback_appointment_uidx ON public.service_feedback (appointment_id) WHERE appointment_id IS NOT NULL;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_feedback TO authenticated;
GRANT ALL ON public.service_feedback TO service_role;
ALTER TABLE public.service_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select service_feedback" ON public.service_feedback FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert service_feedback" ON public.service_feedback FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update service_feedback" ON public.service_feedback FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "admins delete service_feedback" ON public.service_feedback FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));
CREATE TRIGGER update_service_feedback_updated_at BEFORE UPDATE ON public.service_feedback FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();