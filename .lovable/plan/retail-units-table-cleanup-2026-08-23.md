# Retail Units table cleanup

## Goal
Simplify the Retail Units table by removing redundant columns and showing compact location codes instead of full dealer/branch names.

## Changes
Update `src/routes/c.$slug/sales.retail.tsx`:

1. **Remove the "Retail date" column**
   - Drop the `{ label: "Retail date", sortKey: "date" }` header.
   - Remove the corresponding `<td>{attribution(u).date ?? "—"}</td>` cell.
   - Remove the `date` sort-key accessor from `useTableSort` (default list sort can keep using `attribution(u).date` internally).

2. **Remove the "Status" column**
   - Drop the `{ label: "Status", sortKey: "status" }` header.
   - Remove the status badge cell that renders `u.sub_status || u.vehicle_status`.
   - Remove the `status` sort-key accessor from `useTableSort`.

3. **Show dealer/branch codes only**
   - Replace `formatDealerBranch(attribution(u).dealerId, attribution(u).salesBranch, byId)` with `shortLocationLabel(attribution(u).salesBranch, byId)` (or dealer-only when no branch is present), using the existing helper from `@/components/app/DealerBranchFields`.
   - Update the "Invoiced at …" sub-line to also use `shortLocationLabel`.
   - Replace the `branch` sort accessor to sort by the short code string.
   - Update the import: remove `formatDealerBranch` and import `shortLocationLabel` instead.

## Result
The Retail Units table will display: Frame / Engine, Model / Variant / Colour, Customer, Executive, Invoice, Reg No, Stage, Dealer / Sales branch (codes only). No status column, no retail date column.
