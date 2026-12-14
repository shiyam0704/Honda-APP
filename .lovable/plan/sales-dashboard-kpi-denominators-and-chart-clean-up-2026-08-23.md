# Sales Dashboard — KPI denominators and chart clean-up

## What the checks found

- **"Unassigned" in Branch-wise retail**: exactly one invoice has no branch set — `TN14000226V02154` (RAVICHANDRAN RAGUNATHAN, 22 Aug 2026). Its executive is the employee record "AJMAL IMRAN ." (trailing dot), which is a duplicate of "AJMAL IMRAN" and has no branch of its own, so there is nothing to fall back to.
- **Purchase type mix**: the table holds mixed casing — `Finance` 319, `finance` 4, `Cash` 214, `cash` 2, plus 1 null and 1 empty. The chart groups on the raw text, so each casing becomes its own slice.
- **539 vs 535**: 539 is the number of invoice rows; 535 is the number of customer journeys that reached the invoice stage. Four customers have two invoices each, so those pairs collapse into one journey. Retails will now always be the invoice-row count (539).

## Changes

1. **Purchase type mix** — normalise the label (trim + title-case) so `finance`/`Finance` and `cash`/`Cash` merge into one slice each; blank/null stays "Not set". The credit-status chart already compares case-insensitively and is unaffected.
2. **Branch-wise retail** — credit the retail to the executive's branch first, then the invoice branch (the same rule already used elsewhere for sales branch reporting). For `TN14000226V02154` also set the branch on the record: give the "AJMAL IMRAN ." employee the same branch as "AJMAL IMRAN" (MAINLOCATION) so the invoice resolves, which removes the "Unassigned" bar.
3. **Retails (invoices) card** — value is the count of invoices in the period (invoice rows, not journeys), and the delta becomes the booking-to-retail conversion for the period (retails ÷ bookings in range).
4. **Allocation / Booking / Leads pending cards** — show the plain pending count only (e.g. `10`, not `10 / 545`). The percentage moves to the hint and is calculated against the open pipeline: `pending ÷ (total leads − total retails)`, using all-time totals.
5. **Registration and Insurance pending cards** — show the plain count only (e.g. `122`). Percentage in the hint, against the all-time invoice count (539), which is the same basis the Retails card uses.

## Technical notes

- All edits are in `src/routes/c.$slug/sales.dashboard.tsx`; one data update for the employee branch.
- Retails and all invoice denominators switch from `stageCount(..., 'invoice', ...)` to counting invoice rows (`cur.invoices.length`, `scoped.invoices.length`), so the funnel's invoice step and the KPI stay on the same 539 basis.
- `pend` percentages: pre-invoice stages divide by `Math.max(0, jAll.lead - scoped.invoices.length)`; post-invoice stages divide by `scoped.invoices.length`. Guard against a zero denominator.
- `byBranch` groups on `salesBranchOf(invoice, empBranchById)` (from `src/lib/sales-branch.ts`) instead of `location_id` alone; the label stays `shortLocationLabel`.
- `byPurchaseType` normalises with a small helper (`trim`, lowercase, then capitalise first letter) before the `Map` grouping.
- No schema or query-shape changes.

