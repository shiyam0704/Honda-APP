# Executives create Draft bookings only

## Rule

- Executive / Officer / Staff (own-data level): every booking they create is saved as **Draft**, and they cannot change a booking's status afterwards. They still see the status.
- Manager, General Manager, Senior Manager, Admin: unchanged — they can set Draft, Confirmed or Cancelled, and change status on the list.

## Where this shows up

- **Bookings page** — the inline status dropdown becomes read-only text for executives.
- **Add / Edit booking form** — the Status field is shown as a locked "Draft" for executives; new bookings save as Draft.
- **Book customer from a vehicle unit** — same locked Draft.
- **Convert lead to booking** — currently defaults to Confirmed; for executives it is forced to Draft and the picker is locked. Managers and above keep the Confirmed default.

Allocation stays as it is today (a booking still needs to be non-cancelled to allocate), so an executive's draft booking can still be allocated by whoever has the rights.

## Technical notes

- Use the existing `isOwnScope(scope)` from `src/lib/scope.ts` (via `useWorkspace()`), so this follows the same role mapping already used for the Executive column.
- `src/components/sales/BookingForm.tsx`: add a `lockStatus` flag on `BookingFormFields` that renders the status as a disabled select fixed to `draft`; `bookingPayload` gains a guard so a locked caller always writes `status: "draft"`.
- `src/routes/c.$slug/sales.bookings.tsx`: gate the inline status `<select>` on `canManageBookings && !isOwnScope(scope)`; pass `lockStatus` to the form.
- `src/components/stocks/unit-dialogs.tsx`: pass the same `lockStatus`.
- `src/components/sales/ConvertLeadToBookingDialog.tsx`: initial status becomes `isOwnScope ? "draft" : "confirmed"` and the Status field is disabled for executives (both the create path at line ~130 and the form field).
- Frontend-only; no database or permission-table change.

## Direct bookings also create a lead

When a booking is created without coming from a Capture Lead, the app now
creates the matching lead automatically, so lead counts include walk-in /
direct bookings and every booking traces back to an enquiry.

- Applies to: the Add booking form on the Bookings page and the "Book customer"
  dialog on a vehicle unit — any save where no lead is linked.
- The auto-created lead copies customer name, mobile, dealer, branch, executive,
  vehicle (model / variant / colour) and booking date from the booking, is set
  to the **Booking** stage, and is linked back on the booking's lead field.
- Because of the one-customer-one-stage rule, that lead shows as moved on to
  Booking — it is counted in total leads but does not double count in the
  active lead list or Kanban.

### Technical notes

- Add a helper (e.g. `ensureLeadForBooking`) in `src/components/sales/BookingForm.tsx`
  (or a small `booking-lead.ts` next to it) that runs after a booking insert when
  `lead_id` is empty: inserts into `leads` with `sales_cycle: "booking"`,
  `stage: stageForCycle("booking")` (`won`), `booking_date`, `name`, `contact`,
  `dealer_id`, `location_id`, `vehicle_variant_id`, `colour_id`,
  `vehicle_model_id` derived from the variant, `executive_employee_id` from
  `booked_by_employee_id`, `customer_id`, then updates the booking with the new
  `lead_id`.
- Call it from the Bookings page create mutation and from `unit-dialogs.tsx`.
  `ConvertLeadToBookingDialog` already has a lead, so it is untouched.
- Invalidate the lead query keys alongside `BOOKING_QUERY_KEYS` so Capture Leads
  and the dashboards refresh.
- No database change.
