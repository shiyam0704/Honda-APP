create table public._aug_import (
  dealer text, num text, inv_date date, book_date date, ref text, cname text, phone text,
  frame text, engine text, dse text, model text, variant text, colour text, cat text,
  ptype text, fin text, hyp text, net text, area text, reg text,
  dealer_id uuid, emp_id uuid, loc_id uuid, unit_id uuid, cust_id uuid, inv_id uuid
);
grant all on public._aug_import to service_role;
grant select, insert, update on public._aug_import to authenticated;
alter table public._aug_import enable row level security;
create policy "no direct access" on public._aug_import for all using (false) with check (false);