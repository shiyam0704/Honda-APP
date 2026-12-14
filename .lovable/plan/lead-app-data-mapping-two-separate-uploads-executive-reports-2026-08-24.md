# Lead-app data: mapping + two separate uploads + executive reports

Everything stays inside the existing **Leads** menu and the existing `lead_enquiries` store. Nothing touches Sales, Capture Leads, or the `leads` table — the two systems stay independent, exactly as today.

Both files come from the Honda dealer portal for AKSHARA (TN600001) and join on the enquiry number: all 237 rows of the follow-up file exist inside the 433-row enquiry export.

## File 1 — Enquiry export (CSV, 433 rows, 67 columns)

Already the format the Leads upload page reads, with one gap: this file is UTF-16 with tab separators, so it needs an encoding-aware read.

Columns we use:

- Key: `Enquiry #`
- Customer: `First Name`, `Last Name`, `Mobile Phone #` (fallback `Account Phone#`), `Customer Email Address`, `Gender`, `Date of Birth`
- Executive: `Assigned To (DSE) Name` (8 distinct), `Sales Team`
- Funnel: `Sales Cycle` (Enquiry 238 / Invoiced 102 / Lost 93), `Created Date`, `Stage 2 (Quotation)`, `Stage 3 (Booking)`, `Stage 4 (Invoiced)`, `Test Ride Date`
- Vehicle: `Model Name`, `Model Variant`, `Model Code`, `Model Category`, `Color`
- Commercial: `Purchase Type`, `Financier`, `EMI`, `Finance Stages`
- Location: `Division Name`, `Division City`, `Main Dealer Code`, `Main Dealer Name`
- Outcome: `Enquiry Source`, `Enquiry Classification`, `Customer Type`, `Reason for Closure`, `Make Lost To`, `Model Lost To`, `Status`

## File 2 — Follow Up Summary (XLSX, 237 rows, 32 columns)

All rows are open enquiries (`Enquiry Sales Stage` = Enquiry, `Activity Type` = Follow-Up). This file has **no mobile number**, so it can only match on enquiry number.

Columns we use:

- Key: `Enquiry Name` (same value as `Enquiry #`)
- Executive: `Dealer Sales Executive Name` (7 distinct) and `Dealer Sales Executive Id` — the portal's stable executive code, which the enquiry file lacks
- Activity: `Follow Up Count` (1–9, avg 3.3), `Last follow up date`, `Next follow up date`, `Activity Type`, `Enquiry Status`
- Customer: `Customer First Name`
- Enquiry context: `Enquiry Type`, `Purchase type`, `Enquiry Classification`, `Enquiry Created Date`
- Vehicle: `Model Category`, `Model Name`, `Model Variant`, `Model Code`, `Type`, `Color`
- Org: `Region`, `Zone`, `Area`, `Dealer Code`, `Dealer Name`, `Network Code`

## Mapping

Both files write into `lead_enquiries` (the Leads store), keyed on `workspace_id + enquiry_no`.

| Source column | Stored as |
| --- | --- |
| `Enquiry #` / `Enquiry Name` | `enquiry_no` (match key) |
| First / Last name | `first_name`, `last_name`, `customer_name` |
| `Mobile Phone #` | `mobile`, `mobile_norm` |
| `Assigned To (DSE)` / `Dealer Sales Executive Name` | `dse_name` + resolved `dse_employee_id` |
| `Dealer Sales Executive Id` | new `dse_code` |
| `Sales Cycle` + stage dates | `sales_cycle`, `enquiry_date`, `quotation_date`, `booking_date`, `invoiced_date` |
| Model / Variant / Code / Category / Color | `model_name`, `model_variant`, `model_code`, `model_category`, `colour_name` |
| `Purchase Type`, `Financier` | `purchase_type`, `financier` |
| `Enquiry Classification`, `Enquiry Source`, `Customer Type` | `classification`, `enquiry_source`, `customer_type` |
| `Reason for Closure` | `reason_for_closure` |
| `Division Name` | `dealer_id` + `location_id` (existing resolver) |
| `Follow Up Count` | new `follow_up_count` |
| `Last follow up date` | new `last_follow_up_date` |
| `Next follow up date` | new `next_follow_up_date` |
| `Enquiry Status`, `Enquiry Type` | new `enquiry_status`, `enquiry_type` |
| Address lines | new `address_line1`, `address_line2` |

## Two separate upload lanes

The Leads upload page gets two clearly labelled cards, each with its own file picker, preview table, confirm button, and import history:

1. **Enquiry export** — full upsert as today; creates and updates enquiry rows.
2. **Follow-up summary** — update-only. It matches on enquiry number and writes only the follow-up and executive-code fields. Rows with no matching enquiry are listed in the preview as "not found — upload the enquiry export first" and are skipped, never inserted.

Neither lane writes to Capture Leads.

## Executive performance report (new page under Leads)

Filters: date range, dealer/branch, executive. Sections:

1. Funnel per executive: enquiries → quotation → booking → invoiced, with conversion % at each hop
2. Lost analysis: lost count and %, top closure reasons, models lost to
3. Follow-up discipline: average follow-ups per open enquiry, enquiries with 0–1 follow-ups, overdue (next follow-up date in the past), untouched 7+ days
4. Speed: average days enquiry → booking and booking → invoiced
5. Demand mix: hot/warm/cold, cash vs finance, model and colour split
6. Leaderboard table, sortable, with drill-down into the enquiry list

## Technical notes

- Add UTF-16/TSV detection to the file reader so the raw portal CSV imports directly.
- One migration adds to `lead_enquiries`: `dse_code`, `follow_up_count`, `last_follow_up_date`, `next_follow_up_date`, `enquiry_status`, `enquiry_type`, `address_line1`, `address_line2`.
- Follow-up imports are logged in the existing import history with a source label so the two lanes are distinguishable.
- Reports read `lead_enquiries` under the existing scope rules: executives see their own enquiries, managers their branch.
