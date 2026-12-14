# Dashboard KPI reorder and cleanup

## Goal
Simplify the main dashboard KPI row to show only the eight cards requested and in the exact order requested, removing all other KPIs and any "total units" footer text.

## What will change
1. In `src/routes/c.$slug/dashboard.tsx`:
   - Reorder the KPI cards to:
     1. Available stock
     2. In transit total
     3. Bookings
     4. Allocated stock
     5. Total sales
     6. Total insurance
     7. Total registrations
     8. Damaged units
   - Remove the following KPI cards entirely:
     - Aged 90+ days
     - New leads
     - Cancelled
     - Average manufacturing age
   - Remove the "Total units" footer from the Available stock and In transit cards.
   - Keep existing module/permission gating (`canStocks` for stock cards, `canSales` for sales cards).
   - Keep the existing data hooks/queries untouched; only the JSX layout changes.

## What will NOT change
- Dashboard charts (Branch-wise Stock vs Sales, Stock by Model, Leads funnel, Top 5 models, Stock mix, Aged stock) remain as they are.
- Data fetching logic, queries, and calculations stay the same.
- No backend or schema changes.

## Files to edit
- `src/routes/c.$slug/dashboard.tsx` (KPI card JSX block only)
