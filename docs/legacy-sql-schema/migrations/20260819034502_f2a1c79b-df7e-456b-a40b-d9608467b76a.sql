-- 1. stock refresh
update vehicle_units u set
  location_id=g.location_id, vehicle_status='Available', sub_status=null, sold_date=null, sold_location_id=null,
  engine_number=coalesce(g.engine,u.engine_number),
  vehicle_model_id=coalesce(g.model_id,u.vehicle_model_id), vehicle_variant_id=coalesce(g.variant_id,u.vehicle_variant_id), colour_id=coalesce(g.colour_id,u.colour_id),
  model_name=coalesce(g.model_name,u.model_name), model_variant=coalesce(g.model_variant,u.model_variant), colour_name=coalesce(g.colour_name,u.colour_name),
  model_category=coalesce(g.model_category,u.model_category), model_code=coalesce(g.model_code,u.model_code), hsn_code=coalesce(g.hsn_code,u.hsn_code),
  mtoc=coalesce(g.mtoc,u.mtoc), emission_norms=coalesce(g.emission_norms,u.emission_norms),
  manufacturing_date=coalesce(g.manufacturing_date,u.manufacturing_date), dispatch_date=coalesce(g.dispatch_date,u.dispatch_date),
  mrn_date=coalesce(g.mrn_date,u.mrn_date), hmsi_load_ref=coalesce(g.load_ref,u.hmsi_load_ref), hmsi_invoice_no=coalesce(g.hmsi_invoice_no,u.hmsi_invoice_no),
  truck_number=coalesce(g.truck_number,u.truck_number), transporter_name=coalesce(g.transporter_name,u.transporter_name),
  inventory_location=coalesce(g.inventory_location,u.inventory_location),
  received_date=coalesce(u.received_date,g.mrn_date,g.dispatch_date), updated_at=now()
from public.tmp_ak_u g where u.workspace_id='221e664a-f544-4a7e-8165-0900632ec050' and u.dealer_id='f9af6b05-3697-406c-bb43-a81f1df5c4e4' and u.frame_number=g.frame;

-- 2. customers upsert by mobile
insert into customers (workspace_id,dealer_id,name,mobile,email,gender,customer_category,address_line1,address_line2,city,state,zip,country,temp_address_line1,temp_city)
select distinct on (s.mobile) '221e664a-f544-4a7e-8165-0900632ec050','f9af6b05-3697-406c-bb43-a81f1df5c4e4',s.cust_name,s.mobile,s.email,s.gender,s.customer_category,s.addr1,s.addr2,s.city,s.state,s.zip,'India',s.taddr1,s.tcity
from public.tmp_ak_s s
where s.mobile is not null and s.mobile <> ''
  and not exists (select 1 from customers c where c.workspace_id='221e664a-f544-4a7e-8165-0900632ec050' and c.mobile=s.mobile);

-- 3. invoices upsert
insert into sales_invoices (workspace_id,dealer_id,location_id,number,invoice_date,customer_name,customer_phone,customer_email,customer_id,vehicle_unit_id,booked_by_employee_id,exe_name,status,purchase_type,financier,hypothecation,booklet_number,reference_no,area_incharge,division_area,network_name,pdsa_given,riding_trainer_experienced)
select '221e664a-f544-4a7e-8165-0900632ec050','f9af6b05-3697-406c-bb43-a81f1df5c4e4',u.location_id,s.number,s.invoice_date,s.cust_name,s.mobile,s.email,c.id,u.id,s.emp_id,s.dse,'invoiced',s.purchase_type,s.financier,s.hypothecation,s.booklet_number,s.reference_no,s.area_incharge,s.division_area,s.network_name,s.pdsa,s.rider
from public.tmp_ak_s s
left join vehicle_units u on u.workspace_id='221e664a-f544-4a7e-8165-0900632ec050' and u.dealer_id='f9af6b05-3697-406c-bb43-a81f1df5c4e4' and u.frame_number=s.frame
left join customers c on c.workspace_id='221e664a-f544-4a7e-8165-0900632ec050' and c.mobile=s.mobile
where not exists (select 1 from sales_invoices i where i.workspace_id='221e664a-f544-4a7e-8165-0900632ec050' and i.number=s.number);

