# Aged Stock: vehicles only, manufacturing age first

## What changes

1. **Remove the Products view** from Aged Stock Analysis. The page becomes vehicle-units only:
   - Drop the Vehicles/Products toggle.
   - Drop the product stock table, product name lookup, and the on-hand stock query.
2. **Reorder and re-default the age basis** to: Manufacturing age (default) → Dispatch age → MRN age.
   - Buckets, KPI cards, dealer/branch filters and the units table stay as they are.
   - Subtitle text updates to match the selected basis (already dynamic).

## Technical notes

File: `src/routes/c.$slug/stocks.aged.tsx`
- `AGE_BASIS` array reordered to `manufacturing`, `dispatch`, `mrn`; `useState<AgeBasis>("manufacturing")`.
- Remove `mode` state, the `stocks` and `prods` queries, `productRows`, `productList`, and the product table branch; `scoped`/`summary` read `unitRows` directly (count = units).
- Units missing a manufacturing date keep the existing fallback to MRN age so nothing disappears from the buckets.
