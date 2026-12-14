# Make the app faster: load Leads only in Leads, keep data between screens

## What changes

1. **Leads load only inside the Leads section**
   - The main Dashboard, Stock Dashboard and My Dashboard stop downloading all 3,300+ lead enquiries.
   - Where those dashboards show lead numbers (funnel / interest charts), they fetch a small, date-filtered, column-light version for the selected period only.
   - Lead Dashboard, Executive Performance, Lead Duration and Lead Data keep full lead data, shared between those pages so it downloads once.

2. **Stock and Sales data kept for a few minutes**
   - Moving between Stock, Sales and Dashboard reuses already-loaded data instantly for 3 minutes instead of re-downloading every time.
   - No refetch just because you switch browser tabs.
   - Saving anything (booking, allocation, invoice, upload, spot change) still refreshes the affected screens immediately, as it does today.

3. **Lead data saved until a new upload**
   - Lead data is downloaded once and kept (also saved in the browser, so it survives a page reload).
   - It is never refreshed automatically — only after a new enquiry upload finishes (or a lead is edited), plus a small "Refresh" button on Leads pages for a manual reload.

## Result
- Opening the main Dashboard or Stock Dashboard no longer pulls the whole lead history.
- Back-and-forth navigation feels instant; numbers stay correct after any change.

## Technical notes
- `src/router.tsx`: `new QueryClient({ defaultOptions: { queries: { staleTime: 3*60_000, gcTime: 10*60_000, refetchOnWindowFocus: false } } })`.
- `src/lib/lead-enquiries.query.ts`: `staleTime: Infinity`, `gcTime: Infinity`, no focus/mount refetch; persist the result in IndexedDB/localStorage keyed by workspace and hydrate on load. `leads.upload.tsx` (and lead edit paths) invalidate `["lead-enquiries"]` and the range queries on success. Add `useLeadEnquiriesInRange(wsId, from, to)` fetching only the columns the dashboards use (enquiry_date, booking_date, invoiced_date, model_name, dealer_id, location_id, dse_employee_id, sales_cycle, enquiry_status, classification) filtered by `enquiry_date` range via `fetchAllRows`, same infinite cache.
- Replace `useLeadEnquiries` in `dashboard.tsx`, `stocks.dashboard.tsx`, `my-dashboard.tsx` with the range hook (my-dashboard additionally filtered by `dse_employee_id`).
- Existing mutation `invalidateQueries` calls remain, so edits still show immediately.
- Verify with tsgo + vitest and a browser check of dashboard/leads network requests.
