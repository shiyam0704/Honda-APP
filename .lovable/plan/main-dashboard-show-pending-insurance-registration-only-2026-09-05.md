# Main Dashboard: show pending insurance / registration only

## Goal
Replace the current "Total insurance" and "Total registrations" KPI cards on the main dashboard with their pending-only counterparts. Remove the completed-count cards entirely so the dashboard only surfaces work still to be done.

## Changes

1. **Remove completed KPI cards** in `src/routes/c.$slug/dashboard.tsx`:
   - Delete the "Total insurance" card (`label="Total insurance"`, value `insDone`).
   - Delete the "Total registrations" card (`label="Total registrations"`, value `regDone`).

2. **Clean up unused derived values** in the same file:
   - Remove `regDone` and `insDone` variable declarations.
   - Keep `invoiceTotal`, `regPending`, `insPending`, and the pending-percentage values because they are used by the remaining pending cards.

3. **No query removal** at this stage:
   - The `registrationsKpiQuery` and `insuranceKpiQuery` helpers still return both `done` and `pending`; only the UI drops the `done` usage. Leaving the queries intact keeps the door open for future charts/reports without risking data regressions.

## Result
Main dashboard KPI row will show (when sales module is enabled):
- Available stock
- In transit
- Pending bookings
- Allocated stock
- Total sales
- Insurance pending
- Registration pending
- Invoices cancelled
- Total purchase
- Damaged units

## Verification
- Typecheck passes (`bunx tsgo --noEmit`).
- Dashboard route loads and the two removed cards no longer appear.
