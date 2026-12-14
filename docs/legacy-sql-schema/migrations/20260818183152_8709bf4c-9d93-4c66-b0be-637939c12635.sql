with cfg as (select w.id ws, d.id dealer from workspaces w join locations d on d.workspace_id=w.id and d.code='BH' where w.slug='honda'),
ins as (
  insert into employees (workspace_id, dealer_id, name, designation, active)
  select ws, dealer, 'AJMAL IMRAN .', 'Sales Executive', true from cfg
  where not exists (select 1 from employees e, cfg where e.workspace_id=cfg.ws and upper(trim(e.name))='AJMAL IMRAN .')
  returning id, name
)
select 1;

update sales_invoices si set booked_by_employee_id = e.id
from employees e, workspaces w, locations d
where w.slug='honda' and si.workspace_id=w.id and d.workspace_id=w.id and d.code='BH'
  and e.workspace_id=w.id and upper(trim(e.name))=upper(trim(si.exe_name))
  and si.booked_by_employee_id is null and si.exe_name is not null;

update vehicle_units vu set exe_employee_id = e.id
from employees e, workspaces w
where w.slug='honda' and vu.workspace_id=w.id and e.workspace_id=w.id
  and upper(trim(e.name))=upper(trim(vu.exe_name))
  and vu.exe_employee_id is null and vu.exe_name is not null;

drop table if exists public.bh_stage_stock;
drop table if exists public.bh_stage_sale;