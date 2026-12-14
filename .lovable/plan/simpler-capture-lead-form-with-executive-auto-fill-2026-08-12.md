# Simpler Capture Lead form with executive auto-fill

Applies to both capture-lead entry points: the Capture Lead quick dialog (used from Stock Search) and the 4-step Lead wizard under Sales → Capture Leads.

## Changes

1. **Remove fields**
   - Email field removed from both forms.
   - Source field removed from both forms.

2. **Mode of payment**
   - Options reduced to exactly: Cash, Finance, Others.
   - In the wizard this is the existing "Purchase type" (Cash / Finance) field — "Others" is added and the label reads "Mode of payment".
   - The quick dialog's longer payment list (UPI, Card, Bank transfer, Cheque, Other) drops to the same three.

3. **"Followed by" renamed to "Executive"**
   - Employee picker label becomes "Executive" everywhere on the capture-lead forms.

4. **Auto-fill from the signed-in user**
   - When the person opening the form is themselves a sales employee, the form opens pre-filled with their own name (Executive), their dealer, and their branch.
   - They can still change these if their role allows a wider view; for branch-level staff the existing scope rules keep them limited to their own dealer/branch anyway.
   - If the signed-in user has no matching employee record (e.g. an admin account), nothing is pre-filled and the fields behave as today.

## Technical notes

- New hook `useCurrentEmployee(workspaceId)` in `src/hooks/` — looks up `employees` by the signed-in user's email within the workspace and returns `{ id, name, dealer_id, location_id }`. Needed because `useWorkspace` only resolves the employee row for non-"all" scope levels.
- `src/components/sales/LeadCaptureDialog.tsx`: drop `email` and `source` state/fields and their insert payload keys, relabel the employee select to "Executive", seed `followed_by` / `dealer_id` / `location_id` from the hook when the dialog opens and those values are empty.
- `src/components/app/SalesEmployeeField.tsx`: trim `PAYMENT_MODES` to cash / finance / others; default `SalesEmployeeSelect` label to "Executive".
- `src/components/sales/LeadWizard.tsx`: remove `email` and `source` from `FormState`, `EMPTY`, `fromLead`, the payload, and step 1 / step 3 UI; extend `PURCHASE_TYPES` with "Others" and relabel to "Mode of payment"; seed `executive_employee_id`, `dealer_id`, `location_id` from the hook for new leads only (editing an existing lead keeps its stored values).
- No database changes — `leads.email` and `leads.source` columns stay in place and continue to hold values from imported/older records.
