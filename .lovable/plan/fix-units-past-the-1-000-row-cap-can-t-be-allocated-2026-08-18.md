# Fix: units past the 1,000-row cap can't be allocated

Frame **ME4JK430HTG312323** is in the database, at Akshara Honda, status Available, not sold and not allocated. It still doesn't appear in the Allocate dialog, and allocating it from the unit page fails.

## Cause (verified)

The backend returns at most 1,000 rows per request and silently drops the rest. The allocation dialog asks for units with a plain `limit(4000)`, so it only ever receives the first 1,000 units sorted by frame number. That workspace has 1,211 units; this frame sits at position **1,033** — just past the cut-off. Every unit from position 1,001 onward is invisible to allocation, and on the unit page the dialog can't find the locked unit in that truncated list, so allocation is blocked there too.

The project already has a paging helper (`fetchAllRows`) used on dashboards and stock pages; the allocation path never adopted it.

## Fix

1. **Allocate dialog** — load the unit list through the paging helper so all units come back, not the first 1,000. Same for the active-allocations and bookings lists it reads.
2. **Unit page allocation** — when the dialog is opened locked to a unit, fetch that unit directly by id instead of relying on it being present in the list, so it always works regardless of list size.
3. **Sweep the same bug elsewhere** — apply paging to the other unpaged/over-cap reads on large tables so no record silently disappears:
   - Allocations list page and Bookings list page
   - Customer picker and Lead picker
   - Purchases → In Transit unit list
   - Unit page's own unit/booking lookups
   - My Dashboard queries using `limit(2000)`
4. Add a short comment at each converted call pointing at the 1,000-row cap so future queries don't reintroduce it.

No database or schema change is needed — the data is correct; only the reads were truncated.

## Verification

After the change: search the frame in the Allocate dialog and confirm it appears and can be allocated; open the unit page for that frame and confirm "Allocate to booking" works; confirm the unit count shown in stock views matches the full workspace count.
