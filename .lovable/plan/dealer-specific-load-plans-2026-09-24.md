# Dealer-specific Load Plans

The 202 loads already uploaded (8,256 bikes) are all saved under **BH** — that stays as-is.

## Problem today
A load reference can only exist once in the whole workspace. If AH uploads a plan containing a load number BH already has, it would **overwrite BH's load** and move it to AH.

## What changes
1. **Each dealer owns its plan** — uploads only create/update loads for the chosen dealer. The same load number can exist for BH and AH separately.
2. **Upload dialog**
   - Dealer is locked to the user's own dealer when they belong to one; admins/managers of both pick the dealer.
   - Preview shows "Uploading for: BH" clearly, plus how many loads are new vs updating for that dealer.
   - Option "Replace this dealer's plan": loads for that dealer that are no longer in the new file (and not yet received) are removed, so the plan matches the latest file. Other dealers are never touched.
3. **Load Plans page** — dealer chip on each load card; defaults to the user's dealer; "All dealers" shows a per-dealer total line.
4. **Future Stock** — already filters by dealer; add a per-dealer split when "All dealers" is chosen.

## Technical details
- Migration: drop unique `(workspace_id, number)`, add unique `(workspace_id, dealer_id, number)`.
- LoadPlanImportDialog: existing-load lookup adds `.eq("dealer_id", dealerId)`; optional replace step deletes that dealer's non-received loads missing from the file (items first); default dealer from useDealerScope, disabled select for single-dealer users.
- purchases.load-plans.tsx: dealer code badge (codes only, per project rule) and per-dealer totals.
- purchases.future-stock.tsx: dealer column/grouping when no dealer filter.
