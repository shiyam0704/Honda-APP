# Free the bike again as soon as an allocation is cancelled

## What happens today

Cancelling an allocation is supposed to send the bike straight back to free stock. On the Allocations page the cancel action updates the allocation row, then separately updates the unit — but those unit updates are fired without checking whether they actually succeeded, so if either one fails the allocation ends up cancelled while the bike stays marked "allocated" with the old executive's name on it. A bike in that state cannot be picked in the next allocation, because the allocation screen only offers units that are not marked allocated.

Right now exactly one bike is stuck like this: frame ME4JK364FTG018342 — its only allocation was cancelled today, yet the unit still reads "allocated" and still carries executive STELLA MARY V.

## Changes

### 1. One cancel path for allocations

The Allocations page cancel and release actions run the same shared cancellation used elsewhere in the app, instead of their own copy. That path, in order: cancels the allocation, cancels the booking behind it, and returns the bike to free stock — status Available, no executive, no customer, no booking marker.

### 2. Never fail silently

Every step of the release checks its result. If the bike cannot be freed, the action reports an error instead of quietly leaving a half-cancelled allocation behind.

### 3. Treat every cancelled spelling as cancelled

The allocation screen currently hides a unit from the "free to allocate" list unless the old allocation reads exactly "cancelled". Other cancelled spellings already used in the app (canceled, void, voided) will count too, so a bike is never held hostage by an old dead record.

### 4. Clear the one stuck bike

Release ME4JK364FTG018342 back to free stock and strip the leftover executive name, so it can be allocated again. Any other unit marked allocated with no live allocation is corrected the same way; units with a live allocation, invoice, insurance or registration are untouched.

## Technical notes

- `src/routes/c.$slug/sales.allocations.tsx`: the `release` mutation calls `cancelStageRecord("allocation", row)` for the cancel branch; the delete branch keeps the delete but then runs `rollbackAllocation` and `clearUnitSaleStamp`, with `if (error) throw error` on each write.
- `src/lib/stage-rollback.ts` / `src/lib/invoice-status.ts`: add error checks on the `vehicle_units` updates in `rollbackAllocation` and `clearUnitSaleStamp`.
- `src/components/sales/AllocateUnitDialog.tsx`: the `allocations-active` query filters with `not("status","in", NOT_LIVE_STATUSES)` from `record-status.ts` instead of `neq("status","cancelled")`.
- Data fix is a targeted `UPDATE public.vehicle_units` (status back to available, `exe_employee_id`, `exe_name`, `customer_name`, `booking_status`, `booking_date` nulled) for units with no live allocation/invoice; no schema change.
