# Improve app loading speed

## What is still slow
- The main Dashboard, Stock Dashboard and My Dashboard still download the full lead list (3,300+ enquiries) when they open, just to draw small lead charts.
- Every lead page first runs 3 "has anything changed?" checks before showing saved data.
- Screens download the whole vehicle list (2,000+ bikes), including sold and archived ones, and every screen fetches its own copy.
- Insurance and registration data is re-downloaded as often as stock, although it changes rarely.

## Changes
1. **No leads on the main Dashboard** — remove the lead cards and charts from the main Dashboard. The same goes for the lead charts on Stock Dashboard. Lead data downloads only when you open the Leads menu. My Dashboard gets a small lead download for your own enquiries in the selected period only.
2. **Show saved leads instantly** — Leads pages show the copy saved in the browser straight away, then check for changes in the background.
3. **Sold units stay archived** — stock screens and dashboards download only bikes still in stock (in transit, available, allocated). Sold and archived bikes are left out and stay searchable in Sales Archive.
4. **Up-to-date stock and sales** — stock, bookings, allocations and invoices (retail) stay short-cached (about 1 minute) and refresh straight away after any save. One shared copy is reused across Stock, Sales and Dashboard.
5. **Insurance and registration cached longer** — kept for 30 minutes, and refreshed early only when you add, edit or upload an insurance or registration.
6. **Faster first screen** — chart and Excel tools load only when a page needs them.
7. **Database speed-ups** — add lookup shortcuts on the date and status columns that dashboards filter by.

## Result
The main Dashboard opens without downloading any leads. Stock, bookings and retail figures stay current. Insurance and registration figures come from the saved copy unless something changed.

## Technical notes
- `dashboard.tsx`, `stocks.dashboard.tsx`: remove `useLeadEnquiries` and the lead sections. `my-dashboard.tsx`: new `useLeadEnquiriesInRange(wsId, from, to)`, which loads only the columns it needs.
- `useLeadEnquiries`: `initialData` from localStorage plus a background version check.
- Stock unit queries: filter `archived_at is null` and a status that is not sold/invoiced, through one shared `stockUnitsQueryOptions(wsId)`.
- Query options: stock, booking, allocation and invoice keys use `staleTime: 60_000`. Insurance and registration keys use `staleTime: 30*60_000`, and their save/upload paths call `invalidateQueries`.
- `xlsx` and heavy recharts cards load with dynamic `import()`.
- Migration: indexes on `(workspace_id, invoice_date)`, `(workspace_id, booking_date)`, `(workspace_id, allocation_date)`, `(workspace_id, insurance_date)`, `(workspace_id, registration_date)`, `(workspace_id, vehicle_status)` and `lead_enquiries (workspace_id, enquiry_date)`.
- Checks: tsgo and vitest; a browser network check that the main Dashboard sends no lead requests; stock and retail totals must match before and after.
