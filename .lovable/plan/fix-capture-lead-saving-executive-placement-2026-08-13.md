# Fix Capture Lead saving + executive placement

## What's wrong
Saving a captured lead fails with "Could not find the 'value' column of 'leads'". The Capture Lead form still sends an old `value: 0` field that no longer exists on the leads record, so the whole save is rejected.

## Changes

1. Remove the leftover `value` field from the Capture Lead save payload so the lead saves cleanly.
2. Move the Executive picker so it sits right after Dealer / Branch in the form (order: Name, Contact, Stage, Mode of Payment, Dealer, Branch, Executive, Model, Variant, Colour, Notes).
3. Scope the Executive list to the selected location: when a branch is chosen, only that branch's sales employees appear; when only a dealer is chosen, that dealer's employees appear. If the selected executive no longer belongs to the newly chosen dealer/branch, the field clears itself.

## Technical notes
- `src/components/sales/LeadCaptureDialog.tsx`: drop `value: 0` from the insert payload; reorder the fields; pass `dealerId`/`branchId` into `SalesEmployeeSelect` (the component already supports scoping via `filterSalesEmployees`) and reset `followed_by` when the dealer/branch changes and the selection is no longer valid. Auto-fill of the signed-in employee stays as-is.
