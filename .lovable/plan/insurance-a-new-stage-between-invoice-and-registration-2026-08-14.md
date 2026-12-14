# Insurance — a new stage between Invoice and Registration

The pipeline becomes:

```text
Lead -> Booking -> Allocation -> Invoice -> Insurance -> Registration
```

Each deal sits at exactly one stage, same rule as today: an invoice stops counting as open once its insurance is entered, and an insurance record stops counting once the registration is done.

## New sub menu: Sales -> Insurance

A record list like Invoices and Registrations, with search, sorting, dealer/branch scoping and the same "show moved on" switch.

Fields captured per record:
- Insurance number (policy number) and reference number
- Insurance date, cover start date, cover end date
- Insurance agency / company name, agent name, agent contact
- Premium amount, policy type (comprehensive / third-party / own-damage)
- Customer name and customer record, dealer / branch
- Linked invoice, vehicle unit, chassis and engine number (pre-filled from the invoice)
- Status: pending, active, expired, cancelled
- Notes

Flow:
- Invoices get a "Create insurance" action that opens the form pre-filled from the invoice (customer, vehicle, frame/engine, dealer/branch), the same pattern as booking to invoice.
- Registrations get their invoice link as today; where an insurance exists for that invoice it is shown on the registration and on the unit page.
- The unit detail page gains an **Insurance Details** section between Invoice Details and Registration Details.

Existing invoices already carry insurance name and cover dates. Those values are used to pre-fill the form, and a one-time backfill creates an insurance record for every invoice that already has an insurance name recorded, so nothing has to be re-typed.

## Dashboard

Sales dashboard gains:
- **Insurance done** — insurances issued in the range.
- **Pending insurance** — invoices with no insurance record yet (the new gap between retail and RTO).
- **Expiring in 30 days** — active policies whose cover end date falls in the next 30 days, so renewals can be chased.
- The funnel chart gets an Insurance bar between Invoices and Registrations, and the Insurance stage joins the one-customer-one-stage counting so no customer is double counted.
- The daily trend line adds insurances alongside leads, bookings, invoices and registrations.

Main dashboard gains a single **Pending insurance** tile next to Pending registrations, for users with sales access.

## Permissions

New keys in Roles & Permissions under Sales: view insurance, manage insurance, delete insurance. Granted by default to the same roles that already hold the invoice/registration equivalents; executives keep their own-records-only scoping.

## Technical notes

- New table `public.sales_insurances`: workspace_id, number, policy_number, insurance_date, cover_start_date, cover_end_date, agency_name, agent_name, agent_phone, premium_amount, policy_type, invoice_id, vehicle_unit_id, customer_id, customer_name, dealer_id, location_id, chassis_no, engine_no, booked_by_employee_id, status, notes, timestamps — with grants, RLS mirroring `sales_registrations` policies, and an updated_at trigger. Backfill insert from `sales_invoices` rows that have `insurance_name`.
- `src/lib/pipeline-stage.ts`: add `insurance` to `PIPELINE_STAGES` between invoice and registration, with keys `ins:<id>` / `i:<invoice_id>`; registrations also key on their invoice, so a registration still supersedes both. `pipeline-stage.query.ts` loads the new table.
- New route `src/routes/c.$slug/sales.insurance.tsx` built on `CrudPage`, plus tile in `sales.index.tsx`, `ROUTE_PERMISSIONS` entry in `nav.ts`, and keys in `roles.ts`.
- `sales.dashboard.tsx`: load insurances into the scoped dataset, add the three KPI tiles, the funnel bar and the trend series. `dashboard.tsx`: pending-insurance tile via a new count in `dashboard.queries.ts`.
- `stocks.units.$unitId.tsx`: new Insurance Details section, hidden after registration on the same rule as Booking Details.
