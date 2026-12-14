# Main dashboard: real sales & stock KPIs, "This month" default

## What's wrong today

Checked against live data (Honda workspace):

- **Available Stock shows 409** but real available stock is **821** — the dashboard only counts units whose status is exactly `available`, ignoring the 337 `received-ok` and 75 `in transit` units that every other stock page counts.
- **Branch-wise Stock vs Sales** reads the old product `stocks` table (144 rows) instead of vehicle units, so branch bars don't match the Stock Dashboard.
- **Booking Pipeline** charts fixed statuses (draft / confirmed / invoiced / delivered / cancelled) while real bookings are `booked` (11) and `converted` (191) — so the chart looks empty.
- **Leads funnel** likewise hardcodes stages that don't exist (`qualified`), and misses `won`.
- Aged stock buckets are keyed on MRN date only, whereas the rest of the app defaults to manufacturing age.
- Default filter is **Today**, so on most days the dashboard opens nearly blank (190 of 191 invoices are this month).

## The changes

### 1. Default date filter
Open on **This month** instead of Today (all presets stay available; a shared link with an explicit preset still wins).

### 2. Corrected & expanded KPI row
Replace the current 5 cards with a consistent set, all respecting Dealer + date range:

| KPI | Meaning |
| --- | --- |
| Retails (invoiced) | Units invoiced in the period, vs previous period |
| Bookings | New bookings in the period, vs previous period |
| Registrations | RTO registrations completed in the period |
| Pending registrations | Invoiced units with no registration yet (lower is better) |
| Available stock | Received + In-transit units — matches Stock Dashboard |
| In transit | Units yet to be received |
| Booked stock | Units flagged as booked in stock |
| Aged 90+ days | Available units older than 90 days, with % of stock as hint |

New leads and lead conversion stay, shown only when the Leads module is on.

### 3. Chart fixes
- **Booking pipeline** — build stages from the statuses actually present (booked, converted, cancelled…) instead of a hardcoded list.
- **Leads funnel** — same, driven by real stages, `won` treated as converted.
- **Branch-wise Stock vs Sales** — stock side now comes from vehicle units (In Transit as its own bar), matching the Stock Dashboard.
- **Aged stock** — bucket on manufacturing date with MRN as fallback, same helper the Aged Stock page uses.
- **Stock mix / Stock by model / Top models** — unchanged apart from using the shared availability helper.

Everything stays permission-gated exactly as now, and the mobile 2-column KPI layout is preserved.

## Technical notes

- `src/lib/dashboard.queries.ts`: `stockKpiQuery` uses `isAvailable` / `isInTransit` / `isBookedUnit` / `daysSince` + `AGE_BUCKETS` from `src/lib/stock-fields.ts`; `branchStockSalesQuery` switches its stock source from `stocks` to `vehicle_units` grouped by `location_id`; `bookingPipelineQuery` and the leads funnel derive stages from the data; add `registrationsKpiQuery` (count + pending-registration count from invoices with no matching `sales_registrations` row).
- `src/routes/c.$slug/dashboard.tsx`: search schema default `preset: "this_month"`, updated KPI grid (2 / 4 / 8 columns), wire the new queries.
- No schema or data changes.
