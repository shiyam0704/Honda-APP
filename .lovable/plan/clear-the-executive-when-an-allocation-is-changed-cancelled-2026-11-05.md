# Clear the executive when an allocation is changed, cancelled or deleted

## What happens today
- **Deleting or cancelling an allocation:** the vehicle goes back to stock, and its executive and customer are already cleared.
- **Changing the vehicle on an allocation:** the old vehicle goes back to "Available", but it keeps the executive's name, the customer name and its sale markers. Stock screens and other executives' views then show that bike as belonging to that executive.
- **Existing data:** 30 vehicles are in stock or in transit with no live allocation or invoice, but still carry an executive or customer name left over from earlier changes.

## Changes
1. **Changing the vehicle** — the old vehicle returns to stock fully cleared: no executive, customer, booking or sold markers. It shows as free to allocate at once (or In Transit if it never reached a branch).
2. **One shared "release" step** — change, cancel and delete all use the same clean-up, so they always behave the same. Vehicles still held by a live invoice or another allocation are never released.
3. **Clean up the 30 existing vehicles** — clear the leftover executive and customer names, so they show as free stock to everyone.
4. **Refresh at once** — after any change, the stock and allocation screens update straight away.

## Technical notes
- `allocation-unit-status.ts`: new `releasedUnitFullPatch(unit)` = `releasedUnitStatusPatch` plus `sub_status, sold_date, sold_location_id, exe_employee_id, exe_name, customer_name, booking_status, booking_date` set to null. A Vitest test asserts that every one of these fields is null.
- `stage-rollback.ts` `rollbackAllocation` uses it. In `AllocateUnitDialog.tsx`, the change-vehicle branch (~line 656) uses it after a `unitHasLiveCommitment(oldUnitId, {allocationId})` check, then invalidates `STOCK_QUERY_KEYS`.
- Data fix via SQL: null the same fields on the 30 units that are available or in transit, not archived, and have no live allocation or invoice.
