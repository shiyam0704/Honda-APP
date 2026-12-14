create table if not exists public.bh_stage_units (
  frame text primary key, engine text, sku text, loccode text, mfg date, mrn date, disp date,
  hmsi text, bstat text, bdate date, exe text, cname text
);
create table if not exists public.bh_stage_inv (
  num text primary key, dt date, cname text, mob text, frame text, exe text, ptype text, fin text,
  hyp text, ins text, ins_s date, ins_e date, booklet text, ref text
);
grant all on public.bh_stage_units to service_role;
grant all on public.bh_stage_inv to service_role;
alter table public.bh_stage_units enable row level security;
alter table public.bh_stage_inv enable row level security;

create or replace function public.bh_sync()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ws uuid := '221e664a-f544-4a7e-8165-0900632ec050';
  dl uuid := 'e20b4c07-b9c4-415c-a86f-a786b279a23c';
  n_upd int; n_ins int; n_sold int; n_cust int; n_iupd int; n_iins int; n_ret int;
begin
  -- new customers from invoice file
  insert into customers (workspace_id, dealer_id, name, mobile)
  select ws, dl, min(s.cname), s.mob
  from bh_stage_inv s
  where s.mob is not null and s.mob <> ''
    and not exists (
      select 1 from customers c where c.workspace_id = ws
        and regexp_replace(coalesce(c.mobile,''), '\D', '', 'g') like '%' || s.mob)
  group by s.mob;
  get diagnostics n_cust = row_count;

  -- stock rows -> available units
  with t as (
    select s.*, l.id loc, p.id pid, p.vehicle_model_id mid, p.vehicle_variant_id vid, p.colour_id cid,
      vm.name mname, vv.name mvar, c.name colname,
      (select e.id from employees e where e.dealer_id = dl and upper(btrim(e.name)) = s.exe limit 1) eid
    from bh_stage_units s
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
    booking_status = t.bstat, booking_date = t.bdate,
    exe_name = t.exe, exe_employee_id = t.eid, customer_name = t.cname,
    vehicle_status = 'Available', physical_status = 'Available',
    sold_date = null, sold_location_id = null,
    received_date = coalesce(u.received_date, t.mrn, current_date), updated_at = now()
  from t
  where u.workspace_id = ws and u.dealer_id = dl and upper(btrim(u.frame_number)) = t.frame;
  get diagnostics n_upd = row_count;

  with t as (
    select s.*, l.id loc, p.id pid, p.vehicle_model_id mid, p.vehicle_variant_id vid, p.colour_id cid,
      vm.name mname, vv.name mvar, c.name colname,
      (select e.id from employees e where e.dealer_id = dl and upper(btrim(e.name)) = s.exe limit 1) eid
    from bh_stage_units s
    join locations l on l.workspace_id = ws and l.parent_id = dl and l.code = s.loccode
    left join products p on p.workspace_id = ws and upper(btrim(p.sku)) = s.sku
    left join vehicle_models vm on vm.id = p.vehicle_model_id
    left join vehicle_variants vv on vv.id = p.vehicle_variant_id
    left join colours c on c.id = p.colour_id
  )
  insert into vehicle_units (workspace_id, dealer_id, location_id, product_id, vehicle_model_id,
    vehicle_variant_id, colour_id, frame_number, engine_number, model_name, model_variant, colour_name,
    vehicle_status, physical_status, manufacturing_date, mrn_date, dispatch_date, hmsi_load_ref,
    inventory_location, booking_status, booking_date, exe_name, exe_employee_id, customer_name, received_date)
  select ws, dl, t.loc, t.pid, t.mid, t.vid, t.cid, t.frame, t.engine, t.mname, t.mvar, t.colname,
    'Available', 'Available', t.mfg, t.mrn, t.disp, t.hmsi, t.loccode, t.bstat, t.bdate, t.exe, t.eid,
    t.cname, coalesce(t.mrn, current_date)
  from t
  where not exists (select 1 from vehicle_units u where u.workspace_id = ws
    and upper(btrim(u.frame_number)) = t.frame);
  get diagnostics n_ins = row_count;

  -- invoiced frames that are no longer in stock -> sold
  update vehicle_units u set vehicle_status = 'Sold', physical_status = 'Sold', sold_date = x.dt,
    sold_location_id = coalesce(x.eloc, u.location_id), location_id = coalesce(u.location_id, x.eloc),
    exe_name = coalesce(x.exe, u.exe_name), exe_employee_id = coalesce(x.eid, u.exe_employee_id),
    customer_name = coalesce(x.cname, u.customer_name), updated_at = now()
  from (
    select s.frame, s.dt, s.exe, s.cname, e.id eid, e.location_id eloc
    from bh_stage_inv s
    left join employees e on e.dealer_id = dl and upper(btrim(e.name)) = s.exe
    where s.frame is not null and s.frame <> ''
      and not exists (select 1 from bh_stage_units su where su.frame = s.frame)
  ) x
  where u.workspace_id = ws and u.dealer_id = dl and upper(btrim(u.frame_number)) = x.frame;
  get diagnostics n_sold = row_count;

  -- live units missing from both files -> retired from live stock
  update vehicle_units u set vehicle_status = 'Sold', physical_status = 'Sold',
    sold_date = coalesce(u.sold_date, current_date), updated_at = now()
  where u.workspace_id = ws and u.dealer_id = dl
    and u.vehicle_status in ('Available', 'In Transit')
    and not exists (select 1 from bh_stage_units s where s.frame = upper(btrim(u.frame_number)))
    and not exists (select 1 from bh_stage_inv s where s.frame = upper(btrim(u.frame_number)));
  get diagnostics n_ret = row_count;

  -- invoices
  with t as (
    select s.*, e.id eid, e.location_id eloc,
      (select u.id from vehicle_units u where u.workspace_id = ws
         and upper(btrim(u.frame_number)) = s.frame limit 1) unit,
      (select c.id from customers c where c.workspace_id = ws
         and regexp_replace(coalesce(c.mobile,''), '\D', '', 'g') like '%' || s.mob limit 1) cid
    from bh_stage_inv s
    left join employees e on e.dealer_id = dl and upper(btrim(e.name)) = s.exe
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
    select s.*, e.id eid, e.location_id eloc,
      (select u.id from vehicle_units u where u.workspace_id = ws
         and upper(btrim(u.frame_number)) = s.frame limit 1) unit,
      (select c.id from customers c where c.workspace_id = ws
         and regexp_replace(coalesce(c.mobile,''), '\D', '', 'g') like '%' || s.mob limit 1) cid
    from bh_stage_inv s
    left join employees e on e.dealer_id = dl and upper(btrim(e.name)) = s.exe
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

  return jsonb_build_object('units_updated', n_upd, 'units_created', n_ins, 'units_sold', n_sold,
    'units_retired', n_ret, 'customers_created', n_cust, 'invoices_updated', n_iupd, 'invoices_created', n_iins);
end;
$$;