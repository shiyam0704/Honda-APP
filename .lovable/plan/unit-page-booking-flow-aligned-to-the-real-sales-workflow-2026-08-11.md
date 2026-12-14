# Unit page + booking flow aligned to the real sales workflow

Today the unit page creates a booking that is tied to that vehicle unit. That contradicts the workflow we already agreed: **bookings are model / variant / colour level, allocation is the step that ties one real unit to a customer.** This change fixes the booking entry form and moves unit linking to allocation.

## 1. Booking entry form (both places)

Applies to the "New booking" form on the unit page and the Bookings menu form, so they stay identical:

- **Remove the Email field.** Phone stays as the customer key.
- **Sales executive becomes a dropdown.** Replace the free-typed "Booked by" / "Primary executive" text box with a selector of active sales employees (same list used in the Lead wizard). The chosen employee is stored as a proper link on the booking, and the name is also kept as text so old records and reports keep working.
- **Add "Link lead" (optional).** Pick an existing lead; selecting it fills in customer name, mobile, customer record, dealer/branch, model/variant/colour and the executive — all still editable. The booking then shows which lead it came from.
- **Booking no longer stores a vehicle unit.** Creating a booking from the unit page pre-fills the model / variant / colour / dealer / branch of that unit but does not reserve the unit; a note in the dialog explains that unit reservation happens through allocation.

## 2. Unit page gets its own Allocation section

- New **Allocation Details** section above Invoice details, listing the allocation for this unit (number, date, customer, booking, status) or an empty state.
- **"Allocate to booking"** button opens the existing allocation dialog **locked to this unit** — you only choose the booking (searchable by customer / phone / booking number), then confirm. Unit-side prefill of frame and engine numbers is automatic.
- Guards kept from the allocations page: a unit already allocated cannot be allocated twice, and a booking that already has an active allocation asks for confirmation before a second one.
- Booking Details section on the unit page now shows bookings reached through the allocation (plus any older directly-linked bookings, so nothing disappears), with "Book customer" still available for a fresh booking.
- After saving a booking from the unit page, a follow-up prompt offers to allocate this unit to that booking straight away.

## 3. Bookings menu

- Same form changes (no email, executive dropdown, lead link).
- Table gains a **Lead** column showing the linked enquiry, next to the existing Allocation column and its "Allocate" button.

## Technical notes

- Migration: add `lead_id` (nullable, references `leads`) to `sales_bookings`, plus an index. `booked_by_employee_id` already exists and will now be written from the executive dropdown; `booked_by` keeps the display name. `vehicle_unit_id` stays on the table for historical rows but new bookings leave it null.
- `src/components/stocks/unit-dialogs.tsx` — `BookingDialog`: drop `customer_email`, drop `vehicle_unit_id` on insert, add `SalesEmployeeSelect` and a lead picker.
- `src/components/sales/AllocateUnitDialog.tsx` — accept an optional locked `unit` so the dialog can run unit-first (choose booking) as well as booking-first (choose unit).
- `src/routes/c.$slug/stocks.units.$unitId.tsx` — add the allocation section and query, wire the locked allocate dialog.
- `src/routes/c.$slug/sales.bookings.tsx` — form and column updates.
- New shared `LeadPicker` component in `src/components/sales/` reused by both booking forms.
