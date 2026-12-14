# Dealer and branch filters across Service

Today every Service page shows only a branch, and the branch list mixes branches from all dealers. Service gets the same dealer + branch pair used in Sales and Stocks.

## What changes

A single dealer/branch filter pair appears on:

- Due list — currently has a branch box only, and its table shows just the branch
- Appointments (day plan)
- Follow-ups
- Feedback calls
- Complaints
- Customer vehicles
- Service overview cards (counts respect the chosen dealer/branch)

Behaviour:

- Choosing a dealer narrows the branch list to that dealer's branches only; changing dealer resets the branch.
- Rows are filtered by both dealer and branch.
- Location columns show `DEALER · BRANCH` codes instead of the branch code alone, matching the rest of the app.
- Staff limited to one dealer or branch have those boxes pre-set and locked, exactly like Sales and Stocks.
- Booking an appointment: the dealer is shown with the branch, and the branch choices are limited to that dealer.
- Service settings capacity rows show which dealer each branch belongs to.

No new data is stored. Complaints and appointments already carry a dealer; feedback, follow-ups and capacity get their dealer from the branch they belong to.

## Technical details

1. Add a small shared `ServiceScopeFilter` component (or reuse the `stocks.aged.tsx` pattern) built on `useLocations(wsId)` + `effectiveScope(scope)`: dealer select from `dealers`, branch select from `branchesByDealer.get(effDealer)`, locked values when `scope.level` is `dealer`/`branch`.
2. Change `useLocations(wsId, { unscoped: true })` calls in the service routes to scoped `useLocations(wsId)` so option lists respect the signed-in user's dealership.
3. Filtering per route:
   - `service.due.tsx`, `service.vehicles.tsx`, `service.appointments.tsx`, `service.complaints.tsx` — filter on `dealer_id` (where present) and `location_id`.
   - `service.followups.tsx`, `service.feedback.tsx` — rows carry only `location_id`; resolve dealer via `byId.get(location_id)?.parent_id` and compare to the selected dealer.
4. Replace `shortLocationLabel(...)` in the location columns with `formatDealerBranch(dealerId, locationId, byId)`, deriving `dealerId` from the branch parent where the row lacks one.
5. `BookAppointmentDialog.tsx` — add a dealer select above the branch select, defaulting from `vehicle.dealer_id`, and limit branch options to that dealer.
6. `service.index.tsx` overview counts use the same filter state (kept locally on that page).
7. Display only — no migration, no change to due-date, capacity or follow-up logic.
