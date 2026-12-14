# Convert lead to booking: proper "Booked by" picker, no Email

The "Convert lead to booking" dialog still uses a free-typed **Booked by** box and asks for an **Email**, unlike the main booking form which already uses a scoped employee dropdown.

## Changes

1. **Booked by becomes an employee dropdown** — same selector used in the New/Edit Booking form, listing sales employees and narrowed by the dealer / branch chosen on the form (branch wins over dealer). If the selected employee no longer fits after changing dealer/branch, the selection clears.
2. **Default to the signed-in employee** — when the person filling the form is themselves an employee, their name is pre-selected. If the lead already carries an executive, that one is used instead. Executive-level users stay locked to their own name (existing behaviour of the selector).
3. **Remove the Email field** from the dialog; phone stays as the customer key and no email is saved on the booking.

## Technical notes

- `src/components/sales/ConvertLeadToBookingDialog.tsx`:
  - Drop `customer_email` from state, the form, and the insert payload.
  - Replace the `TextField label="Booked by"` with `SalesEmployeeSelect` (from `@/components/app/SalesEmployeeField`), passing `dealerId`/`branchId` from form state; store `booked_by_employee_id` plus the display name in `booked_by`.
  - Prefill on open: lead's executive employee if present, else `useCurrentEmployee(workspaceId)`; clear the selection via `filterSalesEmployees` when dealer/branch changes make it invalid.
- No database changes — `sales_bookings.booked_by_employee_id` already exists.
