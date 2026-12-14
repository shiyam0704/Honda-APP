# Fix "Booked" KPI showing 0 on the Stock Dashboard

## What's wrong

Bookings are recorded in the unit's **booking status** field (17 units currently: 13 available + 4 in transit marked `BOOKING`), but the Stock Dashboard KPI reads the **vehicle status** field instead, which never contains "booking". So the card always shows 0.

## The fix

- Count booked units from the booking-status field, falling back to vehicle status, so the KPI shows 17 for the current data.
- Keep the same dealer / branch / In-Transit filtering, so the number matches whatever selection is active.

## Technical notes

- `src/lib/stock-fields.ts`: add `isBookedUnit(u)` that checks `booking_status` (matches `book`) or `vehicle_status`; keep existing `isBooked(status)` for callers that pass a single string.
- `src/routes/c.$slug/stocks.dashboard.tsx`: include `booking_status` in the `vehicle_units` select and use `isBookedUnit` for the Booked KPI.
