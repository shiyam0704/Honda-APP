ALTER TABLE public.lead_enquiries
  ADD COLUMN IF NOT EXISTS dse_code text,
  ADD COLUMN IF NOT EXISTS follow_up_count integer,
  ADD COLUMN IF NOT EXISTS last_follow_up_date timestamp with time zone,
  ADD COLUMN IF NOT EXISTS next_follow_up_date timestamp with time zone,
  ADD COLUMN IF NOT EXISTS enquiry_status text,
  ADD COLUMN IF NOT EXISTS enquiry_type text,
  ADD COLUMN IF NOT EXISTS address_line1 text,
  ADD COLUMN IF NOT EXISTS address_line2 text;

ALTER TABLE public.lead_enquiry_imports
  ADD COLUMN IF NOT EXISTS source text DEFAULT 'enquiry_export';