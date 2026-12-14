-- resolve dealer
update public._aug_import s set dealer_id = l.id
from public.locations l where l.workspace_id = '221e664a-f544-4a7e-8165-0900632ec050' and l.kind='dealer' and l.code = s.dealer;

-- resolve executive by exact name
update public._aug_import s set emp_id = e.id
from public.employees e
where e.workspace_id = '221e664a-f544-4a7e-8165-0900632ec050' and e.dealer_id = s.dealer_id and upper(e.name) = upper(s.dse);

-- Akshara name aliases
update public._aug_import s set emp_id = m.eid
from (values
 ('AJITH KUMAR S','75c32631-37ee-47c4-8912-42e116eb7080'::uuid),
 ('ARUN ANBU M','7058ed6f-1bb2-45db-a956-e8aa7a98b5f4'::uuid),
 ('DHURKA P','e663362b-f17c-4511-b0c9-2e5b7a37d103'::uuid),
 ('MAHA BHARATHI B','e0f43aa9-1510-4e01-8bd4-dff209edcfac'::uuid),
 ('MANIKANDAN (SALES) M','9d5f5fa9-6e85-4932-9925-90f5e2fb2417'::uuid),
 ('NALINI A','257d0688-c3aa-4bab-a00c-7f03355705c8'::uuid),
 ('SNEHA S','246a0aa9-2065-4f41-964c-5229fb015920'::uuid)
) as m(dse,eid)
where s.emp_id is null and upper(s.dse) = upper(m.dse);

-- branch from executive
update public._aug_import s set loc_id = e.location_id from public.employees e where e.id = s.emp_id;

-- vehicle unit by frame
update public._aug_import s set unit_id = u.id
from public.vehicle_units u
where u.workspace_id = '221e664a-f544-4a7e-8165-0900632ec050' and upper(u.frame_number) = upper(s.frame);

-- existing invoice
update public._aug_import s set inv_id = i.id
from public.sales_invoices i where i.workspace_id = '221e664a-f544-4a7e-8165-0900632ec050' and i.number = s.num;

-- existing customer by mobile
update public._aug_import s set cust_id = c.id
from (select distinct on (mobile) id, mobile from public.customers
      where workspace_id = '221e664a-f544-4a7e-8165-0900632ec050' and coalesce(mobile,'') <> '' order by mobile, created_at) c
where coalesce(s.phone,'') <> '' and c.mobile = s.phone;

-- create customers only for rows we will insert
with newc as (
  select distinct on (s.phone) s.phone, s.cname, s.dealer_id
  from public._aug_import s
  where s.inv_id is null and s.cust_id is null and coalesce(s.phone,'') <> ''
  order by s.phone, s.num
)
insert into public.customers (workspace_id, dealer_id, name, mobile)
select '221e664a-f544-4a7e-8165-0900632ec050', dealer_id, cname, phone from newc;

update public._aug_import s set cust_id = c.id
from (select distinct on (mobile) id, mobile from public.customers
      where workspace_id = '221e664a-f544-4a7e-8165-0900632ec050' and coalesce(mobile,'') <> '' order by mobile, created_at) c
where s.cust_id is null and coalesce(s.phone,'') <> '' and c.mobile = s.phone;