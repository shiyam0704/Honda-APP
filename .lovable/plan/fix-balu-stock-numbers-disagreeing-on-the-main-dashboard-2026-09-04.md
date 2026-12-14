# Fix Balu stock numbers disagreeing on the main dashboard

## What's happening

For Balu Honda the live bikes (excluding sold/written off) are:

- 597 free on the floor
- 3 booked
- 19 allocated to customers
- 2 in transit
- Total 621 (6 of the floor bikes are marked damaged)

The dashboard's "Available" tile correctly shows only the free bikes (599-ish, 597 today),
but the small status chart next to it labels bikes by their raw saved status, so booked and
allocated bikes get lumped into "Available" there, and damaged bikes are pulled out of the
chart into their own slice. That makes the chart total look like a different number from the
tile. Akshara looks fine only because it currently has no booked, allocated or damaged bikes.

## The fix

1. Make the status chart use the same four exclusive groups as the tiles: Available,
   Booked, Allocated, In Transit. No bike appears in two groups.
2. Stop removing damaged bikes from the chart. Damaged stays a separate count shown as its
   own tile/label, so the chart slices always add up to the total in-stock number.
3. Show that total on the chart so Available + Booked + Allocated + In Transit is visibly
   equal to it.

After this, the tiles and the chart will always reconcile for every dealer.

## Technical notes

- `src/lib/dashboard.queries.ts` → `stockKpiQuery`: build `statusMix` from `unitBucket(r)`
  instead of `r.vehicle_status`, and count `damaged` without excluding those units from the mix.
- `src/routes/c.$slug/dashboard.tsx`: relabel the mix slices (Available / Booked / Allocated /
  In Transit) and show the in-stock total on the card.
- No schema, data or write-off changes.
