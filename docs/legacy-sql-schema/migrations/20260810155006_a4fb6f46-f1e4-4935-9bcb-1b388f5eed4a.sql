CREATE TABLE public.stock_import_stage (
  frame_number text,
  engine_no text,
  sku text,
  model_name text,
  variant_name text,
  colour_name text,
  category_code text,
  location_code text,
  manufacturing_date date,
  mrn_date date,
  dispatch_date date,
  load_ref text,
  booking_date date,
  booking_status text,
  exe_name text,
  customer_name text
);
GRANT ALL ON public.stock_import_stage TO service_role;
ALTER TABLE public.stock_import_stage ENABLE ROW LEVEL SECURITY;