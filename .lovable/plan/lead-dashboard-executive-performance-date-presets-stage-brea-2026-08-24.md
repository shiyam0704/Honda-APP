# Lead Dashboard & Executive Performance — date presets, stage breakup, real scorecard

## Why only 237 of 433 showed

All 433 uploaded rows are stored (238 Enquiry, 102 Invoiced, 93 Lost). Both lead pages silently default to "this month" and also drop rows with no enquiry date — exactly 237 enquiries fall in 1–24 Aug. That is the whole gap; nothing was lost on import.

## 1. Full date filtering (both pages)

Replace the two bare date boxes with the same toolbar the Sales dashboard uses: preset buttons plus a custom range picker, and add an **All time** preset that becomes the default for these two lead pages (so the full 433 are visible on open).

Presets: All time, Today, Yesterday, This week, Last week, This month, Last month, Custom range.

Rows with no enquiry date are included on All time instead of being dropped, so counts always add up to the imported total.

Under the filters both pages show `Showing X of 433 imported enquiries` so any active filter is obvious.

## 2. Lead Dashboard — total enquiries and stage breakup

Today the funnel counts cumulatively (an invoiced enquiry is also counted as quotation and booking), so nothing tells you how many sit in each stage right now.

Add a **Stage breakup** strip above the funnel: one card per current stage — Enquiry, Quotation, Booked, Invoiced, Lost — each showing the count and its share of total enquiries. These are mutually exclusive and sum to the total.

Keep the existing funnel chart alongside it, relabelled "Cumulative funnel", so both readings are available: where enquiries stand now, and how many ever reached each step.

The KPI row leads with **Total enquiries** followed by the five stage counts and the enquiry-to-invoice conversion.

## 3. Executive scorecard — meaningful metrics

Rebuild the table with the columns the imported data can actually support:

| Column | Meaning |
| --- | --- |
| Executive | DSE name |
| Enquiries | total assigned in range |
| Open | still at Enquiry stage |
| Quotation / Booked | current stage counts |
| Invoiced | converted |
| Lost | closed lost |
| Conversion % | Invoiced ÷ Enquiries |
| Loss % | Lost ÷ Enquiries |
| Avg follow-ups | mean follow-up count on open enquiries |
| Overdue | next follow-up date in the past |

Every column sortable, with a totals row at the bottom, and conversion shown with a colour cue against the team average.

## 4. Executive Performance page

Same date toolbar and All-time default. Its leaderboard picks up the same conversion, loss %, avg follow-ups and overdue columns so the two pages agree exactly.

## Technical notes

- Add an `all` preset to the shared range helper in `src/lib/dashboard.ts` and reuse `DateRangeToolbar` on `leads.dashboard.tsx` and `leads.executive.tsx`; keep dealer/branch/exec/team selects as they are.
- Default `from`/`to` become undefined; the range test is skipped when a bound is absent, and undated rows pass.
- Stage breakup uses `sales_cycle` directly (mutually exclusive); the existing `CYCLE_RANK` logic stays only for the cumulative funnel.
- No database or import changes.
