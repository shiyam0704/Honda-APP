# Balu Honda shows 387 retails instead of 386

## What I found

The August report (MAIN SHEET) has exactly **386 invoice rows**, but Balu Honda has **387 August invoices** in the app.

The extra one is a **duplicate for the same vehicle**:

- Frame `ME4JK364GTG053525`
- `TN14000226V01947` — 11-Aug, customer "SOBUGA ANBAZHAN" — **not present in the latest report**
- `TN14000226V01959` — 12-Aug, customer "SOBIGA ANBAZHAN" — present in the report

So the 11-Aug invoice was cancelled/re-issued at the dealer end, but it was loaded into the app during an earlier sync and never removed. Every other August invoice is unique (386 distinct units, no invoices without a unit).

The stale invoice came from an app booking → allocation → invoice chain (it still links a booking and an allocation), and it has no insurance or registration attached.

## Fix

1. Remove the stale invoice `TN14000226V01947` so frame `ME4JK364GTG053525` keeps only the correct 12-Aug invoice `TN14000226V01959`. Balu Honda August retails then read **386**.
2. Detach the linked allocation and booking from the removed invoice so they aren't left pointing at a deleted record — the booking/allocation for that customer stays, now attributed to the valid invoice instead.
3. Re-check that the unit's sold date, customer and executive on `ME4JK364GTG053525` match the surviving invoice.
4. Add a guard against this recurring: during a sales sync, when a frame already has an August invoice whose number is **not** in the uploaded report, that older invoice is treated as superseded and removed instead of leaving two invoices on one unit.
5. Report the final counts (invoices, sold units) for Balu Honda after the cleanup.

## Technical details

- Delete `sales_invoices` id `1d98552d-ab83-4c08-9784-11bc3c522197`; first null out `sales_invoices.allocation_id`/`booking_id` references and confirm no `sales_insurances` / `sales_registrations` rows point to it (currently none).
- Duplicate check used: `count(*) = 387` vs `count(distinct vehicle_unit_id) = 386` for Balu Honda invoices in August.
- Data-only change; no schema or UI changes needed for the count itself.
