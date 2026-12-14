create index if not exists sales_invoices_ws_date_idx on public.sales_invoices (workspace_id, invoice_date);
create index if not exists sales_bookings_ws_date_idx on public.sales_bookings (workspace_id, booking_date);
create index if not exists sales_allocations_ws_date_idx on public.sales_allocations (workspace_id, allocation_date);
create index if not exists sales_insurances_ws_date_idx on public.sales_insurances (workspace_id, insurance_date);
create index if not exists sales_registrations_ws_date_idx on public.sales_registrations (workspace_id, registration_date);
create index if not exists vehicle_units_ws_status_idx on public.vehicle_units (workspace_id, vehicle_status);
create index if not exists lead_enquiries_ws_date_idx on public.lead_enquiries (workspace_id, enquiry_date);