# Short location codes on dashboards

Dashboards currently print full location names ("Balu Honda Thirukattupalli"), which crowds charts and tables. Replace them with the short location code plus the dealer code as suffix.

## Display rule

- Branch: `CODE (DEALERCODE)` — e.g. `THIRUKATTUPALLI (BH)`, `KOOTHANALLUR (AH)`
- Dealer: just the dealer code — e.g. `BH`, `AH`
- No code stored: fall back to the current full name so nothing shows blank

## Where it applies

Only dashboard surfaces (filters keep full names so they stay easy to pick):

- Sales dashboard: branch-wise chart labels, pending-registration branch column, "Invoiced at" note
- Stock dashboard: dealer-wise chart, branch-wise chart, top-10 old-stock location column ("In Transit" stays as-is)
- Main dashboard: dealer filter labels shortened to code
- Leads dashboard: any dealer/branch grouping labels

## Technical details

1. Add `shortLocationLabel(loc, byId)` to `src/components/app/DealerBranchFields.tsx`, using `parent_id` to look up the dealer code.
2. Swap `byId.get(id)?.name` for the helper in `sales.dashboard.tsx`, `stocks.dashboard.tsx`, `dashboard.tsx`, `leads.dashboard.tsx`.
3. Chart tooltips keep the same short label so hover and axis match.

Note: two branch codes are generic (`MAINLOCATION` for Balu Thanjavur, `DEFAULT LOCATION` for Akshara Mannargudi). They will render as `MAINLOCATION (BH)` / `DEFAULT LOCATION (AH)` until edited in Settings > Locations.
