create temp table cfg as
select w.id as ws, d.id as dealer, main.id as main_loc
from workspaces w
join locations d on d.workspace_id=w.id and d.code='BH'
join locations main on main.workspace_id=w.id and main.code='MAINLOCATION'
where w.slug='honda';

create temp table res_stock as
select s.*,
  coalesce(l.id, (select main_loc from cfg)) as location_id,
  p.id as product_id, vm.id as model_id, vv.id as variant_id, c.id as colour_id, e.id as exe_id
from public.bh_stage_stock s
left join locations l on l.workspace_id=(select ws from cfg) and l.code=upper(trim(s.inv_loc)) and l.kind='branch'
left join products p on p.workspace_id=(select ws from cfg) and upper(trim(p.sku))=upper(trim(s.sku))
left join vehicle_models vm on vm.workspace_id=(select ws from cfg) and upper(trim(vm.name))=upper(trim(s.model_name))
left join vehicle_variants vv on vv.workspace_id=(select ws from cfg) and vv.vehicle_model_id=vm.id and upper(trim(vv.name))=upper(trim(s.variant))
left join colours c on c.workspace_id=(select ws from cfg) and upper(trim(c.name))=upper(trim(s.colour))
left join employees e on e.workspace_id=(select ws from cfg) and e.dealer_id=(select dealer from cfg) and upper(trim(e.name))=upper(trim(s.exe)) and trim(s.exe)<>'';

insert into vehicle_units (
  workspace_id, dealer_id, location_id, product_id, vehicle_model_id, vehicle_variant_id, colour_id,
  frame_number, engine_number, model_name, model_category, model_variant, colour_name,
  vehicle_status, physical_status, manufacturing_date, mrn_date, dispatch_date, received_date,
  hmsi_load_ref, inventory_location, booking_status, booking_date, exe_employee_id, exe_name, customer_name,
  sold_date, sold_location_id)
select (select ws from cfg), (select dealer from cfg), r.location_id, r.product_id, r.model_id, r.variant_id, r.colour_id,
  r.frame, nullif(r.engine,''), nullif(r.model_name,''), nullif(r.model_category,''), nullif(r.variant,''), nullif(r.colour,''),
  'Available', 'Available', nullif(r.mfg_date,'')::date, nullif(r.mrn_date,'')::date, nullif(r.dispatch_date,'')::date, nullif(r.mrn_date,'')::date,
  nullif(r.hmsi_ref,''), nullif(r.inv_loc,''),
  case when upper(trim(r.status))='BOOKING' then 'Booked' else null end,
  nullif(r.booking_date,'')::date, r.exe_id, nullif(r.exe,''), nullif(r.cust,''), null, null
from res_stock r
on conflict (workspace_id, frame_number) do update set
  dealer_id = excluded.dealer_id,
  location_id = excluded.location_id,
  product_id = coalesce(excluded.product_id, vehicle_units.product_id),
  vehicle_model_id = coalesce(excluded.vehicle_model_id, vehicle_units.vehicle_model_id),
  vehicle_variant_id = coalesce(excluded.vehicle_variant_id, vehicle_units.vehicle_variant_id),
  colour_id = coalesce(excluded.colour_id, vehicle_units.colour_id),
  engine_number = coalesce(excluded.engine_number, vehicle_units.engine_number),
  model_name = coalesce(excluded.model_name, vehicle_units.model_name),
  model_category = coalesce(excluded.model_category, vehicle_units.model_category),
  model_variant = coalesce(excluded.model_variant, vehicle_units.model_variant),
  colour_name = coalesce(excluded.colour_name, vehicle_units.colour_name),
  vehicle_status = case when vehicle_units.vehicle_status = 'allocated' then 'allocated' else 'Available' end,
  physical_status = 'Available',
  manufacturing_date = coalesce(excluded.manufacturing_date, vehicle_units.manufacturing_date),
  mrn_date = coalesce(excluded.mrn_date, vehicle_units.mrn_date),
  dispatch_date = coalesce(excluded.dispatch_date, vehicle_units.dispatch_date),
  received_date = coalesce(excluded.received_date, vehicle_units.received_date),
  hmsi_load_ref = coalesce(excluded.hmsi_load_ref, vehicle_units.hmsi_load_ref),
  inventory_location = excluded.inventory_location,
  booking_status = coalesce(excluded.booking_status, vehicle_units.booking_status),
  booking_date = coalesce(excluded.booking_date, vehicle_units.booking_date),
  exe_employee_id = coalesce(excluded.exe_employee_id, vehicle_units.exe_employee_id),
  exe_name = coalesce(excluded.exe_name, vehicle_units.exe_name),
  customer_name = coalesce(excluded.customer_name, vehicle_units.customer_name),
  sold_date = null,
  sold_location_id = null;

