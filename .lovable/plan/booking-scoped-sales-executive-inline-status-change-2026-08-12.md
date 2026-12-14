# Booking: scoped sales executive + inline status change

## 1. Sales executive placement
In the New/Edit Booking form (and the unit "Book customer" dialog, which shares the same fields), move the **Sales executive** field so it sits immediately after the Dealer / Branch selectors instead of at the top of the form.

## 2. Executive list follows dealer / branch
The executive dropdown currently lists every sales-capable employee in the company. It will narrow down:

- No dealer or branch chosen: all sales employees (as today).
- Dealer chosen: only employees belonging to that dealer.
- Branch chosen: only employees assigned to that branch.

If the currently selected executive no longer fits the chosen dealer/branch, the selection is cleared so a stale name isn't saved. When a dealer/branch has no matching employees, the field shows an empty state message rather than silently listing everyone.

## 3. Change status from the Bookings list
The Status column in the Bookings list becomes an inline dropdown (Draft / Confirmed / Converted / Cancelled). Picking a value saves immediately, shows a success toast, and refreshes the list and related counters. Users without booking manage permission keep seeing plain read-only text.

## Technical notes
- `src/components/app/SalesEmployeeField.tsx`: include `dealer_id` and `location_id` in the employee query result; add optional `dealerId` / `branchId` props to `SalesEmployeeSelect` for filtering (branch takes priority over dealer).
- `src/components/sales/BookingForm.tsx`: reorder fields, pass `dealer_id` / `location_id` from form state into `SalesEmployeeSelect`, and clear `booked_by_employee_id` / `booked_by` when the dealer or branch change invalidates it.
- `src/routes/c.$slug/sales.bookings.tsx`: replace the static Status cell with a compact select that runs a `sales_bookings` update and invalidates `BOOKING_QUERY_KEYS`.
- No database changes needed — `employees` already stores `dealer_id` and `location_id`.
