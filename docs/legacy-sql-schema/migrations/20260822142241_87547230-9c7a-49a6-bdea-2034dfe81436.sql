with upd as (
  update sales_registrations r
     set registration_date = s.registration_date,
         permanent_reg_no  = coalesce(nullif(s.permanent_reg_no,''), r.permanent_reg_no),
         rto_office        = coalesce(nullif(s.rto_office,''), r.rto_office),
         status            = s.status,
         chassis_no        = coalesce(r.chassis_no, vu.frame_number),
         engine_no         = coalesce(r.engine_no, vu.engine_number),
         vehicle_unit_id   = coalesce(r.vehicle_unit_id, i.vehicle_unit_id),
         customer_id       = coalesce(r.customer_id, i.customer_id),
         updated_at        = now()
    from reg_import_stage s
    join sales_invoices i on i.id = s.invoice_id
    left join vehicle_units vu on vu.id = i.vehicle_unit_id
   where r.invoice_id = s.invoice_id
  returning r.invoice_id
)
insert into sales_registrations (
  workspace_id, invoice_id, vehicle_unit_id, customer_id, customer_name,
  dealer_id, location_id, chassis_no, engine_no,
  registration_date, permanent_reg_no, rto_office, status
)
select i.workspace_id, i.id, i.vehicle_unit_id, i.customer_id, i.customer_name,
       i.dealer_id, i.location_id, vu.frame_number, vu.engine_number,
       s.registration_date, nullif(s.permanent_reg_no,''), nullif(s.rto_office,''), s.status
  from reg_import_stage s
  join sales_invoices i on i.id = s.invoice_id
  left join vehicle_units vu on vu.id = i.vehicle_unit_id
 where not exists (select 1 from upd u where u.invoice_id = s.invoice_id);

drop table public.reg_import_stage;