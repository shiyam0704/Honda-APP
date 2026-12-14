# Why that allocation has no sales executive

## What the data shows

Allocation `18082026` for frame **ME4JK423GTW012048** (customer Veerammal.c) has an
empty executive field, while the booking behind it does have one (booked by
ABIRAMI P). So the name exists on the booking but was never copied to the
allocation.

Cause: when a new allocation is created, the code copies customer, phone, dealer,
branch, vehicle and frame/engine from the booking — but not `booked_by_employee_id`.
The Allocation list reads the executive only from the allocation row, so it shows
a dash.

3 of 240 allocations are affected (the rest were created by the data imports,
which do set the executive).

## Fix

1. When creating an allocation, carry the booking's executive across (fall back to
   the logged-in user's employee record when the booking has none).
2. When changing the unit on an existing allocation, keep the executive and fill it
   in if it is still empty.
3. In the Allocation list, fall back to the linked booking's executive when the
   allocation itself has none, so existing rows read correctly.
4. One-off data backfill: set the executive on the 3 allocations that are missing
   it, from their linked booking.

## Technical notes

- `src/components/sales/AllocateUnitDialog.tsx`: add
  `booked_by_employee_id: selectedBooking.booked_by_employee_id ?? currentEmployee?.id ?? null`
  to the insert payload; include `booked_by_employee_id` in the bookings select
  (`BookingLite`) and in the change-unit update when currently null.
- `src/routes/c.$slug/sales.allocations.tsx`: `execOf` resolves via the allocation's
  employee id, then via the linked booking's employee id.
- Backfill migration: `update sales_allocations a set booked_by_employee_id =
  b.booked_by_employee_id from sales_bookings b where b.id = a.booking_id and
  a.booked_by_employee_id is null and b.booked_by_employee_id is not null;`
