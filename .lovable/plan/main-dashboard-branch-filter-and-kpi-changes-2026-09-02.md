# Main Dashboard — branch filter and KPI changes

## What changes

1. **Branch filter** next to the existing Dealer filter in the dashboard toolbar. Branch options load for the selected dealer (all branches when no dealer is picked), the choice is kept in the URL like the dealer filter, and it applies to every KPI, chart and table on the page. Role scope still wins: users limited to one dealer/branch stay locked to it.
2. **Remove "Open purchase orders"** KPI card.
3. **Add "Cancelled"** KPI card — cancelled invoices in the selected date range (by invoice date) with cancelled bookings (by booking date) shown as the card's footer figure.
4. **Add "Damaged units"** KPI card — units currently in stock whose condition is Damaged (same figure already used by the stock mix chart), with its share of in-stock units as the footer.
5. **Add "Avg manufacturing age"** KPI card — average days since manufacturing date across available units (falling back to MRN date when manufacturing date is missing), with the 90+ day count as the footer.

Everything else on the dashboard (sales, registrations, insurance, bookings, stock, leads cards and all charts) stays as it is.

## Technical notes

- `src/routes/c.$slug/dashboard.tsx`: add `branch` to the search schema, feed it through `scopedFilter`, load branch options (`locations` where `kind = 'branch'`, filtered by `parent`/dealer when a dealer is selected) and pass `branches`/`branchId`/`onBranchChange` to `DateRangeToolbar` (props already supported). Changing dealer clears the branch selection. Drop the `purchasesKpiQuery` usage, its card and now-unused imports.
- `src/lib/dashboard.queries.ts`: extend `stockKpiQuery` to also return `avgAge` (mean of `daysSince(manufacturing_date ?? mrn_date)` over available units) and `inStock`; add a `cancelledKpiQuery` that counts `sales_invoices` and `sales_bookings` with cancelled status in the range using the shared status helpers in `src/lib/record-status.ts`.
- No database or business-logic changes; document-date attribution (invoice date / booking date) is preserved.
