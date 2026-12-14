# Count all non-retail floor units as Available stock

## Confirmed Balu numbers

The live Balu records currently contain:

| Stock state | Count |
| --- | ---: |
| Free floor units | 600 |
| Allocated floor units | 19 |
| In transit | 2 |
| **Available stock requested** | **619** |

The screenshot's 599 was the earlier exclusive count held by the page. More importantly, the
current calculation deliberately removes booked and allocated bikes from Available. That no
longer matches the required shop rule.

## Required rule

A bike remains **Available stock** while it is physically at the dealer or location, including
when it is booked or allocated. It leaves Available stock only when it is retailed/invoiced.
In-transit bikes remain separate until they are received.

This means the cards may intentionally overlap:

- Available stock: every received, non-retail unit on the floor (619 for BH now)
- In transit: every unit still in transit (2 for BH now)
- Bookings: booking activity/count shown separately
- Allocated stock: allocated floor units shown separately (19 for BH now)

## Changes

1. Change the main dashboard's Available stock calculation to count every received unit that
   has not been invoiced/retail, regardless of booking or allocation.
2. Continue excluding all in-transit units, even if they are booked or allocated.
3. Apply the same rule under every dealer and branch filter.
4. Make the branch-wise stock bars use the same received, non-retail rule so branch totals add
   up exactly to the Available stock card; keep In Transit as its own row/count.
5. Keep Booking and Allocated cards as separate operational counts without subtracting them
   from Available stock.
6. Ensure dashboard stock queries refresh when the page opens so an older figure such as 599
   is not retained after records change.

## Verification

- BH / All branches: Available 619 and In transit 2.
- The sum of BH branch stock bars: 619; separate In Transit row: 2.
- Repeat the reconciliation for AH and each selectable branch.
- Confirm booked and allocated floor units are included in Available, while invoiced and
  in-transit units are excluded.

## Technical notes

- Update `stockKpiQuery` and `branchStockSalesQuery` in `src/lib/dashboard.queries.ts` to share
  one received/non-retail floor-stock rule instead of using the exclusive `unitBucket()` result
  as the Available KPI.
- Preserve `unitBucket()` for screens that need mutually exclusive status groups; do not change
  stock records, sales records, schema, or the existing no-write-off rule.