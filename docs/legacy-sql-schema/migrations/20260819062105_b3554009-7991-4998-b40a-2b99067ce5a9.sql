update public.sales_allocations a
set booked_by_employee_id = b.booked_by_employee_id
from public.sales_bookings b
where b.id = a.booking_id
  and a.booked_by_employee_id is null
  and b.booked_by_employee_id is not null;