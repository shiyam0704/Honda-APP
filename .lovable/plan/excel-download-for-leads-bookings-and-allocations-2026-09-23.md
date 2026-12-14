# Excel download for Leads, Bookings and Allocations

Stock already has a Download button that saves what you see as an Excel file. Add the same to the Leads (capture leads), Bookings and Allocations pages.

## What changes

A **Download** button sits next to the existing filters on each of the three pages. It saves an `.xlsx` file containing exactly the rows currently in view (after dealer/branch, status, stage, search and date filters), in the same order shown on screen, with a clear heading row.

**Leads** — file `leads-<date>.xlsx`
Created date, Enquiry no., Customer, Mobile, Model, Variant, Colour, Executive, Dealer (code), Branch (code), Stage, Source, Follow-ups, Next follow-up, Status.

**Bookings** — file `bookings-<date>.xlsx`
Booking date, Booking no., Customer, Mobile, Model, Variant, Colour, Executive, Dealer (code), Branch (code), Status, Allocated frame no., Allocation status.

**Allocations** — file `allocations-<date>.xlsx`
Allocation date, Allocation no., Customer, Mobile, Model, Variant, Colour, Frame no., Engine no., Executive, Dealer (code), Branch (code), Status, Booking no.

Notes:
- Dealer and location appear as codes only, matching the rest of the app.
- Dates print as plain dates in the app's India time.
- Empty values print as a blank cell.
- The Executive column is included only when that column is visible to the signed-in user (executives viewing their own records don't see it).

## Technical details

1. New `src/lib/sales-xlsx.ts` exporting `downloadLeadsXlsx`, `downloadBookingsXlsx`, `downloadAllocationsXlsx`, each with its own column header list, built on the existing `writeWorkbook` helper from `@/components/app/ImportExportBar` — same pattern as `src/lib/stock-xlsx.ts`.
2. `sales.leads.tsx` and `sales.allocations.tsx`: build the export rows from the same filtered+sorted array that feeds `DataTable`, and add the button into the existing filter bar.
3. `sales.bookings.tsx` uses `CrudPage`; pass the button through its existing `toolbar` prop and derive rows from the same filtered set the table renders (reusing `vehicleOf`, `execOf` and the allocation map already in the file).
4. Display-only change — no schema, query or stock/sales logic changes.
