ALTER TABLE public.vehicle_units
  ADD COLUMN IF NOT EXISTS booking_date date,
  ADD COLUMN IF NOT EXISTS booking_status text,
  ADD COLUMN IF NOT EXISTS exe_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS exe_name text,
  ADD COLUMN IF NOT EXISTS customer_name text,
  ADD COLUMN IF NOT EXISTS sub_status text,
  ADD COLUMN IF NOT EXISTS sold_date date,
  ADD COLUMN IF NOT EXISTS received_date date;

CREATE INDEX IF NOT EXISTS vehicle_units_exe_idx ON public.vehicle_units(workspace_id, exe_employee_id);
CREATE INDEX IF NOT EXISTS vehicle_units_load_idx ON public.vehicle_units(workspace_id, hmsi_load_ref);

ALTER TABLE public.sales_bookings ADD COLUMN IF NOT EXISTS booked_by_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL;
ALTER TABLE public.sales_allocations ADD COLUMN IF NOT EXISTS booked_by_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL;
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS booked_by_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL;
ALTER TABLE public.sales_registrations ADD COLUMN IF NOT EXISTS booked_by_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL;