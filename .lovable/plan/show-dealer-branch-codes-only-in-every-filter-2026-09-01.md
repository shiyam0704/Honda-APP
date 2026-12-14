# Show dealer/branch codes only in every filter

Most filters already use the shared code label helper, but a set of screens still print the full dealer/branch name (or "Name (CODE)"), which is where the repeated dealer name shows up.

## What changes

Every dealer and branch dropdown across the app shows the code only (for example `BH`, `THIRUKATTUPALLI`), matching the rest of the app. No filtering behaviour changes — only the text shown in the option list.

Screens still showing full names, to be switched to codes:

- Dashboard toolbar (dealer + branch) used by all dashboards
- Stock Search / Current Stock dealer + branch filters
- Bookings, Leads list, Lead Dashboard, Lead Details, Lead Duration, Executive Performance filters
- Employee Directory dealer filter
- Purchases index dealer filter (verify and align)
- Branch pickers on the unit detail page and the stock receive dialog, which currently render "Name (CODE)"

Where a location has no code stored, it falls back to its name so nothing goes blank.

## Technical notes

- Replace `d.name` / `b.name` option labels with `locationLabel(...)` from `@/components/app/DealerBranchFields`.
- Files: `src/components/dashboard/DateRangeToolbar.tsx`, `src/components/stocks/CurrentStockView.tsx`, `src/routes/c.$slug/sales.bookings.tsx`, `sales.leads.tsx`, `leads.dashboard.tsx`, `leads.details.tsx`, `leads.duration.tsx`, `leads.executive.tsx`, `employees.basic.tsx`, `purchases.index.tsx`, `stocks.units.$unitId.tsx`, plus the receive-units branch select in `CurrentStockView.tsx`.