update sales_invoices i set
  invoice_date=s.invoice_date, customer_name=s.cust_name, customer_phone=coalesce(s.mobile,i.customer_phone), customer_email=coalesce(s.email,i.customer_email),
  customer_id=coalesce(c.id,i.customer_id), vehicle_unit_id=coalesce(u.id,i.vehicle_unit_id), booked_by_employee_id=coalesce(s.emp_id,i.booked_by_employee_id),
  exe_name=coalesce(s.dse,i.exe_name), purchase_type=coalesce(s.purchase_type,i.purchase_type), financier=coalesce(s.financier,i.financier),
  hypothecation=coalesce(s.hypothecation,i.hypothecation), booklet_number=coalesce(s.booklet_number,i.booklet_number),
  reference_no=coalesce(s.reference_no,i.reference_no), area_incharge=coalesce(s.area_incharge,i.area_incharge),
  division_area=coalesce(s.division_area,i.division_area), network_name=coalesce(s.network_name,i.network_name),
  pdsa_given=coalesce(s.pdsa,i.pdsa_given), riding_trainer_experienced=coalesce(s.rider,i.riding_trainer_experienced),
  location_id=coalesce(u.location_id,i.location_id), updated_at=now()
from public.tmp_ak_s s
left join vehicle_units u on u.workspace_id='221e664a-f544-4a7e-8165-0900632ec050' and u.dealer_id='f9af6b05-3697-406c-bb43-a81f1df5c4e4' and u.frame_number=s.frame
left join customers c on c.workspace_id='221e664a-f544-4a7e-8165-0900632ec050' and c.mobile=s.mobile
where i.workspace_id='221e664a-f544-4a7e-8165-0900632ec050' and i.number=s.number;

-- 4. mark sold units
update vehicle_units u set vehicle_status='Sold', sold_date=s.invoice_date, sold_location_id=coalesce(u.sold_location_id,u.location_id),
  customer_name=coalesce(s.cust_name,u.customer_name), exe_name=coalesce(s.dse,u.exe_name), exe_employee_id=coalesce(s.emp_id,u.exe_employee_id),
  booking_date=coalesce(s.booking_date,u.booking_date), updated_at=now()
from public.tmp_ak_s s where u.workspace_id='221e664a-f544-4a7e-8165-0900632ec050' and u.dealer_id='f9af6b05-3697-406c-bb43-a81f1df5c4e4' and u.frame_number=s.frame;

-- 5. registrations for rows with permanent reg no
insert into sales_registrations (workspace_id,dealer_id,location_id,registration_date,invoice_id,customer_id,customer_name,vehicle_unit_id,chassis_no,engine_no,temp_reg_no,permanent_reg_no,status,booked_by_employee_id)
select '221e664a-f544-4a7e-8165-0900632ec050','f9af6b05-3697-406c-bb43-a81f1df5c4e4',i.location_id,s.invoice_date,i.id,i.customer_id,s.cust_name,i.vehicle_unit_id,s.frame,s.engine,s.temp_reg,s.perm_reg,'registered',s.emp_id
from public.tmp_ak_s s join sales_invoices i on i.workspace_id='221e664a-f544-4a7e-8165-0900632ec050' and i.number=s.number
where s.perm_reg is not null and s.perm_reg<>''
  and not exists (select 1 from sales_registrations r where r.workspace_id='221e664a-f544-4a7e-8165-0900632ec050' and (r.invoice_id=i.id or r.permanent_reg_no=s.perm_reg));

drop table public.tmp_ak_u;
drop table public.tmp_ak_s;