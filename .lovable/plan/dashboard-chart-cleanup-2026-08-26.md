# Dashboard chart cleanup

## What changes on the main Dashboard

1. **Remove "Booking Pipeline"** chart entirely.
2. **Remove "Purchases status"** chart. The "Open purchase orders" KPI card stays.
3. **Branch-wise Stock vs Sales — make it readable.** Flip to horizontal bars: branch names run down the left (Y axis) with full labels, counts along the bottom (X axis). Chart height grows with the number of branches so bars never squash, and value labels sit at the end of each bar.
4. **Leads funnel — use lead-app enquiries.** Replace the internal-leads stage counts with imported enquiry data (the same source as the Lead Dashboard), showing the fixed stage order Enquiry, Quotation, Booked, Invoiced, Lost, scoped to the selected dealer/branch and date range (by enquiry date).
5. **Stock mix — drop sold, add damage.** Sold/invoiced/retailed/delivered statuses are excluded from the pie, and a "Damaged" slice is added from the units' recorded condition.
6. **Aged stock — manufacturing date.** Buckets are computed from the manufacturing date (falling back to MRN date only when manufacturing date is missing), and the subtitle reads "days since manufacturing".

## Technical notes

- `src/routes/c.$slug/dashboard.tsx`: delete the Booking Pipeline and Purchases status blocks plus their now-unused imports/queries (`bookingPipelineQuery`, `poStatus`); rebuild the branch chart with `layout="vertical"` and a dynamic container height; funnel data comes from `useLeadEnquiries` + `stageOf`/`STAGE_LABELS` in `src/lib/lead-report.ts`, filtered by `dealer_id`/`location_id` and enquiry date within the selected range.
- `src/lib/dashboard.queries.ts` (`stockKpiQuery`): also select `condition_status`; skip sold statuses when building `statusMix`; add a `damaged` count exposed as a mix entry; age buckets keep the existing manufacturing-date-first basis.
- No database or business-logic changes.
