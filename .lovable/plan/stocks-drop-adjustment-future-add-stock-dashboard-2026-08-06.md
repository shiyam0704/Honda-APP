# Stocks: drop Adjustment & Future, add Stock Dashboard

## What changes

1. **Remove two menu items** from the Stocks landing page: Stock Adjustment and Future Stocks. Their route files and permission entries are deleted so the URLs no longer exist.

2. **New "Stock Dashboard"** at `/c/<slug>/stocks/dashboard`, added as the first tile on the Stocks page, with dealer + branch filters (In Transit included as a location, matching the rest of the app).

### KPIs (top row)
- Total available units
- In transit units
- Booked / sold-pending units
- Average manufacturing age (days)
- Units aged 90+ days
- Distinct models in stock

### Charts
- **Dealer-wise stock** — bar chart of available units per dealer
- **Branch-wise stock** — bar chart per branch (In Transit shown as its own bar)
- **Age distribution** — bar/donut over 0-30, 31-60, 61-90, 90+ buckets on manufacturing age (with a toggle for Dispatch / MRN age, same basis options as Aged Stock)
- **Stock by model** — top models by unit count

### Table
- **Top 10 oldest stock** — frame no, model / variant / colour, branch, manufacturing date, age in days with colour-coded badge; each row links to the unit detail page.

## Technical notes

- New route `src/routes/c.$slug/stocks.dashboard.tsx`; delete `stocks.adjustments.tsx` and `stocks.future.tsx`; remove their tiles from `stocks.index.tsx` and their entries from `src/lib/nav.ts`.
- Data comes from a single `vehicle_units` read for the workspace (same shape Aged Stock uses), aggregated client-side; age helpers reused from `src/lib/stock-fields.ts` and the bucket logic from the Aged Stock page.
- Charts use the existing recharts setup and `ChartCard` / `KpiCard` components so styling matches the main dashboard; layout is mobile-responsive (2-column KPI grid on small screens).
- Gated by the existing `stocks.view` permission.
