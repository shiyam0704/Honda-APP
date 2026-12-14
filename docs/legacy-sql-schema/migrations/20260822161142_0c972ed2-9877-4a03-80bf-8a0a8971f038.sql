-- 1) refresh existing invoices
update public.sales_invoices i set
  booked_by_employee_id = coalesce(i.booked_by_employee_id, s.emp_id),
  exe_name = coalesce(nullif(i.exe_name,''), s.dse),
  purchase_type = coalesce(nullif(i.purchase_type,''), s.ptype),
  financier = coalesce(nullif(i.financier,''), s.fin),
  hypothecation = coalesce(nullif(i.hypothecation,''), s.hyp),
  reference_no = coalesce(nullif(i.reference_no,''), s.ref),
  network_name = coalesce(nullif(i.network_name,''), s.net),
  division_area = coalesce(nullif(i.division_area,''), s.area),
  customer_id = coalesce(i.customer_id, s.cust_id),
  location_id = coalesce(i.location_id, s.loc_id),
  updated_at = now()
from public._aug_import s
where i.id = s.inv_id;

-- 2) insert missing invoices
insert into public.sales_invoices (
  workspace_id, number, invoice_date, customer_name, customer_phone, dealer_id, location_id,
  vehicle_unit_id, status, booked_by_employee_id, customer_id, purchase_type, financier,
  hypothecation, reference_no, network_name, division_area, exe_name
)
select '221e664a-f544-4a7e-8165-0900632ec050', s.num, s.inv_date, s.cname, s.phone, s.dealer_id, s.loc_id, s.unit_id,
  'invoiced', s.emp_id, s.cust_id, s.ptype, s.fin, s.hyp, s.ref, s.net, s.area, s.dse
from public._aug_import s where s.inv_id is null;

update public._aug_import s set inv_id = i.id
from public.sales_invoices i
where s.inv_id is null and i.workspace_id = '221e664a-f544-4a7e-8165-0900632ec050' and i.number = s.num;

-- 3) mark units sold
update public.vehicle_units u set
  vehicle_status = 'Sold', physical_status = 'Sold',
  sub_status = coalesce(nullif(u.sub_status,''),'Retail'),
  sold_date = coalesce(u.sold_date, s.inv_date),
  sold_location_id = coalesce(u.sold_location_id, s.loc_id),
  location_id = coalesce(u.location_id, s.loc_id),
  customer_name = coalesce(nullif(u.customer_name,''), s.cname),
  exe_name = coalesce(nullif(u.exe_name,''), s.dse),
  exe_employee_id = coalesce(u.exe_employee_id, s.emp_id),
  updated_at = now()
from public._aug_import s
where u.id = s.unit_id;

-- 4) registrations
update public.sales_registrations r set
  permanent_reg_no = coalesce(nullif(r.permanent_reg_no,''),
    regexp_replace(upper(s.reg), '^([A-Z]{2})[ -]*([0-9]{1,2})[ -]*([A-Z]{0,3})[ -]*([0-9]{1,4})$', '\1 \2 \3 \4')),
  status = 'registered',
  number = coalesce(nullif(r.number,''), upper(s.reg)),
  updated_at = now()
from public._aug_import s
where r.invoice_id = s.inv_id and s.reg is not null;

insert into public.sales_registrations (
  workspace_id, number, registration_date, invoice_id, customer_name, dealer_id, location_id,
  vehicle_unit_id, chassis_no, engine_no, permanent_reg_no, status, booked_by_employee_id, customer_id
)
select '221e664a-f544-4a7e-8165-0900632ec050', upper(s.reg), s.inv_date, s.inv_id, s.cname, s.dealer_id, s.loc_id, s.unit_id,
  s.frame, s.engine,
  regexp_replace(upper(s.reg), '^([A-Z]{2})[ -]*([0-9]{1,2})[ -]*([A-Z]{0,3})[ -]*([0-9]{1,4})$', '\1 \2 \3 \4'),
  'registered', s.emp_id, s.cust_id
from public._aug_import s
where s.reg is not null and s.inv_id is not null
  and not exists (select 1 from public.sales_registrations r where r.invoice_id = s.inv_id);