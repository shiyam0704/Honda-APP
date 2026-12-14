# Full workflow audit — what's broken and how to fix it

I went through stock counting, the sales pipeline, dashboards and the cancel/rollback paths, and
checked the findings against the live data. Here is what is wrong, with your cancellation rules
folded in.

## Cancellation rules (as you specified)

| Cancel | What happens |
| --- | --- |
| Booking | Nothing to the bike — the booking is just marked cancelled |
| Allocation | The linked booking is cancelled too; the bike is released back to free stock and the executive name is cleared |
| Invoice | Insurance, registration, allocation and booking are all cancelled; the bike is released to free stock and the executive name is cleared |
| Insurance | Only the insurance is cancelled — the invoice stays live |
| Registration | Only the registration is cancelled |

Today allocation cancel does not touch the booking, invoice cancel puts the bike back to
"allocated" instead of free, and neither clears the executive name reliably. All three change.

## Confirmed problems

### 1. Cancelling can free a bike that is still invoiced
Deleting is blocked when a later stage is still live, but cancelling is not. Cancel an allocation
that already has an invoice and the bike goes back to stock while the invoice still says sold.

**Fix:** before cancelling an allocation, refuse if a live invoice exists ("Cancel the invoice
first"). Invoice cancel is the one that cascades everything downward and upward.

### 2. 130 bikes still carry a stale booking flag
When a booking is cancelled, converted or rolled back, the booking marker on the bike itself is
never cleared, so "Booked" counts differ by screen.

**Fix:** clear the booking marker on every cancel/rollback path, and clean up the 130 existing
units in one corrective update.

### 3. An allocated bike is still counted as booked
Once a bike is allocated it should drop out of the booking count everywhere.

**Fix:** allocation wins over booking in the counting rule, and allocating clears the booking
marker on the bike.

### 4. Two different "Available" numbers on the same dashboard page
The Available tile and Branch-wise chart count every non-transit, non-retailed bike; the
**Stock by Model** chart on the same page uses an older rule that drops booked bikes.

**Fix:** point Stock by Model at the same shared rule.

### 5. Aged Stock can keep counting sold bikes
Aged Stock excludes a bike only if its status is literally "sold", unlike every other stock screen
which also treats invoiced / delivered / retailed as gone. No such bikes today — a trap waiting.

**Fix:** use the shared "has left stock" rule there too.

### 6. Reports can silently stop at 1,000 rows
Total sales, Bookings, Leads, Purchases and the sales side of the Branch-wise chart read data
without paging. Above 1,000 records in the period the numbers quietly go low. Invoices are at 831
today — close.

**Fix:** route those reads through the existing paging helper.

### 7. "Voided" is treated inconsistently
Dashboards treat a voided record as dead; the stage/cancel logic still treats it as live.

**Fix:** one shared cancelled/void check everywhere.

### 8. Stock age differs between Aged Stock and the Stock Dashboard
With no manufacturing/dispatch date the two pages fall back to different dates, so the same bike
lands in different age buckets.

**Fix:** one shared age rule with one fallback order.

### 9. Branch credit for sales — settled
Sales stay credited to the sales executive's branch, as you asked. I will apply that same rule to
the Main Dashboard's branch-wise sales so both pages match instead of disagreeing.

## Also noticed
The old Assistant menu entry still exists in the navigation even though the assistant was removed.
I will remove the leftover entry unless you want it kept.

## Technical notes
- `src/lib/stage-cancel.ts`: booking branch no longer calls `rollbackBooking`'s unit reset;
  allocation branch cancels the linked `sales_bookings` row and releases the unit to
  `available` + clears `exe_employee_id`/`exe_name`; invoice branch additionally cancels the
  allocation and booking and releases the unit to `available` (not `allocated`).
- `src/lib/invoice-status.ts` `releaseInvoiceUnit`: always release to `available`, clear
  `sold_date`, `sold_location_id`, executive and booking stamp.
- `src/lib/stage-rollback.ts`: clear `booking_status`/`booking_date` on every path; add a live
  invoice guard used by the allocation cancel.
- `src/lib/stock-fields.ts`: allocation already outranks booking in `unitBucket()`; make
  `isBookedUnit` ignore units whose status is allocated/sold so booking counts agree everywhere.
- `src/lib/dashboard.queries.ts`: `stockByModelQuery` → `isFloorStock()` + invoiced-unit net;
  wrap `salesKpiQuery`, `leadsKpiQuery`, `bookingsKpiQuery`, `purchasesKpiQuery`,
  `topModelsQuery` bookings and `branchStockSalesQuery`'s invoice read in `fetchAllRows`;
  branch-wise sales grouped by `salesBranchOf()` (executive branch).
- `src/routes/c.$slug/stocks.aged.tsx`: replace the raw `!== "sold"` test with `isSold()`.
- Single `isCancelled` from `src/lib/record-status.ts` used by `pipeline-stage.ts`,
  `sales-dashboard.ts`, `stage-cancel.ts`, `stage-rollback.ts` (adds `voided`).
- Shared `unitAge(basis, unit)` used by `stocks.aged.tsx` and `stocks.dashboard.tsx`.
- No write-offs; the only data change is clearing the stale booking markers.

## Verification
Available + In Transit reconciles across Stock Search, Stock Dashboard and Main Dashboard for every
dealer and branch; Booked matches the live bookings list and excludes allocated bikes; cancelling
an allocation cancels its booking and frees the bike with no executive name; cancelling an invoice
cancels insurance, registration, allocation and booking; cancelling insurance leaves the invoice
live.
