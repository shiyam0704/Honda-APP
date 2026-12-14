UPDATE public.vehicle_units u
SET booking_status = NULL, booking_date = NULL
WHERE u.booking_status IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.sales_bookings b
    WHERE b.vehicle_unit_id = u.id
      AND lower(coalesce(b.status, '')) NOT IN ('cancelled','canceled','void','voided')
  );