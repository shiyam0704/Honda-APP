# Sales menu order, stage rollback, and next-step counts

Three changes: put Customers last in the Sales menu, make cancellation/deletion push a deal back to the previous stage, and fix the "Show moved on" counts so they only describe the current list and its immediate next step.

## 1. Sales sub menu order

Sales landing tiles become: Dashboard, Stock Search, Capture Leads, Bookings, Allocation, Invoices, Insurance, Registrations, Retail Units, **Customers** (last).

## 2. Stage rollback rules

When a record is cancelled or deleted, the deal reappears at the step before it:

| Action | Result |
| --- | --- |
| Registration cancelled/deleted | Deal returns to Insurance list |
| Insurance cancelled/deleted | Deal returns to Invoices list |
| Invoice cancelled/deleted | Unit returns to Allocation list, unit status back to "allocated" (or "available" when there is no allocation) |
| Allocation cancelled/deleted | Unit back to stock as available, booking reopened in Bookings |
| Booking cancelled/deleted | Linked lead reappears in Capture Leads |

Safety guard: you cannot delete or cancel a step while a later step still exists (for example, deleting an insurance record that already has a registration). The app names the later record that must be removed first, so a deal can never skip a stage.

Deletion stays Admin-only. Cancelling stays with Manager and above where that is already the rule.

## 3. "Show moved on" counts

Today Bookings shows something like `Allocated 250 · Pending 20` — a whole-workspace tally that ignores the filters and lumps together everything downstream. Instead:

- Counts are computed from the rows currently listed (after search, dealer, branch, executive and status filters).
- The split is only "still here" vs "moved to the immediate next step". On Bookings with 25 visible rows that reads `Pending 7 · Allocated 18`.
- Rows that already jumped further (a booking that is now invoiced or registered) are not counted in the next-step number; they are shown with their own "moved to" label in the row, and appear in a third chip only when they exist (for example `· Later 3`).
- The same chip appears on every stage list, using its own next step: Capture Leads → Booked, Bookings → Allocated, Allocations → Invoiced, Invoices → Insured, Insurance → Registered. Registrations, being last, shows just the visible count.

## Technical notes

- `src/routes/c.$slug/sales.index.tsx`: reorder `TILES` so `customers` is last.
- New `src/lib/stage-rollback.ts`: one helper per stage — check downstream links, throw a readable error when a later record exists, otherwise perform the rollback writes (unit `vehicle_status`/`sub_status`/`sold_date`, allocation status back to `allocated`, booking `vehicle_unit_id` cleared, lead back to its pre-booking stage). Reuses `releaseInvoiceUnit` from `src/lib/invoice-status.ts` for the invoice case.
- `src/components/app/CrudPage.tsx`: add optional `onBeforeDelete?: (row: T) => Promise<void>` / `onAfterDelete?: (row: T) => Promise<void>`; the delete mutation resolves the row from the loaded list, runs the guard, deletes, then rolls back. Errors surface via the existing toast.
- Wire the hooks into `sales.insurance.tsx`, `sales.invoices.tsx`, `sales.bookings.tsx`, `RegistrationsList.tsx`, and the `release` mutation in `sales.allocations.tsx` (move its existing logic into the shared helper). The same rollback runs when a status is set to `cancelled`.
- `src/lib/pipeline-stage.ts` already stores the furthest stage in `movedTo`; add a small `stageOf(id)` / `movedStage(id)` accessor so a page can tell "moved to exactly the next stage" from "moved further".
- New small `StageCountChip` component (in `src/components/sales/`) taking the filtered rows, the pipeline map and this page's stage; each stage list renders it next to the "Show moved on" checkbox, replacing the current hardcoded counts in `sales.bookings.tsx`.
- Invalidate the related query keys after rollback so the earlier sub menu list refreshes immediately.

## Verification

Cancel an insurance record and confirm the invoice shows its Insurance button again; cancel an invoice and confirm the allocation reappears with the unit back in stock; deleting an insurance record that has a registration is blocked with a message. On Bookings, tick "Show moved on" and confirm the chip totals equal the number of rows on screen and change with the filters.
