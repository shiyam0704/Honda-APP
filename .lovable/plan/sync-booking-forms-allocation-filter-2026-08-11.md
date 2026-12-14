# Sync booking forms + allocation filter

## What's off today

Two different booking forms exist and they don't match:

- **Bookings page (Sales > Bookings)** — the add/edit form has booking number, date, lead link, customer name/phone, dealer/branch, customer record, sales executive, status, notes. It does **not** capture the booked vehicle (variant / colour), and after saving it only refreshes the bookings table.
- **Unit page ("Book customer" on a vehicle unit)** — same fields, but it also stores the unit's variant and colour on the booking, and it refreshes bookings, unit bookings and the allocation picker after saving.

So a booking created from the Bookings page has no vehicle on it, and editing a unit-created booking from the Bookings page keeps the vehicle but the two screens still feel different (field order, wording). There is also no way to filter bookings by whether a unit has been allocated.

## Plan

### 1. One shared booking form

Create a single booking form component used by both screens, so fields, order, validation and lead pre-fill behave identically:

- Status, Sales executive, Lead link, Customer name, Phone, Booking date, Booking number, Dealer/Branch, Customer record, Vehicle (model → variant → colour), Notes.
- Vehicle selection is editable on the Bookings page and pre-filled (from the unit) on the unit page.
- Lead pick fills customer name, phone, customer record, dealer/branch, executive and — when the lead has them — model/variant/colour.
- Saving from either place refreshes the same set of views (bookings list, unit bookings, allocatable bookings, dashboards), so both screens stay in sync immediately.

### 2. Allocation filter on the Bookings page

Add a toolbar above the bookings table with:

- **Allocation**: All / Allocated / Not allocated (a booking counts as allocated when it has an active, non-cancelled allocation).
- **Status**: All / Draft / Confirmed / Converted / Cancelled.
- **Search** by customer name, phone or booking number.
- Small counts shown next to the filter (e.g. "Allocated 24 · Pending 11") so the split is visible at a glance.

Filters live in the page URL so a filtered view can be shared or refreshed without losing state.

## Technical notes

- New `src/components/sales/BookingForm.tsx` holding the shared field set; `BookingDialog` in `src/components/stocks/unit-dialogs.tsx` and the `renderForm` of `CrudPage` in `src/routes/c.$slug/sales.bookings.tsx` both render it.
- Shared save payload helper so `vehicle_variant_id` / `colour_id` and the executive name mirror are written the same way from both paths, plus one shared invalidation list (`sales_bookings`, `bookings-for-unit`, `allocatable-bookings`, `sales_allocations`, `dashboard-counts`).
- The Bookings page already loads `sales_allocations`; reuse that map for the allocated / not-allocated filter via `CrudPage`'s existing `toolbar` and `transformRows` props — no schema change needed.
