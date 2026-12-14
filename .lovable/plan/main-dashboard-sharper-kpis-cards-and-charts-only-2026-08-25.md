# Main dashboard: sharper KPIs, cards and charts only

## Goal

Make the main dashboard a quick "how are we doing" view built only from KPI cards and charts, pulling the most useful numbers from Sales, Leads and Stock — with pending work shown as a small badge at the bottom of the related card instead of a separate card.

## KPI cards (top row)

Each card keeps its big number on top and gains a small bottom badge for the pending/secondary figure.

Sales
- Total sales (retails invoiced in period) — bottom badge: bookings and allocations still pending
- Total registrations — bottom badge: pending registrations count + % of invoiced
- Total insurance — bottom badge: pending insurance count + % of invoiced
- Bookings in period — bottom badge: booking to invoice conversion %

Stock
- Available stock — bottom badge: total units
- In transit — bottom badge: booked stock
- Aged 90+ days — bottom badge: % of available stock

Leads (only when the Leads module is on)
- New leads — bottom badge: lead conversion %

All cards respect the existing Dealer filter, date range preset and role scope, exactly as today.

## Charts kept

- Booking pipeline (by status)
- Branch-wise stock vs sales
- Stock by model
- Leads funnel
- Top 5 models
- Stock mix and Aged stock
- Purchases status (only when the Purchases module is on)

## Removed

- "Key ratios (KPRs)" list — its useful ratios (booking to invoice, lead conversion, aged share) now live as card badges.
- "Recent activity" feed — it is a list, not a card or chart.

## Technical notes

- `src/components/dashboard/KpiCard.tsx`: add an optional `footer` prop (`{ label, value, tone }`) rendered as a small pill on the bottom row next to the delta chip; sparkline behaviour unchanged.
- `src/routes/c.$slug/dashboard.tsx`: rebuild the KPI grid using existing queries (`salesKpiQuery`, `bookingsKpiQuery`, `registrationsKpiQuery`, `insuranceKpiQuery`, `stockKpiQuery`, `leadsKpiQuery`) plus the already-loaded allocation/pipeline data; delete the `KprRow` component, the recent-activity block and the now-unused `recentActivityQuery` import.
- No new queries, no schema or data changes.