create temp table res_sale as
select s.*, e.id as exe_id, vu.id as unit_id,
  coalesce(vu.location_id, (select main_loc from cfg)) as location_id
from public.bh_stage_sale s
left join employees e on e.workspace_id=(select ws from cfg) and e.dealer_id=(select dealer from cfg) and upper(trim(e.name))=upper(trim(s.exe))
left join vehicle_units vu on vu.workspace_id=(select ws from cfg) and vu.frame_number=s.frame;

update vehicle_units vu set
  vehicle_status='Sold', physical_status='Sold',
  sold_date = nullif(rs.invoice_date,'')::date,
  sold_location_id = coalesce(vu.location_id, (select main_loc from cfg)),
  booking_status='Invoiced',
  exe_employee_id = coalesce(rs.exe_id, vu.exe_employee_id),
  exe_name = coalesce(nullif(rs.exe,''), vu.exe_name),
  customer_name = coalesce(nullif(rs.customer,''), vu.customer_name)
from res_sale rs
where vu.id = rs.unit_id
  and not exists (select 1 from public.bh_stage_stock ss where ss.frame = rs.frame);

insert into customers (workspace_id, dealer_id, name, mobile)
select distinct on (rs.phone) (select ws from cfg), (select dealer from cfg), rs.customer, rs.phone
from res_sale rs
where nullif(rs.phone,'') is not null
  and not exists (select 1 from customers c where c.workspace_id=(select ws from cfg) and c.mobile = rs.phone);

insert into sales_invoices (
  workspace_id, number, invoice_date, customer_name, customer_phone, dealer_id, location_id,
  vehicle_unit_id, status, booked_by_employee_id, customer_id, purchase_type, financier,
  hypothecation, reference_no, booklet_number, division_area, network_name, exe_name)
select (select ws from cfg), rs.number, nullif(rs.invoice_date,'')::date, rs.customer, nullif(rs.phone,''),
  (select dealer from cfg), rs.location_id, rs.unit_id, 'invoiced', rs.exe_id,
  (select c.id from customers c where c.workspace_id=(select ws from cfg) and c.mobile=rs.phone limit 1),
  nullif(rs.purchase_type,''), nullif(rs.financier,''), nullif(rs.hypothecation,''), nullif(rs.reference_no,''),
  nullif(rs.booklet,''), nullif(rs.division_area,''), nullif(rs.network,''), nullif(rs.exe,'')
from res_sale rs
where not exists (select 1 from sales_invoices si where si.workspace_id=(select ws from cfg) and si.number = rs.number);

update sales_invoices si set
  invoice_date = nullif(rs.invoice_date,'')::date,
  customer_name = rs.customer,
  customer_phone = coalesce(nullif(rs.phone,''), si.customer_phone),
  dealer_id = (select dealer from cfg),
  location_id = coalesce(rs.location_id, si.location_id),
  vehicle_unit_id = coalesce(rs.unit_id, si.vehicle_unit_id),
  booked_by_employee_id = coalesce(rs.exe_id, si.booked_by_employee_id),
  purchase_type = coalesce(nullif(rs.purchase_type,''), si.purchase_type),
  financier = nullif(rs.financier,''),
  hypothecation = nullif(rs.hypothecation,''),
  reference_no = coalesce(nullif(rs.reference_no,''), si.reference_no),
  exe_name = coalesce(nullif(rs.exe,''), si.exe_name)
from res_sale rs
where si.workspace_id=(select ws from cfg) and si.number = rs.number;