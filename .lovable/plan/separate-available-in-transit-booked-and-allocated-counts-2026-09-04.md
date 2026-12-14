# Separate Available, In Transit, Booked and Allocated counts

Today a unit can be counted twice: an allocated or booked bike still adds to "Available", and a booked bike that is still in transit can appear in both places. This makes summary bars and dashboard tiles add up to more than the real stock.

## The counting rule (applied everywhere)

Each unit falls in exactly one bucket, in this order:

```text
1. In Transit   - status is in transit (even if booked or allocated)
                  stays In Transit until it is received
2. Allocated    - received and allocated to a customer
3. Booked       - received and has a live (draft/confirmed) booking
4. Available    - received, free stock
```

Total stock = Available + In Transit + Allocated + Booked, with no overlap.
Booking count and allocation count are shown as their own figures and are never
added into Available or In Transit.

## Where this changes

1. **Stock Search / Current Stock** (`src/components/stocks/CurrentStockView.tsx`)
   - Summary bar: Available, In Transit, Booked, Allocated as four separate figures plus a true total.
   - Model / variant / colour tiles and list rows: same four columns, no double counting; total column becomes the sum of the four.
   - Booked no longer counted for units that are in transit or allocated; in-transit booked units stay in the In Transit figure.

2. **Stock Dashboard** (`src/routes/c.$slug/stocks.dashboard.tsx`)
   - "Available units" tile counts only free floor stock; separate Booked and Allocated tiles; In Transit unchanged.
   - Charts keep using received floor stock (available + booked + allocated), transit only under the transit branch view.

3. **Main Dashboard** (`src/lib/dashboard.queries.ts`, `src/routes/c.$slug/dashboard.tsx`)
   - `stockKpiQuery` returns `available` (free only), `booked`, `allocated`, `transit` as disjoint counts.
   - Stock KPI cards show Available, In Transit, Booked, Allocated separately; the aged/share percentages are computed against received floor stock so they cannot exceed 100%.

## Technical notes

- Add a single `unitBucket(unit)` helper in `src/lib/stock-fields.ts` returning `transit | allocated | booked | available | out`, and use it in all three surfaces so the classification lives in one place.
- Keep `isAvailable`/`isInTransit` as they are for other callers; the new helper layers on top.
- Booking detection keeps the existing rule: only draft/confirmed bookings count (`isActiveBookedUnit`) plus live booking rows already joined in the stock view.
- Data only display/counting change - no schema or migration work.
