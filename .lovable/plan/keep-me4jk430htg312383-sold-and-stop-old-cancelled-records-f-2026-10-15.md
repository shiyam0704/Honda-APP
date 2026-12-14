# Keep ME4JK430HTG312383 sold — and stop old cancelled records from un-selling a vehicle

## What happened to this vehicle

| Date | What happened |
|---|---|
| 12 Sep | Invoiced to JAYA PRAKASH (TN14000226V02409, exe SURESH KUMAR S) |
| 12 Sep | That invoice was cancelled — vehicle went back to stock (correct) |
| 14 Sep | Allocated and invoiced again (TN14000226V02419, exe LATHA N) — vehicle Sold (correct) |
| 25 Sep | Mohanapriya P **deleted the old, already-cancelled invoice** TN14000226V02409 |

Deleting that dead invoice ran the "return the vehicle to stock" step without checking that the vehicle had since been sold on a newer, live invoice. So the vehicle flipped back to Available, lost its sold date and executive, and has shown in stock for every executive since 25 Sep — while invoice TN14000226V02419 is still live.

## Check of all other vehicles

- **Live invoice but showing in stock:** only ME4JK430HTG312383.
- **Sold since September with no live invoice:** none.
- **Live allocation but shown as free stock:** one — ME4KC407HTG377131, an old allocation from 10-08-2026 for "Walk-in customer". It looks like a leftover test/placeholder allocation; it will be shown for you to confirm (cancel it, or mark the vehicle Allocated) rather than changed automatically.

Note on the date: the app only holds a September invoice (TN14000226V02419, MUTHULAKSHMI K, 14-09-2026) for this vehicle. If the real sale was in October, the invoice date needs correcting — please share the right date and it will be applied as part of the repair.

## Fix

1. **Only a live record can release a vehicle.** Deleting or cancelling an invoice or allocation that is already cancelled no longer touches the vehicle at all.
2. **Never release a vehicle that is still sold or allocated elsewhere.** Before putting a vehicle back in stock, the app checks for any other live invoice or allocation on the same vehicle. If one exists, the vehicle keeps its Sold / Allocated status, sold date and executive.
3. **Repair ME4JK430HTG312383.** Set back to Sold, sold date 14-09-2026, sold branch and executive LATHA N from the live invoice TN14000226V02419, so it drops out of available stock immediately.

## Technical notes

- `src/lib/invoice-status.ts`: export `unitHasLiveCommitment`; `releaseInvoiceUnit` takes the invoice status and returns early when the invoice is already cancelled/void or when another live invoice/allocation exists on the unit (ignoring this invoice).
- `src/lib/stage-rollback.ts`: `rollbackInvoice` skips the unit release and the allocation/booking/lead reopen when the deleted invoice was not live or the unit has another live invoice. `rollbackAllocation` skips the unit release when the allocation was already cancelled or the unit has another live invoice/allocation.
- Delete callers (`sales.invoices.tsx` `onAfterDelete`, `stage-cancel.ts`) pass the row's status through.
- Test: deleting a cancelled invoice on a unit that has a newer live invoice leaves the unit Sold (pure decision helper, e.g. `shouldReleaseUnit`).
- Data fix (data update, no schema change): `vehicle_units` id `f8f98920-…` → `vehicle_status`/`physical_status = 'Sold'`, `sold_date = '2026-09-14'`, `sold_location_id` = its branch, `exe_employee_id`/`exe_name` = LATHA N.
