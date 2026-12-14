# Retail count mismatch + sales-branch attribution

## What I found (confirmed in the data)

For AKSHARA Honda, August has **46 sales invoices**, each linked to a distinct vehicle unit — so the Sales Dashboard KPI of 46 is correct.

One of those units sits under the wrong dealer:

- Frame `ME4JK423GTW012061`, invoice `TN60000126V00763`, invoiced 10 Aug by Akshara
- The unit record's dealer is **Balu Honda** (branch: Balu Honda Thanjavur), status Sold / Retail

The Retail page lists **vehicle units** filtered by the unit's own dealer/branch, so this unit falls under Balu instead of Akshara — hence 45.

All 46 Akshara invoices already carry a sales executive (`booked_by_employee_id`), so executive-based branch attribution is possible today.

## Plan

### 1. Fix the 46 vs 45 mismatch
- Scope the Retail page's sold units by their linked invoice's dealer/branch and invoice date instead of the unit's own dealer/sold date, falling back to unit fields when there is no invoice. Dashboard and Retail list then always agree.
- Correct unit `ME4JK423GTW012061` to AKSHARA Honda.
- On invoice creation/conversion, stamp the unit's dealer from the invoice so this can't drift again.

### 2. Branch = sales executive's branch (not the invoicing branch)
Invoices are usually raised at the main branch while the sale happens at a branch, so branch reporting should follow the executive.

- Introduce a single "sales branch" rule: the branch of the invoice's sales executive; if the executive has no branch, fall back to the invoice branch, then the unit branch.
- Apply it to the Sales Dashboard: **Branch-wise retail** chart, the branch filter, and the branch column in the pending-registration list all use the sales branch.
- Apply the same rule to the Retail Units list branch column/filter so both screens read the same.
- Show the invoicing branch as secondary text where the two differ, so nothing is hidden.

### 3. Store sold branch on the unit record
- Add a dedicated **sold branch** field on vehicle units, populated from the sales executive's branch at the time of invoicing (falling back to the invoice branch).
- Backfill it for all existing sold/invoiced units from their invoice's executive.
- Show it on the unit detail page under retail details, separate from the current stock location.
- Keep it maintained on invoice create, edit, and conversion flows; changing the executive updates the sold branch.

## Technical notes

- New nullable column `sold_location_id` (FK to `locations`) on `vehicle_units`, plus a one-off backfill from `sales_invoices` → `employees.location_id`.
- Shared helper (e.g. `salesBranchOf(invoice, empById)`) used by `sales.dashboard.tsx`, `sales.retail.tsx`, and the unit page so the rule lives in one place.
- Dashboard already loads `employees`; add `location_id`/`dealer_id` to that select and replace `i.location_id` in branch grouping and scope filtering with the resolved sales branch.
- Retail page: join `sales_invoices` by `vehicle_unit_id`, prefer invoice dealer + resolved sales branch + `invoice_date` for scoping and display.
