# Available stock = all physical stock (one rule everywhere)

## The rule

A bike counts as **Available stock** as long as it is physically standing at a dealer/branch and
has not been retailed (invoiced/sold). That includes bikes that are booked, allocated, or
damaged. Bookings and allocations are sales activity and never reduce Available stock.

Only two things leave Available stock:

- **In Transit** bikes (not yet received) — shown as their own separate figure.
- **Retailed / invoiced** bikes — gone from stock.

Booking count, Allocated count and Damaged count remain visible, but purely as separate
activity/condition figures shown alongside — never subtracted.

## Where it changes

1. **Stock Search / Current Stock** — model, variant and colour tiles, the list rows and the
   summary bar: the Available figure becomes every received non-retailed unit (free + booked +
   allocated + damaged). Booked and Allocated stay as their own columns/figures next to it,
   In Transit stays separate.
2. **Stock Dashboard** — the Available units tile and the availability/ageing panels use the
   same all-physical-stock figure; Booked, Allocated, Damaged and In Transit tiles stay as
   separate counts.
3. **Main Dashboard** — already counts this way; it will be re-checked against the same shared
   rule so all three screens report identical numbers.

## Condition defaults to Good

- Any unit with no condition recorded is treated and displayed as **Good** (unit page, stock
  cards, allocation picker, exports) instead of "Condition not set".
- Damaged only appears when someone explicitly marks it damaged with a damage note.
- The Good/Damaged counts on the stock dashboard follow the same rule: everything not marked
  Damaged counts as Good.

## Technical notes

- Add `isFloorStock(unit)` to `src/lib/stock-fields.ts`: not sold/retailed and not in transit.
  Keep `unitBucket()` for the exclusive Booked/Allocated overlays.
- Use it for the Available tallies in `src/components/stocks/CurrentStockView.tsx`
  (model/variant/colour tiles, list rows, `totals`), `src/routes/c.$slug/stocks.dashboard.tsx`
  (`kpis`, ageing/demand panels) and confirm `stockKpiQuery` /
  `branchStockSalesQuery` in `src/lib/dashboard.queries.ts` match.
- Add `conditionOf(u) = u.condition_status === 'Damaged' ? 'Damaged' : 'Good'` and use it at all
  condition display/count sites.
- Display/counting only: no schema changes, no data writes, no write-offs.

## Verification

For each dealer and branch: Available (all physical) + In Transit = total in-stock units, and
Booked / Allocated / Damaged never make the totals disagree between Stock Search, Stock
Dashboard and Main Dashboard.
