create table if not exists public.ak_stage_units (
  frame text primary key, engine text, sku text, loccode text, mfg date, mrn date, disp date, hmsi text
);
create table if not exists public.ak_stage_inv (
  num text primary key, dt date, cname text, mob text, frame text, eid uuid, eloc uuid, exe text,
  ptype text, fin text, hyp text, ins text, ins_s date, ins_e date, booklet text, ref text
);
create table if not exists public.ak_stage_prod (
  sku text primary key, name text, catcode text, model text, variant text, colour text
);
grant all on public.ak_stage_units to service_role;
grant all on public.ak_stage_inv to service_role;
grant all on public.ak_stage_prod to service_role;
alter table public.ak_stage_units enable row level security;
alter table public.ak_stage_inv enable row level security;
alter table public.ak_stage_prod enable row level security;

create or replace function public.ak_sync()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ws uuid := '221e664a-f544-4a7e-8165-0900632ec050';
  dl uuid := 'f9af6b05-3697-406c-bb43-a81f1df5c4e4';
  r record; cid uuid; mid uuid; vid uuid; colid uuid; grp uuid;
  n_prod int := 0; n_upd int; n_ins int; n_sold int; n_cust int; n_iupd int; n_iins int;
begin
  -- catalog + products for unseen SKUs
  for r in select * from ak_stage_prod p
           where not exists (select 1 from products x where x.workspace_id = ws and upper(btrim(x.sku)) = p.sku)
  loop
    select id into cid from categories
      where workspace_id = ws and upper(name) = case when r.catcode = 'SC' then 'SCOOTERS' else 'MOTORCYCLE' end
      limit 1;
    select id into mid from vehicle_models
      where workspace_id = ws and upper(btrim(name)) = r.model and category_id = cid limit 1;
    if mid is null then
      insert into vehicle_models (workspace_id, category_id, name, active)
      values (ws, cid, r.model, true) returning id into mid;
    end if;
    select id into vid from vehicle_variants
      where workspace_id = ws and vehicle_model_id = mid and upper(btrim(name)) = r.variant limit 1;
    if vid is null then
      insert into vehicle_variants (workspace_id, vehicle_model_id, name, active)
      values (ws, mid, r.variant, true) returning id into vid;
    end if;
    select id into colid from colours where workspace_id = ws and upper(btrim(name)) = r.colour limit 1;
    if colid is null then
      select id into grp from colour_groups where workspace_id = ws order by name limit 1;
      insert into colours (workspace_id, colour_group_id, name, active)
      values (ws, grp, r.colour, true) returning id into colid;
    end if;
    insert into products (workspace_id, sku, name, category_id, vehicle_model_id, vehicle_variant_id,
      colour_id, colour_group_id, unit, active)
    select ws, r.sku, r.name, cid, mid, vid, colid, c.colour_group_id, 'unit', true
    from colours c where c.id = colid;
    n_prod := n_prod + 1;
  end loop;

  -- new customers from the sales file
  insert into customers (workspace_id, dealer_id, name, mobile)
  select ws, dl, min(s.cname), s.mob
  from ak_stage_inv s
  where s.mob is not null and s.mob <> ''
    and not exists (select 1 from customers c where c.workspace_id = ws
      and regexp_replace(coalesce(c.mobile,''), '\D', '', 'g') like '%' || s.mob)
  group by s.mob;
  get diagnostics n_cust = row_count;

  -- stock file -> available units
  with t as (
    select s.*, l.id loc, p.id pid, p.vehicle_model_id mid, p.vehicle_variant_id vid, p.colour_id cid,
      vm.name mname, vv.name mvar, c.name colname
    from ak_stage_units s
    join locations l on l.workspace_id = ws and l.parent_id = dl and l.code = s.loccode
    left join products p on p.workspace_id = ws and upper(btrim(p.sku)) = s.sku
    left join vehicle_models vm on vm.id = p.vehicle_model_id
    left join vehicle_variants vv on vv.id = p.vehicle_variant_id
    left join colours c on c.id = p.colour_id
  )
  update vehicle_units u set
    engine_number = coalesce(t.engine, u.engine_number),
    product_id = coalesce(t.pid, u.product_id),
    vehicle_model_id = coalesce(t.mid, u.vehicle_model_id),
    vehicle_variant_id = coalesce(t.vid, u.vehicle_variant_id),
    colour_id = coalesce(t.cid, u.colour_id),
    model_name = coalesce(t.mname, u.model_name),
    model_variant = coalesce(t.mvar, u.model_variant),
    colour_name = coalesce(t.colname, u.colour_name),
    location_id = t.loc, inventory_location = t.loccode,
    manufacturing_date = coalesce(t.mfg, u.manufacturing_date),
    mrn_date = coalesce(t.mrn, u.mrn_date),
    dispatch_date = coalesce(t.disp, u.dispatch_date),
    hmsi_load_ref = coalesce(t.hmsi, u.hmsi_load_ref),
    vehicle_status = case when u.vehicle_status = 'allocated' then u.vehicle_status else 'Available' end,
    physical_status = 'Available', sold_date = null, sold_location_id = null,
    received_date = coalesce(u.received_date, t.mrn, current_date), updated_at = now()
  from t
  where u.workspace_id = ws and u.dealer_id = dl and upper(btrim(u.frame_number)) = t.frame;
  get diagnostics n_upd = row_count;

  with t as (
    select s.*, l.id loc, p.id pid, p.vehicle_model_id mid, p.vehicle_variant_id vid, p.colour_id cid,
      vm.name mname, vv.name mvar, c.name colname
    from ak_stage_units s
    join locations l on l.workspace_id = ws and l.parent_id = dl and l.code = s.loccode
    left join products p on p.workspace_id = ws and upper(btrim(p.sku)) = s.sku
    left join vehicle_models vm on vm.id = p.vehicle_model_id
    left join vehicle_variants vv on vv.id = p.vehicle_variant_id
    left join colours c on c.id = p.colour_id
  )
  insert into vehicle_units (workspace_id, dealer_id, location_id, product_id, vehicle_model_id,
    vehicle_variant_id, colour_id, frame_number, engine_number, model_name, model_variant, colour_name,
    vehicle_status, physical_status, manufacturing_date, mrn_date, dispatch_date, hmsi_load_ref,
    inventory_location, received_date)
  select ws, dl, t.loc, t.pid, t.mid, t.vid, t.cid, t.frame, t.engine, t.mname, t.mvar, t.colname,
    'Available', 'Available', t.mfg, t.mrn, t.disp, t.hmsi, t.loccode, coalesce(t.mrn, current_date)
  from t
  where not exists (select 1 from vehicle_units u where u.workspace_id = ws
    and upper(btrim(u.frame_number)) = t.frame);
  get diagnostics n_ins = row_count;

  -- invoiced frames -> sold
  update vehicle_units u set vehicle_status = 'Sold', physical_status = 'Sold', sold_date = x.dt,
    sold_location_id = coalesce(x.eloc, u.location_id), location_id = coalesce(u.location_id, x.eloc),
    exe_name = coalesce(x.exe, u.exe_name), exe_employee_id = coalesce(x.eid, u.exe_employee_id),
    customer_name = coalesce(x.cname, u.customer_name), updated_at = now()
  from (
    select s.frame, s.dt, s.exe, s.cname, s.eid, s.eloc from ak_stage_inv s
    where s.frame is not null and s.frame <> ''
      and not exists (select 1 from ak_stage_units su where su.frame = s.frame)
  ) x
  where u.workspace_id = ws and u.dealer_id = dl and upper(btrim(u.frame_number)) = x.frame;
  get diagnostics n_sold = row_count;

  -- invoices
  with t as (
    select s.*,
      (select u.id from vehicle_units u where u.workspace_id = ws
         and upper(btrim(u.frame_number)) = s.frame limit 1) unit,
      (select c.id from customers c where c.workspace_id = ws
         and regexp_replace(coalesce(c.mobile,''), '\D', '', 'g') like '%' || s.mob limit 1) cid
    from ak_stage_inv s
  )
  update sales_invoices i set invoice_date = t.dt, customer_name = t.cname, customer_phone = t.mob,
    customer_id = coalesce(t.cid, i.customer_id), vehicle_unit_id = coalesce(t.unit, i.vehicle_unit_id),
    booked_by_employee_id = coalesce(t.eid, i.booked_by_employee_id), exe_name = coalesce(t.exe, i.exe_name),
    dealer_id = dl, location_id = coalesce(t.eloc, i.location_id), purchase_type = t.ptype,
    financier = t.fin, hypothecation = t.hyp, insurance_name = t.ins, insurance_start_date = t.ins_s,
    insurance_end_date = t.ins_e, booklet_number = t.booklet, reference_no = t.ref, updated_at = now()
  from t
  where i.workspace_id = ws and upper(btrim(i.number)) = upper(btrim(t.num));
  get diagnostics n_iupd = row_count;

  with t as (
    select s.*,
      (select u.id from vehicle_units u where u.workspace_id = ws
         and upper(btrim(u.frame_number)) = s.frame limit 1) unit,
      (select c.id from customers c where c.workspace_id = ws
         and regexp_replace(coalesce(c.mobile,''), '\D', '', 'g') like '%' || s.mob limit 1) cid
    from ak_stage_inv s
  )
  insert into sales_invoices (workspace_id, number, invoice_date, customer_name, customer_phone, customer_id,
    vehicle_unit_id, booked_by_employee_id, exe_name, dealer_id, location_id, status, purchase_type,
    financier, hypothecation, insurance_name, insurance_start_date, insurance_end_date, booklet_number, reference_no)
  select ws, t.num, t.dt, t.cname, t.mob, t.cid, t.unit, t.eid, t.exe, dl, t.eloc, 'invoiced', t.ptype,
    t.fin, t.hyp, t.ins, t.ins_s, t.ins_e, t.booklet, t.ref
  from t
  where not exists (select 1 from sales_invoices i where i.workspace_id = ws
    and upper(btrim(i.number)) = upper(btrim(t.num)));
  get diagnostics n_iins = row_count;

  return jsonb_build_object('products_created', n_prod, 'units_updated', n_upd, 'units_created', n_ins,
    'units_sold', n_sold, 'customers_created', n_cust, 'invoices_updated', n_iupd, 'invoices_created', n_iins);
end;
$$;

revoke all on function public.ak_sync() from public, anon, authenticated;
grant execute on function public.ak_sync() to service_role;