# Redesign My Dashboard for executives

A compact, dense personal report that answers two things in the first screen: **how am I doing versus the team**, and **what must I do today**. It combines the imported lead-app enquiries with the in-app sales pipeline (booking → allocation → invoice → insurance → registration) for the signed-in employee.

## Layout (top to bottom)

```text
+------------------------------------------------------------------+
| My Dashboard — <name> · <branch>            [date range presets]  |
+------------------------------------------------------------------+
| SCOREBOARD strip                                                   |
| Retails 12 | Rank 3 of 9 | Conversion 8.4% (team 6.1%) | Enq 143  |
| Booked 18 | Pending actions 27 | Avg enq→inv 11d                   |
+------------------------------------------------------------------+
| ACTION LIST (left, 2/3)              | MY STANDING (right, 1/3)    |
| tabbed dense rows:                   | mini table of branch peers  |
|  Overdue follow-up (n)               | rank, name, retails, conv%  |
|  Untouched 7+ days (n)               | my row highlighted          |
|  Booking not allocated (n)           |                             |
|  Allocated not invoiced (n)          | Stage breakup: 5 tiny tiles |
|  Invoice → insurance pending (n)     | Enquiry/Quote/Book/Inv/Lost |
|  Insurance → registration pending(n) |                             |
|  each row: customer · vehicle · age  |                             |
|  days · call button · open link      |                             |
+------------------------------------------------------------------+
| MY MONTH — dense table: enquiries, quotations, bookings,          |
| allocations, invoices, insurance, registrations, with this period |
| vs previous period and % change (one row per metric)              |
+------------------------------------------------------------------+
| Recent activity (compact rows, unchanged behaviour)               |
+------------------------------------------------------------------+
```

Charts are reduced to a single small trend sparkline area inside the scoreboard; the current four large chart cards go away in favour of numbers and tables, per the compact/dense choice.

## What each number means

- **Retails** — invoices in the period owned by the employee.
- **Rank** — position among executives in the same branch by retails, then conversion.
- **Conversion** — retails ÷ (imported enquiries credited to the executive in the period), shown against the branch average.
- **Pending actions** — total rows in the action list; each bucket is derived from the existing one-customer-one-stage pipeline logic so a deal never appears in two buckets.
- **Ageing** — days since the record's own date, so the oldest pending items sort to the top.

## Data sources

- Personal sales records already fetched by the personal dashboard query, owner-scoped server-side.
- Imported lead-app enquiries matched to the employee by staff id, falling back to the normalised-name match already used across the lead screens; dealer/branch resolves through the same executive-branch rule.
- Peer comparison reads only the aggregate counts of other executives in the same branch (name, retails, enquiries, conversion) — no customer-level peer data.

## Technical notes

- `src/lib/my-dashboard.queries.ts` — add an owner-scoped enquiry fetch (paged) and a branch-peer aggregate fetch (invoices + enquiries grouped by executive, current period only).
- New `src/lib/my-dashboard.actions.ts` — builds the six action buckets from the pipeline stages plus lead follow-up dates, each returning `{ id, customer, vehicle, ageDays, href, phone }`.
- `src/routes/c.$slug/my-dashboard.tsx` — rebuilt around the scoreboard strip, tabbed action list, standing table and period-comparison table; keeps the existing date-range toolbar, the "no employee profile linked" state, and the note shown to managers.
- New presentational pieces under `src/components/dashboard/`: `ScoreboardStrip`, `ActionQueue`, `PeerStanding`, `PeriodTable`. All colours use existing semantic tokens and the shared chart palette.
- Mobile: the scoreboard becomes a two-column grid, the action list stays full width with the tab bar scrolling horizontally.
