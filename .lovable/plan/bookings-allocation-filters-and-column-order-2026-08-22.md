# Bookings & Allocation: filters and column order

No date filters anywhere — dropped from this plan.

## Bookings page

Add the same cascading filters used on Capture Leads, in this order:
Search · All Dealers · All Branches · Executive · Status · Allocation.
- Branch list narrows to the selected dealer; executive list narrows to the selected branch.
- Filters respect the user's scope (executives see only their own records; managers see their dealer/branch).

Column order becomes:
Date | Number | Vehicle | Customer | Executive | Status | Allocation | Actions
- Executive column stays hidden for own-scope users (unchanged behaviour).
- Customer cell keeps name + tap-to-call phone.

## Allocation page

Filters stay as they are (Search, Dealers, Branches, Status) plus an Executive filter aligned to the selected branch, matching Bookings.

Column order becomes:
Date | Vehicle | Frame no. | Engine no. | Customer | Executive | Status | Actions
- Customer cell shows only name + phone; the allocation number/date and status chip move out of it.
- Status becomes its own sortable column with the existing colour chip.

## Technical notes

- Bookings: extend the existing `searchSchema` URL params with `dealer`, `branch`, `exec`; reuse `scopedFilter`/`scopeRows` from `src/lib/scope.ts` and `useSalesEmployees` for the executive list, same as `sales.leads.tsx`.
- Allocation: add `exec` local state and an executive `<select>` filtered by the effective branch; reorder `DataTable` columns and matching `<td>`s, add `status` to `useTableSort` keys.
