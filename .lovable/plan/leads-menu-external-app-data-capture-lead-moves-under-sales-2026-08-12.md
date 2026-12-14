# Leads menu = external app data; Capture Lead moves under Sales

The **Leads** menu becomes the home of the data coming from your other lead app (the daily Excel). Leads you capture inside this app move into **Sales → Capture Leads**, kept fully separate. Later the two are matched on mobile number.

## Menu structure

```text
Leads (external lead app data)
 ├─ Dashboard      employee & lead performance
 ├─ Lead Data      imported enquiry rows, filter/search
 └─ Upload Excel   daily file upload + import history

Sales
 └─ Capture Leads  leads entered in this app (today's leads page & wizard)
```

Existing `/leads/details` keeps working and points at the imported Lead Data; the in-app capture list moves to `/sales/leads`.

## Upload Excel page

Accepts the daily file in the layout you sent (both uploaded files: 650 rows, 67 columns, identical headers, no duplicate enquiry numbers).

- Keyed on **Enquiry #** — re-uploading updates existing rows instead of duplicating, so you can always send the full "till date" file.
- Preview before confirming: total rows, new vs updated, unmatched executives, unmatched branches/models.
- Import history list: file name, date, rows added/updated, who uploaded.
- Stored per row: enquiry no, first/last name, mobile, created date, sales cycle (Enquiry / Booking / Invoiced / Enquiry Lost), quotation / booking / invoiced dates, division name (branch), main dealer code, DSE, sales team, source, classification, customer type, gender, DOB, purchase type, financier, model name/variant/colour/category, reason for closure, test ride date, demo — plus the original row kept as-is.
- Branch from **Division Name** (`BALU AUTOS-THANJAVUR`, `BALU AUTOS-AYYAMPETTAI`, `BALU AUTOS`), dealer from **Main Dealer Code** (`TN140002`). Executive matched to an employee by name; unmatched names still stored as text so no row is lost.

## Lead Data page

Table of imported enquiries with filters: dealer, branch, executive (DSE), sales team, sales cycle, source, date range, and search on name / mobile / enquiry number. Read-only — this data is owned by the other app.

## Dashboard (performance)

Same filters. Built on the imported data.

- KPIs: enquiries, quotations, bookings, invoiced, lost, enquiry→invoice conversion %, average days enquiry→invoice.
- Funnel: Enquiry → Quotation → Booking → Invoiced.
- Daily enquiry trend with invoiced overlay.
- **Executive scorecard**: enquiries, invoiced, lost, conversion %, avg days to close — sortable, best/worst highlighted.
- **Sales team comparison** (file has 3 teams: RAJENDRAN .S, MOHAMMED SHAKIR, G SATHISH).
- Source mix, model/variant mix, reason-for-closure breakdown, cash vs finance and financier split.

## Sales → Capture Leads

The current leads page, wizard, kanban and lead→booking conversion move here unchanged. Never touched by an upload.

## Mobile-number matching (later)

Both sides store a normalised 10-digit mobile. After each upload, matches are linked: the imported row shows "also captured in app", the captured lead shows its enquiry number and current sales cycle. Nothing is merged or deleted, only linked.

## Technical notes

- New table `public.lead_enquiries` (workspace-scoped, unique `workspace_id, enquiry_no`, `raw jsonb`, indexed `mobile_norm`, `captured_lead_id uuid` link) plus `lead_enquiry_imports` for history. GRANTs + RLS mirroring the existing `leads` policies.
- New routes: `leads.upload.tsx`, `leads.details.tsx` reworked to read `lead_enquiries`, `leads.dashboard.tsx` rebuilt on the same source; new `sales.leads.tsx` hosting today's capture page (currently a redirect stub) with `LeadWizard`/`LeadsKanban` moved over; Sales landing gets a Capture Leads tile.
- Parser `src/lib/lead-enquiries-xlsx.ts` maps the 67 columns; chunked upsert through the supabase client, reusing the `ImportExportBar` preview pattern.
- `src/lib/nav.ts`: `/leads/upload` → new `leads.import` permission, `/sales/leads` → `leads.view`; permission seeded for all roles in `src/lib/roles.ts` + migration.
- Dealer/branch scoping via existing `src/lib/scope.ts`.
- Nothing is imported from the uploaded files until you ask.
