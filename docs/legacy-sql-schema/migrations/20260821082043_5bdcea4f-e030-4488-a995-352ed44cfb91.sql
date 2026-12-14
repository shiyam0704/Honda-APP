-- Move the booking/allocation link to the valid invoice, then remove the superseded duplicate
UPDATE public.sales_invoices
SET booking_id = 'ddce4679-590a-43ad-b08b-6169136e49e0',
    allocation_id = '66931b62-68b8-46ca-b2b1-926dd368bed6',
    updated_at = now()
WHERE id = '5d7cf48e-28fd-4851-bcb0-6c8f735bea8c';

UPDATE public.sales_invoices
SET booking_id = NULL, allocation_id = NULL
WHERE id = '1d98552d-ab83-4c08-9784-11bc3c522197';

DELETE FROM public.sales_invoices WHERE id = '1d98552d-ab83-4c08-9784-11bc3c522197';

-- Keep the unit's retail details aligned with the surviving invoice
UPDATE public.vehicle_units u
SET sold_date = i.invoice_date,
    customer_name = i.customer_name,
    exe_employee_id = COALESCE(i.booked_by_employee_id, u.exe_employee_id),
    updated_at = now()
FROM public.sales_invoices i
WHERE i.id = '5d7cf48e-28fd-4851-bcb0-6c8f735bea8c' AND u.id = i.vehicle_unit_id;