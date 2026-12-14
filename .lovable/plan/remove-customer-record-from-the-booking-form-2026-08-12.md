# Remove "Customer record" from the booking form

The New Booking and Edit Booking forms currently show a "Customer record" dropdown that lists every customer in the workspace. It is not needed — the booking already captures customer name and phone, and can be linked from a lead.

## Change

- Remove the "Customer record" selector from the shared booking field set, so it disappears from both the Bookings page form and the "Book customer" dialog on a vehicle unit.
- Keep the underlying customer link itself intact: when a booking is created from a lead, the lead's customer is still attached silently in the background, and existing bookings keep their link.
- No change to any other field, to the bookings list, or to allocation/invoice flows.

## Technical notes

- `src/components/sales/BookingForm.tsx`: drop the `CustomerSelect` render and its import. Leave `customer_id` in `bookingFormInitial` and `bookingPayload` so lead-prefill and existing values are preserved.
- `src/components/sales/CustomerField.tsx` stays in place (still used elsewhere).
