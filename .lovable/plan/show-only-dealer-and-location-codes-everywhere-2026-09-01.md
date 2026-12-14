# Show only dealer and location codes everywhere

Across the whole app — lists, forms, filters, reports and dashboards — locations display as short codes instead of full names.

## Display rule

- Dealer: its code, e.g. `BH`
- Branch: its code with the dealer code in brackets, e.g. `THIRUKATTUPALLI (BH)`
- Dealer + branch shown together: `BH · THIRUKATTUPALLI`
- No code stored for a location: fall back to the full name so nothing renders blank
- "In Transit" and "Unassigned" placeholders stay as they are

## Where it changes

- Dealer/branch dropdowns everywhere (Sales, Stocks, Purchases, Employees, Customers, Leads) — options show the code only
- Tables and cards: Employees directory, Stock transfers, Aged stock, Stock search unit cards, Unit detail page, Leads details/Kanban, Customers
- Conversion dialogs (Allocation, Invoice → Insurance, Invoice → Registration) and Allocation unit picker
- Dashboards and reports already using short codes stay as-is; the rest are switched over
- Printed purchase documents keep the full dealer name (a legal/company document), unless you want codes there too

## Technical details

1. In `src/components/app/DealerBranchFields.tsx`:
   - `locationLabel` returns `code` (fallback `name`).
   - New `codeLabel(id, byId, fallback)` — reuses the existing `shortLocationLabel` logic (branch renders `CODE (DEALERCODE)`).
   - `formatDealerBranch` composes dealer/branch codes with `·`.
2. Replace direct `byId.get(id)?.name` reads with the code helper in: `stocks.units.$unitId.tsx`, `CurrentStockView.tsx`, `leads.duration.tsx`, `sales.customers.tsx`, and any remaining dropdown option builders.
3. Search/filter matching keeps matching on both name and code so typing either still finds the location.
4. No schema or business-logic changes — display only.
