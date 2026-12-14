# Lead reports — layout and stage counts

## A. Executive Performance page

1. Remove the "Executive funnel" table card — it repeats the leaderboard.
2. Move the **Executive leaderboard** up so it sits directly under the Stage breakup strip, before "Follow-up discipline".
3. Keep the remaining charts (Follow-up discipline, Lost reasons, Demand mix, Model interest, Purchase type mix) below the leaderboard.

### Top performers strip

Above the leaderboard, a row of small "best in range" cards, each naming one executive and their value. Executives with fewer than 5 enquiries in range are excluded so one lucky lead can't top a card.

| Card | Winner is the executive with |
| --- | --- |
| Most enquiries | highest enquiry count |
| Most invoiced | highest invoiced count |
| Best conversion | highest Invoiced / Enquiries |
| Lowest loss rate | lowest Lost / Enquiries |
| Most follow-ups | highest average follow-ups per enquiry |
| Best discipline | fewest overdue follow-ups as a share of open enquiries |

Each card shows name, headline value, and a small basis line (e.g. "12 of 48 invoiced"). Shows "—" when nobody clears the minimum.

## B. Lead Dashboard

1. **Retail reconciliation moves to the bottom** of the page — below the charts and the executive scorecard — since it is a data-quality check, not a daily KPI.
2. **Lead stage counts as a clickable chip row** directly under the filters: All, Enquiry, Quotation, Booked, Invoiced, Lost, each with its count for the current filters. Clicking a chip filters every KPI, chart and the scorecard below to that stage; clicking All clears it. The active stage is kept in the URL so the view is shareable.
3. The existing Stage breakup cards stay (share-of-total view); the chips are the compact, filtering version at the top.

## Technical notes

- Top-performer winners derive from the existing `execStats(inRange)` in `src/lib/lead-report.ts`; add small pure selectors there — no new queries, no database work.
- Lead Dashboard adds a `stage` search param (validated with `fallback`), applied in the existing `inRange` memo; chip counts are computed before the stage filter so they always show full totals.
- Files touched: `src/routes/c.$slug/leads.executive.tsx`, `src/routes/c.$slug/leads.dashboard.tsx`, `src/lib/lead-report.ts`.
