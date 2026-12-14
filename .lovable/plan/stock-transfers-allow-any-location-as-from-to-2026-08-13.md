# Stock transfers: allow any location as From / To

Today the New Stock Transfer form only offers the dealer and branches the signed-in user belongs to, so a manager can't transfer a vehicle to another dealer's branch.

## What changes

- In the New Stock Transfer dialog, both the **From** and **To** dealer/branch pickers list **every dealer and branch in the company**, exactly like the Stock Search filters.
- No auto-locking to the user's own dealer in this dialog; the user picks freely. When the dialog is opened from a unit page, From is still pre-filled with that unit's current dealer/branch (now just as a default that can be changed).
- Vehicle search on each line still only offers units actually held at the selected **From** location, so nothing can be transferred out of a branch that doesn't hold it.
- Everything else (list view, permissions to create/dispatch/receive, posting) stays as it is.

## Technical notes

- `DealerBranchSelect` in `src/components/app/DealerBranchFields.tsx` gains an optional `unscoped` prop, passed through to `useLocations(workspaceId, { unscoped: true })`, and the scope pre-fill `useEffect` is skipped when `unscoped` is set.
- `src/routes/c.$slug/stocks.transfers.tsx` passes `unscoped` to both the From and To `DealerBranchSelect` instances.
- The transfers list query and the unit-search query keep their existing scoping behaviour.
