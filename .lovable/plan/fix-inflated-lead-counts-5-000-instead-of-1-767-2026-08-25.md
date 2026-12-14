# Fix inflated lead counts (5,000 instead of 1,767)

## What the data actually says

The database holds **1,767 imported enquiries in total** — 1,334 without a dealer tag (Balu) and 433 tagged AKSHARA. Every enquiry number is unique, so **no duplicate enquiries are stored**. The 5,000 on the Lead Dashboard and Lead Data list is produced while loading, not by bad data.

## Likely cause (to be confirmed first)

Both screens load enquiries through the shared paging helper, which fetches 1,000 rows at a time and keeps going until a short page comes back. If a page request returns the *same* first 1,000 rows instead of the next slice, the helper keeps appending the same rows until it hits its safety ceiling — and the ceiling used to be exactly 5,000 (5 pages x 1,000), which matches the number on screen. The published build may still carry that old ceiling.

This diagnosis is not yet proven, so step 1 is to verify it rather than assume it.

## Plan

1. **Reproduce and confirm** — load the Lead Data page against the running app, read the loaded enquiry list, and check how many rows arrive and how many of them share the same record id. This tells us definitively whether rows are being loaded repeatedly.

2. **Make repeated rows impossible** — in the shared paging helper used by every list in the app (leads, stock, invoices, allocations, registrations), track the record ids already collected, drop any row that comes back a second time, and stop paging as soon as a page adds nothing new. This fixes the whole category at once, not just the lead screens, and removes the possibility of a silently inflated total anywhere.

3. **Make the enquiry paging order stable** — page the imported-enquiry query by record id (a guaranteed unique order) and keep the newest-first sorting on screen, so slices can never overlap.

4. **Guard against duplicate imports at the source** — add a database rule that an enquiry number can exist only once per company, and make the upload update the existing enquiry instead of adding a second copy. Today's data already satisfies this rule, so nothing is deleted.

5. **Verify** — after the fix, the Lead Dashboard and Lead Data list must both read **1,767** enquiries with no filters, Akshara 433 with the Akshara dealer filter, and the stage breakup must sum to the same total.

## Out of scope for now

Balu's 1,334 enquiries still have no dealer/branch link (their division name reads "AKSHARA MOTO DREAMS" in the source file), so the dealer filter cannot separate Balu from Akshara. Per your answer this is left untouched in this change.

## Technical notes

- `src/lib/paged-query.ts`: `fetchAllRows` gains id-based de-duplication and a no-new-rows stop condition; the row ceiling stays at 20,000.
- `src/lib/lead-enquiries.query.ts`: order by `id` for paging; move the `enquiry_date desc` presentation order to the consumers (`leads.details.tsx`, `leads.dashboard.tsx`, `leads.executive.tsx` already sort/aggregate client-side).
- Migration: unique index on `lead_enquiries (workspace_id, enquiry_no)`; `leads.upload.tsx` import switched to upsert on that key.
