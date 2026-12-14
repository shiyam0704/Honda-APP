create table if not exists public.bh_stage_stock(frame text, engine text, model_category text, model_name text, variant text, colour text, sku text, inv_loc text, mfg_date text, mrn_date text, dispatch_date text, hmsi_ref text, status text, exe text, cust text, booking_date text);
create table if not exists public.bh_stage_sale(frame text, engine text, number text, reference_no text, invoice_date text, booking_date text, customer text, phone text, exe text, model_name text, variant text, colour text, purchase_type text, financier text, hypothecation text, booklet text, division_area text, network text);
grant all on public.bh_stage_stock to service_role;
grant all on public.bh_stage_sale to service_role;
alter table public.bh_stage_stock enable row level security;
alter table public.bh_stage_sale enable row level security;