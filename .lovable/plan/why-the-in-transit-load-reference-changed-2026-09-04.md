# Why the In Transit load reference changed

## What the data shows

- Right now **no unit is In Transit** at all. Every unit that was on the In Transit page has a received date of 04-Sep-2026, so the page is empty and its load list is gone.
- Load `2608-4T3-02329` now holds **54 units** (40 came in that load originally), while `2608-3F-04270` holds 40. So some frames are carrying a load reference from a different load than the one they arrived on.

## Confirmed cause

Every stock/transit file upload matches units by **frame number** and re-stamps the load reference from the file (`src/lib/stock-sync.ts`, "Load reference" field). There is no rule that a load reference is written once and then left alone, and no record of who changed it:

- If a later file lists an already-received frame under a different load, the app silently overwrites the old load reference.
- Receiving units does not clear or freeze the load reference, so loads get mixed as frames are re-uploaded.
- `vehicle_units` has no audit logging, so a changed load reference leaves no trace of when or by whom.

## Proposed fix

1. **Freeze the load reference once set** — an upload may fill a blank load reference, but never overwrite an existing one silently.
2. **Show it as a difference instead** — when a file disagrees with the stored load reference, list it in the upload preview / Stock Reconciliation as a change you can tick to apply, rather than applying it automatically.
3. **Only transit rows carry load data** — a row already received in the app does not get its dispatch/load fields rewritten by a later file.
4. **Track changes** — add audit logging on `vehicle_units` for load reference, branch, status and received date so any future change shows who and when.
5. **Clean the current mix-up** — after the rule is in place, re-check the loads with wrong counts (starting with `2608-4T3-02329` at 54) against the HMSI files and restore each frame to its real load reference.

## Technical notes

- `src/lib/stock-sync.ts`: change the `hmsi_load_ref` (and dispatch/MRN/manufacturing) diff so an existing value is only replaced through an explicit, ticked change.
- `src/lib/stock-recon.ts` / `uploads_.stock.tsx`: surface "Load reference differs" as its own reconciliation group.
- New trigger on `public.vehicle_units` using the existing `log_audit_event()` function, limited to the movement-relevant columns.
- Step 5 is data-only and needs the HMSI load files for the affected loads.
