CREATE TABLE public.service_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  service_vehicle_id uuid REFERENCES public.service_vehicles(id) ON DELETE SET NULL,
  appointment_id uuid REFERENCES public.service_appointments(id) ON DELETE SET NULL,
  followup_id uuid REFERENCES public.service_followups(id) ON DELETE SET NULL,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  mobile text NOT NULL,
  model_name text,
  variant_name text,
  colour_name text,
  registration_no text,
  frame_number text,
  odometer integer,
  service_no integer,
  service_label text,
  is_free boolean NOT NULL DEFAULT false,
  target_date date,
  slot_time text,
  agent_notes text,
  provider text NOT NULL DEFAULT 'frejun',
  provider_call_id text,
  conversation_id text,
  status text NOT NULL DEFAULT 'draft',
  transcript text,
  summary text,
  outcome text,
  remarks text,
  next_action_date date,
  error_message text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_calls_status_chk CHECK (status IN ('draft','dialing','ringing','in_progress','completed','failed','no_answer','cancelled')),
  CONSTRAINT service_calls_outcome_chk CHECK (outcome IS NULL OR outcome IN ('committed','not_interested','no_answer','reschedule'))
);
CREATE INDEX service_calls_ws_created_idx ON public.service_calls (workspace_id, created_at DESC);
CREATE INDEX service_calls_provider_call_idx ON public.service_calls (provider_call_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_calls TO authenticated;
GRANT ALL ON public.service_calls TO service_role;
ALTER TABLE public.service_calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select service_calls" ON public.service_calls FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert service_calls" ON public.service_calls FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update service_calls" ON public.service_calls FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "admins delete service_calls" ON public.service_calls FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));
CREATE TRIGGER update_service_calls_updated_at BEFORE UPDATE ON public.service_calls FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();