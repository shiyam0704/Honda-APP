ALTER TABLE public.sales_bookings
  ADD COLUMN expected_delivery_date date;

ALTER TABLE public.sales_allocations
  ADD COLUMN customer_engagement text;

ALTER TABLE public.sales_allocations
  ADD CONSTRAINT sales_allocations_customer_engagement_check
  CHECK (customer_engagement IS NULL OR customer_engagement IN ('fixed', 'open'));