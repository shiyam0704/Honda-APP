# Retail Units — sorting, stage filter, executive filter

## What changes

1. **Latest sale first**
   The list already sorts by sale date descending, but rows with a missing invoice date fall to the bottom in an unstable order. Sorting will be made explicit: newest invoice date (falling back to unit sold date) first, ties broken by invoice number so the most recent retail always appears at the top.

2. **Stage filter moved into the filter row**
   The stage selection currently sits as a separate row of chips above the filters. It becomes a dropdown ("All stages / Invoiced / Insured / Registered / Not invoiced") placed as the first control in the filter grid, keeping the counts in the option labels. The chip row is removed so the page has a single filter area.

3. **Executive filter next to Dealer / Branch**
   A new "All executives" dropdown is added directly after the Branch filter, aligned in the same grid. Its options are limited to executives belonging to the currently selected dealer/branch:
   - No dealer/branch selected: all executives who appear on retail rows.
   - Branch selected: only employees assigned to that branch.
   - Dealer selected (no branch): only employees in branches of that dealer.
   Changing dealer or branch resets the executive selection if it is no longer valid.
   Rows are filtered by the resolved executive of the sale (invoice's linked employee first, then invoice text, then unit's employee/imported name) — the same resolver already used for the Executive column.

## Technical notes

- All edits are in `src/routes/c.$slug/sales.retail.tsx`.
- Executive options come from the existing `employees` query, filtered by `location_id` against `branchesByDealer` from `useLocations`.
- Filtering matches on employee id when available, otherwise on normalised name, so imported-only executive names still filter correctly.
- Existing role scoping (executives seeing only their own rows) stays unchanged and takes precedence over the new filter.
