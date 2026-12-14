# One customer, one stage across the sales pipeline

Today the same customer is counted again at every step — a lead stays a lead after it becomes a booking, the booking stays open after allocation, invoice and registration. Totals therefore double-count the same deal. This change makes each deal live in exactly one stage: its furthest step.

## The pipeline

```text
Lead  ->  Booking  ->  Allocation  ->  Invoice  ->  Registration
```

A deal is tracked through the links already stored in the data (booking carries its lead, allocation its booking, invoice its allocation/booking, registration its invoice). Where a link is missing (most older bookings have no lead attached), the deal is matched on the same customer record, or the same mobile number plus the same vehicle, so historic rows join up too.

Rules:
- A record is **current** only if nothing further downstream exists for that deal.
- A record with a downstream step is **moved on** — its data is kept in full, but it no longer counts as an open item at its own stage.
- Cancelled / lost records never block: a cancelled booking does not make its lead disappear.

## What changes on screen

**Stage lists (Capture Leads, Bookings, Allocations, Invoices, Registrations)**
- Each list shows only the deals currently sitting at that stage.
- A "Show moved on" switch in the toolbar brings the rest back, each marked with where it went ("Booked", "Allocated", "Invoiced", "Registered") and clickable through to that record.
- The lead Kanban follows the same rule: leads that became bookings leave the board (already the case) and now also leave the lead count.

**Counts and dashboards**
- Sales dashboard funnel and KPI tiles count unique customers per stage using the current-stage rule, so Leads + Bookings + Allocations + Invoices + Registrations adds up to total live deals with no customer counted twice.
- A single "Total customers in pipeline" tile shows the unique customer count, with the per-stage split beneath it.
- Retail / registration figures are unaffected in value; they are simply the last stage.

**Unit page**
- Once a unit is registered, the Booking Details section is hidden (the booking data stays in the record and is still reachable from the booking list) and Allocation / Invoice / Registration remain visible, since the unit itself now carries the ownership.
- Before registration the sections behave exactly as today.

**Duplicate guard**
- Creating a second booking for a customer who already has a live booking, allocation or invoice on the same vehicle asks for confirmation first, naming the existing record — same pattern already used for converting a won lead twice.

## Technical notes

- New shared helper `src/lib/pipeline-stage.ts`: given the workspace's leads, bookings, allocations, invoices and registrations, it builds deal keys (explicit link id first, then `customer_id`, then normalised mobile + variant) and returns `currentStage` per record plus `movedTo` metadata. Cancelled/lost rows are excluded from "blocks upstream" logic.
- A `usePipelineStages(workspaceId)` query hook wraps it so every page shares one computation and one cache entry.
- Page edits: `sales.leads.tsx`, `sales.bookings.tsx`, `sales.allocations.tsx`, `sales.invoices.tsx`, `sales.registrations.tsx` gain the `moved` search param + toolbar switch and filter through `transformRows`; `LeadsKanban.tsx` filters on the same helper.
- `src/lib/dashboard.queries.ts` / `sales.dashboard.tsx`: funnel and KPI counts switch to unique-customer-per-current-stage.
- `stocks.units.$unitId.tsx`: hide the Booking Details section when a registration exists for the unit.
- No schema change and no data deletion — this is a derivation layer over existing rows.
