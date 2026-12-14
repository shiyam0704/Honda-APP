# Employees: search, filters and inactive-at-bottom

Adds a filter bar to the **Employees (Staff directory)** page and always pushes inactive employees to the end of the list.

## Filter bar

Sits above the table, in the app's standard order:

- **Search** — matches name, designation, email or phone as you type
- **All dealers** — one dealer or all
- **All branches** — branches of the chosen dealer (resets when the dealer changes)
- **All departments**
- **Status** — Active only / Inactive only / All (default: All)

A small count line shows "Showing X of Y employees" and a Clear button appears once any filter is set. When filters match nothing, an inline "No employees match these filters" message replaces the rows.

## Ordering

Active employees first, inactive last; within each group, sorted by name (A–Z). Inactive rows are visually dimmed with an "Inactive" badge so they read as archived rather than missing.

## Technical notes

- `src/components/app/CrudPage.tsx` gains two optional props: `toolbar?: ReactNode` (rendered above the table) and `transformRows?: (rows: T[]) => T[]` (applied to the fetched rows before rendering, used for filtering + sorting). Existing pages are unaffected since both are optional. The empty-state branch keys off the unfiltered row count so the "No employees yet" state stays correct.
- `src/routes/c.$slug/employees.basic.tsx` holds the filter state (search, dealer, branch, department, status) in local `useState`, builds the toolbar with the existing select styling used on the stock/sales dashboards, and passes a memoised `transformRows`. Dealer/branch options come from the existing `useLocations(wsId)` hook; department options from the existing `emp-lookups` query.
- Sorting uses the existing `active` column on `employees`; no schema or query changes.
- Responsive: filters wrap and go full width on mobile.
