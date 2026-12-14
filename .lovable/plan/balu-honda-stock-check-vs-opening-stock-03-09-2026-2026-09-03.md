# Balu Honda stock check vs OPENING_STOCK 03-09-2026

## What the comparison shows

The report has 650 frames (610 received, 40 in transit). The app has 665 Balu units in stock.

- All 650 report frames exist in the app with the **same branch and the same transit/received status** — zero mismatches.
- The app carries **15 extra units** the report does not list.

### The 15 extra units

**A. 8 units already invoiced but still sitting in stock as "allocated"** (this is the real error — an invoiced bike should leave stock):

| Frame | Invoice | Invoice date |
|---|---|---|
| ME4JC85MFTG162537 | TN14BB0226V00346 | 25-Aug |
| ME4JC85MHTG183486 | TN14000226V02277 | 31-Aug |
| ME4JC94EHTG778772 | TN14000226V02193 | 25-Aug |
| ME4JC94FHTG136180 | TN14000226V02216 | 27-Aug |
| ME4JK430GTG297364 | TN14000226V02195 | 25-Aug |
| ME4JK430HTG312591 | TN14000226V02196 | 25-Aug |
| ME4KC407HTA250166 | TN14000226V02276 | 31-Aug |
| ME4KC407HTG377160 | TN14000226V02194 | 25-Aug |

**B. 2 units allocated to a customer with no invoice** — ME4JK430FTG265752 (JAYASRI P, booking cancelled) and ME4MC56ELSA010139 (MAHALAKSHMI BAI, draft booking).

**C. 5 units free in stock but absent from the report** — ME4JC85MGTD170097 (released when invoice TN14BA0226V00234 was deleted), ME4JK371JSG012491, ME4JK441GSW007049, ME4MC56EDTA012284, ME4MC56ELSA010128.

## Proposed action

1. **Group A — retire the 8 invoiced units from stock**: set status Sold, sold date = invoice date, sold location = the invoice branch, and close their linked allocation/booking records. Balu available stock drops by 8.
2. **Group B — release the stale allocation on ME4JK430FTG265752** (its booking is cancelled): back to Available, clear executive/customer stamp. Keep ME4MC56ELSA010139 allocated, since its booking is still a live draft.
3. **Group C — leave the 5 free units untouched** (they are genuine app stock the HMSI report has not picked up yet).

After this, Balu shows 656 in-stock units: 616 on the floor and 40 in transit, versus 650 on the report — the gap being the 5 report-absent units and the one live draft allocation.

## Technical notes

- Data-only changes on `vehicle_units` (`vehicle_status`, `sold_date`, `sold_location_id`, `exe_*`, `customer_name`), `sales_allocations.status` and `sales_bookings.status`. Existing audit triggers record the changes.
- No schema or code changes; verification re-runs the frame-level comparison against the report.
