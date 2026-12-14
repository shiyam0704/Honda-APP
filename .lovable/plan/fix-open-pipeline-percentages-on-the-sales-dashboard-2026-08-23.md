# Fix "open pipeline" percentages on the Sales Dashboard

## How it works today

The three pre-invoice cards (Allocation pending, Booking pending, Leads pending) each show
`pending ÷ open pipeline`, where:

- **pending** = journeys currently sitting at that stage with nothing later (lead backlog, booking backlog, allocation backlog).
- **open pipeline** = *all-time journeys that reached the lead stage* − *all invoice rows*.

## Why the total goes over 100%

The numerator and the denominator are counted on two different bases, so the denominator comes out too small:

- Every journey implies a lead stage even when no lead row exists, so the lead total is effectively "all journeys" (the workspace has 62 lead rows but 539 invoices — the rest are implied).
- Invoices are subtracted as **rows**, not as journeys. Four customers have two invoices each, so 539 rows are subtracted from a journey count that only contains 535 invoiced journeys — the subtraction removes 4 journeys that were never there.
- Journeys that are closed/lost still sit in the lead or booking backlog, so they stay in the numerators while the denominator keeps shrinking.

Result: open pipeline becomes a very small number (single digits), while the three backlogs together are larger — so the percentages add up past 100%.

## Changes

1. Compute the open pipeline as the actual sum of the open backlogs: `leads pending + bookings pending + allocations pending`. The three cards then always sum to exactly 100% and read as "share of the open pipeline sitting at this stage".
2. Keep subtraction-free: no more mixing invoice rows with journey counts.
3. Update the card hints to say "of open pipeline (x total)" so the denominator is visible on screen.
4. Leave Insurance/Registration pending untouched — they already divide by the invoice-row count, which is the same basis as the Retails card.

## Technical notes

- All edits are in `src/routes/c.$slug/sales.dashboard.tsx`, inside the `pend` memo (currently lines ~640-659).
- `openPipeline` becomes `backlog.leads + backlog.bookings + backlog.allocations`; `jAll` is then only needed if used elsewhere, otherwise it can be dropped.
- No query, schema, or data changes.
