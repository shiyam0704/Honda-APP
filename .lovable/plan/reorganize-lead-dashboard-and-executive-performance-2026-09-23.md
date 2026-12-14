# Reorganize Lead Dashboard and Executive Performance

## Lead Dashboard

- Keep the existing dashboard KPIs, stage filters, funnel, daily trend, team comparison, enquiry sources, financier mix, and Retail Reconciliation chart.
- Add compact **Booking rate**, **Invoice conversion**, and **Loss rate** values beside the existing totals so managers can compare performance without calculating percentages manually.
- Move these five report sections from Executive Performance into Lead Dashboard:
  - Follow-up discipline
  - Lost reasons
  - Demand mix
  - Model interest
  - Purchase type mix
- Do not duplicate Model Interest or Lost Reasons. Replace the dashboard’s existing versions with the consolidated sections and keep one copy of each.
- Remove the Executive Scorecard and Follow-up Breakup table from Lead Dashboard.

## Executive Performance

- Keep Top Performers.
- Keep the existing Executive Leaderboard as the single Executive Scorecard-style table; do not add a duplicate scorecard.
- Move Follow-up Breakup by Executive here, directly after the Executive Leaderboard.
- Add two useful executive-level summary metrics from data already available:
  - **Follow-up coverage:** percentage of enquiries with at least one follow-up.
  - **Booking → Invoice speed:** average days from booking to invoice (the calculation already exists but is not currently displayed).
- Remove Follow-up Discipline, Lost Reasons, Demand Mix, Model Interest, and Purchase Type Mix from this page.

## Resulting page focus

- **Lead Dashboard:** overall lead funnel, trends, enquiry mix, follow-up discipline, and reconciliation.
- **Executive Performance:** top performers, executive leaderboard, and detailed follow-up counts by executive.

## Technical details

- Reuse the existing chart calculations and shared `FollowUpBreakdown` component; no database changes or new data fetching.
- Calculate all added rates from the same filtered rows, with `—` for metrics that have no valid basis.
- Preserve each page’s current dealer, branch, executive, team, stage, and date filtering behavior.
- Remove imports and calculations that become unused after moving the sections.
- Verify both pages render without duplicate reports and that type checks and tests pass.
