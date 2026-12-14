# Service module — core build

Build the Service section so the workshop can see every sold vehicle, know which service is due next, plan how many vehicles it can take each day, and call customers three days ahead to lock the appointment. Complaints and feedback calls come in a second step.

## What you get

### 1. Service customer records
A searchable list of every vehicle sold, pulled from the existing invoices and registrations — customer name, mobile, model/variant/colour, frame and engine number, registration number, sale date and branch. Nothing to re-enter. Each row opens a vehicle service page showing its full service history and what is due next.

### 2. Service numbering
Each vehicle carries First, Second, Third, Fourth and then Regular services. A vehicle's next service is worked out from the sale date and the interval you set, and staff can also mark it due by kilometre reading when the customer runs up mileage faster.

### 3. Service settings
A Settings > Service page where you define:
- Each service number: name, days after sale, kilometre reading, free or paid.
- Daily capacity: a total number of vehicles per branch per day, plus optional caps per service type (for example 10 first services out of a 40 total).

### 4. Due list and daily plan
A "Due" list showing every vehicle whose next service falls in the chosen window, with the customer's phone number and last contact result. A "Day plan" view for any date shows the capacity, how many slots are filled, how many are still open, and the confirmed appointments for that day.

### 5. Three-day-ahead follow-up
For any target day, the system builds a call list three days in advance from the due vehicles. For each customer staff record: Committed, Not interested, No answer, or Reschedule. Committed customers take a slot for that day. When a customer declines, the next due customer is offered up automatically so the day stays full up to capacity.

### 6. AI assistant for the call
On each follow-up row an "Draft message" button produces a ready call script and a WhatsApp/SMS text in the customer's language style, using the customer name, model, service number and proposed date. Staff copy it and send it themselves — no messaging account needed yet. Automatic sending can be added later once you provide a WhatsApp or SMS account.

### 7. Manual booking
Staff can also book an appointment directly from the vehicle page or the day plan without waiting for the follow-up list. Capacity is checked and over-booking warns before saving.

## Coming in step two
Complaint register and feedback call follow-up with star rating — planned on top of the appointment records so each feedback ties to the service visit it belongs to.

## Technical notes

New tables (workspace-scoped, RLS by workspace membership, GRANTs for authenticated/service_role, created_at/updated_at with update trigger):
- `service_types` — service number, label, interval days, interval km, free/paid, per-day cap, active.
- `service_capacity` — workspace, location, weekday or specific date, daily total.
- `service_vehicles` — one row per sold vehicle in service scope: links `customer_id`, `vehicle_unit_id`, `sales_invoice_id`, sale date, registration number, last odometer, next service number, next due date; backfilled from `sales_invoices` + `sales_registrations` + `vehicle_units`, and kept current by a helper that runs when the list loads.
- `service_appointments` — vehicle, service number, target date, slot state (`planned`, `committed`, `arrived`, `completed`, `cancelled`), branch, created by.
- `service_followups` — appointment or due-vehicle reference, call date, outcome enum, remarks, next action date, staff id.

App surfaces under `src/routes/c.$slug/`:
- `service.index.tsx` (overview: due today/this week, day capacity, follow-ups pending)
- `service.vehicles.tsx`, `service.due.tsx`, `service.appointments.tsx`, `service.followups.tsx`, `settings.service.tsx`
- `service.tsx` becomes a layout with tabs and `<Outlet />`.

Permissions added to `src/lib/roles.ts` and `ROUTE_PERMISSIONS` in `src/lib/nav.ts`: `service.view`, `service.manage` (existing), plus `service.appointments.manage`, `service.followups.manage`, `settings.service`.

Due-date maths lives in a testable `src/lib/service-schedule.ts` (days-since-sale vs odometer, whichever comes first), with Vitest coverage. All dates use the existing Asia/Kolkata helpers in `src/lib/format.ts`.

AI drafting uses a `createServerFn` in `src/lib/service-message.functions.ts` calling the Lovable AI gateway through the existing `src/lib/ai-gateway.server.ts` provider — returns call script + message text only, never sends.
