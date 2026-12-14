# Sales Dashboard: leads trend, real funnel, financier chart

Three chart changes on **Sales → Dashboard**. All respect the existing dealer, branch and date filters.

## 1. Daily trend includes Leads

Adds a fourth line, **Leads** (by lead created date), alongside Bookings, Invoices and Registrations. Lead data is already loaded on the page, so no extra fetch.

## 2. Sales funnel becomes a real funnel

Replaces the horizontal bar chart with a proper funnel shape: five stacked, progressively narrowing bands — Leads → Bookings → Allocations → Invoices → Registrations. Each band shows its stage name, count and conversion % versus the stage above it (and versus Leads at the top). Colours stay on the shared chart palette; hovering shows the exact counts.

## 3. New "Finance company split" chart

A new card counting invoices by **financier**. Verified in the data: financiers present include Kotak Mahindra Prime, Shriram Finance, Others, HDFC Bank, Muthoot Capital, L&T Financial Services, Cholamandalam, Hinduja Leyland; cash retails have no financier.

- Horizontal bar chart of financier vs units, sorted highest first, top 10.
- Cash / no-financier invoices are excluded (they are already covered by the existing Cash vs Finance purchase-type chart), with a subtitle stating "finance retails only".
- Sits next to the existing purchase-type chart so the pair reads as: finance share, then which financiers.

## Technical notes

- Single file: `src/routes/c.$slug/sales.dashboard.tsx`.
- `trend` memo gains a `leads` counter bucketed on `created_at`; new `<Line dataKey="leads" />`.
- Funnel rendered as a lightweight CSS/SVG trapezoid stack (recharts has no funnel in the installed version) inside the existing `ChartCard`, keeping the same 16rem height and responsive behaviour.
- New `byFinancier` memo over `cur.invoices`, filtering out blank/`Cash` financier values; reuses the existing BarChart + `LabelList` pattern and `chartColor`.
- Chart grid stays 2-up on desktop, stacked on mobile.
