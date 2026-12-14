# Current Stock: show all locations, like Stock Search

## Goal

Anyone who can open Stocks > Current Stock sees stock from every dealer and branch,
exactly like Stock Search does today.

## Current state (checked)

- Stock Search (`sales/search`) renders the shared stock view with the company-wide
  flag, so it lists every dealer and branch.
- Stocks > Current Stock renders the same component without that flag, so the dealer /
  branch pickers and the underlying query are narrowed to the signed-in user's own
  dealer/branch scope.
- Everything else (data, permissions, database rules) is already company-wide; the only
  difference between the two pages is that one flag.

## What changes

- Current Stock is rendered company-wide: dealer and branch pickers default to
  "All dealers" / "All branches" and list every dealer and branch in the company,
  and the results, summary bar and drill-downs cover all locations.
- Access itself is unchanged: only roles that already have the Stocks permission can
  open the page; they simply are no longer limited to their own branch's stock.

## Technical notes

- `src/routes/c.$slug/stocks.current.tsx`: pass `unscoped` to `<CurrentStockView />`,
  same as `sales.search.tsx`.
- No changes to the shared component's logic, no database migration, no permission or
  RLS change.
