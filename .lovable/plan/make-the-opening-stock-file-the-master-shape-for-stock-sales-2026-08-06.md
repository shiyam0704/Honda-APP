# Make the opening-stock file the master shape for stock & sales

The uploaded `OPENING_STOCK_06-08-2026.xlsx` (570 units, 23 columns) becomes the reference format. Today the app stores frame/engine/model/colour/dates but loses booking info, executive, customer, secondary status, sold date, and it has no age tracking or in-transit handling.

## What the file has that the app is missing

| Column in file | Today | Plan |
|---|---|---|
| BOOKING DATE, STATUS (BOOKING/LOAD) | not on unit | store on unit, show as badge |
| EXE.NAME | not stored | link to employee (matched by name/code), fallback text |
| Customer Name | not on unit | store on unit |
| ONE MORE STATUS (GPS FITTING, etc.) | not stored | store as sub-status tag |
| SOLD DATE | not stored | store, used for sales reporting |
| MANUFACTURING AGE / DISPATCH AGE | not shown | computed live from the two dates, both shown |
| LOCATION = "In Transit" | treated as a normal location | proper in-transit state + receive flow |
| VECHICLE STATUS Received-OK / In Transit | free text | normalised |

## Changes

### 1. Stock unit record
Add to vehicle units: booking date, booking status, executive employee (+ raw name), customer name, secondary status, sold date, received date. Existing columns cover the rest.

### 2. Ages as first-class KPIs
Both ages are always computed from today, never frozen:
- Manufacturing age = today − manufacturing date
- Dispatch age = today − dispatch date

Both appear side by side (date + age in days) on the unit page, the stock unit lists, the Aged Stock page, and as dashboard KPIs (average manufacturing age, average dispatch age, count of units over 30/60/90 days). Aged Stock gets a toggle for which age drives the buckets.

### 3. In-transit stock counted as available
In-transit units are included in available stock everywhere (Current Stock, Stock Search, dashboard, assistant), shown with a distinct "In Transit" badge and split in the counts as "Available (x in transit)". A filter lets staff show in-stock only, in-transit only, or both. They can be booked; allocation/invoice still requires a physically received unit.

### 4. Receive stock action
On a unit page and in bulk from the in-transit list: "Mark received" → pick dealer/branch location, set received date (defaults today), status flips to Received-OK and the unit leaves in-transit. Bulk receive by HMSI load reference so a whole truck can be received in one step.

### 5. Employee on every booking
Bookings, allocations, invoices and registrations carry the employee who did it (dropdown of sales employees, same picker used in Capture Lead). The importer maps EXE.NAME to an employee by name/short code; unmatched names are listed in the import summary for mapping instead of being silently dropped.

### 6. Importer for this exact file
The opening-stock importer accepts these headers (with aliases), previews rows and detected columns, then reports: new units, updated units, duplicate frames, unknown locations, unknown executives, missing model/variant/colour catalog links — same style as the products import summary.

### 7. Extra items worth including (not in your list)
- Location "MAINLOCATION", "SHOWROOM DISPLAY", "WORKSHOP", "DEMO VAN", "BIGWING" etc. are non-selling holding spots — import them as branch locations with codes so stock never goes location-less.
- HMSI Load Reference becomes a filter/grouping so an in-transit load can be tracked and received as a unit.
- Executive-wise booking KPI on the dashboard (bookings per executive in the date range).
- Ageing alert: units past a configurable threshold flagged red in stock views.

## Technical notes
- Migration adds columns to `public.vehicle_units` (booking_date, booking_status, exe_employee_id FK to employees, exe_name, customer_name, sub_status, sold_date, received_date) and `booked_by_employee_id` to `sales_bookings`, `sales_allocations`, `sales_invoices`, `sales_registrations`; grants and RLS follow the existing workspace-member pattern.
- Ages are computed in TypeScript, not stored, so they never go stale.
- Availability logic centralises in one helper used by `CurrentStockView`, `stocks.aged.tsx`, `dashboard.queries.ts` and `api/assistant.ts` so all four agree on what counts as available.
- Import mapping extends `src/lib/supplier-import.ts` header aliases with this file's headers.
