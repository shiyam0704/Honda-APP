create table public.reg_import_stage (
  invoice_id uuid primary key,
  registration_date date not null,
  permanent_reg_no text,
  rto_office text,
  status text not null
);
grant all on public.reg_import_stage to service_role;
alter table public.reg_import_stage enable row level security;