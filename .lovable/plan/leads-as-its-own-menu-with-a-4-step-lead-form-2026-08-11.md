# Leads as its own menu, with a 4-step lead form

Leads moves out of Sales and becomes a top-level menu (between Sales and Stocks) with two pages: one **Leads Dashboard** and one **Lead Data** list. Adding or editing a lead becomes a 4-step flow.

## Menu structure

```text
Leads
 ├─ Dashboard   /c/<slug>/leads/dashboard
 └─ Lead Data   /c/<slug>/leads
```

Old links `/c/<slug>/sales/leads` and `/sales/leads/report` redirect to the new paths, and the Leads tile is removed from the Sales landing page. Only one leads dashboard exists — the separate leads report page goes away and its useful charts move into the dashboard.

## The 4-step lead form

Same wizard used for adding a new lead and for editing an existing one; each step saves so a half-filled lead is never lost.

1. **Customer & owner** — customer name, mobile number (required, unique), executive (DSE, picked from employees), sales team (the executive's team lead), dealer and branch.
2. **Product** — model, variant, colour, purchase type (cash / finance), quantity intent.
3. **Other details** — enquiry source, enquiry classification (hot/warm/cold), buying time frame, customer type, gender, date of birth, test-ride / demo done, notes.
4. **Status update** — sales cycle stage (Enquiry → Quotation → Booking → Invoiced → Lost) with the matching dates, financier, reason for closure when lost, next follow-up date. This step can be reopened any time to progress the lead.

### Unique mobile number

The mobile number is the customer key. On step 1, entering a mobile that already exists pulls up that customer and links the lead to them instead of creating a duplicate; a new mobile creates a customer record. Two leads can share a customer, but two customer records can never share a mobile in the same company.

## Lead Data page

Table + Kanban toggle as today, plus a filter bar: date range (This month default), dealer, branch, **Executive (DSE)**, **Sales Team**, stage, and free-text search on name / mobile / enquiry number. Filters live in the URL so views can be shared. Row actions: edit (reopens the 4-step form), and convert a won lead to a booking.

## Leads Dashboard

- KPIs: enquiries, quotations, bookings, invoiced, lost, enquiry→invoice conversion %
- Funnel: Enquiry → Quotation → Booking → Invoiced
- Daily enquiry trend
- Executive scorecard (leads, bookings, invoiced, conversion % per DSE) and Sales Team comparison
- Enquiry source mix, model mix, top reasons for closure
- Same date / dealer / branch / executive / team filters

## Employees

Three sales-team leads appear in the data but are not employees yet. They will be created for Balu Honda with app logins so they can be selected as Sales Team and sign in: **RAJENDRAN .S**, **G SATHISH**, **MOHAMMED SHAKIR**. `AJMAL IMRAN .` already matches the existing `AJMAL IMRAN`.

## About the reference file

`TILL_DATE_LEAD_DATA-2.csv` has enquiry number, sales cycle, DSE, sales team, source, classification, model/variant/colour, purchase type, gender, date of birth, financier and reason for closure — but **no customer name and no mobile number**. Its fields drive the form and dashboard design above. When that file is imported, those leads land as enquiries linked to the DSE and team with no customer record attached, since there is no mobile to key on. Import runs only when you ask.

## Technical notes

- New routes: `src/routes/c.$slug/leads.tsx` (guard + Outlet), `leads.index.tsx` (data page, moved from `sales.leads.tsx`), `leads.dashboard.tsx`. `sales.leads.tsx` / `sales.leads.report.tsx` become redirect stubs.
- `src/lib/nav.ts` / `src/lib/modules.ts`: Leads entry points at `/leads`; `ROUTE_PERMISSIONS` gains `/leads` and `/leads/dashboard`.
- `src/lib/roles.ts`: add `leads.dashboard.view`; migration seeds it for every workspace/role and updates `seed_role_permissions()`.
- Migration on `public.leads`: `customer_id uuid` (FK customers), `executive_employee_id uuid`, `sales_team_employee_id uuid` (FK employees), `enquiry_no text`, `sales_cycle text`, `classification text`, `buying_time_frame text`, `purchase_type text`, `financier text`, `closure_reason text`, plus stage dates. Existing `owner` text backfilled onto `executive_employee_id` by name match.
- Unique index on `customers (workspace_id, mobile)` where mobile is not null; step 1 does a lookup-then-link on the mobile.
- `AddLeadWizard.tsx` extends from 3 to 4 steps and is reused by the edit dialog; dashboard queries use `fetchAllRows` and the shared `DateRangeToolbar`.
