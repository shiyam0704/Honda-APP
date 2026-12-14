delete from public.sales_registrations r
using (
  select id, row_number() over (partition by invoice_id order by created_at, id) rn
  from public.sales_registrations where invoice_id is not null
) d
where d.id = r.id and d.rn > 1;

drop table public._aug_import;