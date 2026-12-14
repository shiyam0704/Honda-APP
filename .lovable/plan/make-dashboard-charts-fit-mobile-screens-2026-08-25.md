# Make dashboard charts fit mobile screens

Charts on Main, Sales, Stock, Lead and My Dashboard are currently sized for desktop: fixed heights, desktop margins, long tilted axis labels, wide legends and large pie radii. On a phone this clips labels, squeezes plot areas and pushes cards sideways. The fix makes every chart fit the screen width with readable, shrunken labels — no horizontal scrolling.

## What changes

- One shared responsive chart wrapper so every chart uses the same mobile rules instead of per-page tweaks.
- Shorter chart heights on phones, taller on desktop.
- Smaller axis label font, fewer axis ticks, and horizontal (not tilted) category labels on mobile; long model/branch names truncated with the full name still shown in the tooltip.
- Tight left/right margins on mobile so the plot area uses the full card width.
- Legends move below the chart on mobile with a smaller font; hidden where the colours are already labelled.
- Pie/donut charts get smaller radii and value-only inner labels on mobile.
- Horizontal (vertical-layout) bar charts get a category axis width that adapts to the screen, so model names no longer overlap the bars.
- Chart card padding reduced on phones; card headers use the grid + truncate pattern so long titles and filter buttons never clip.

## Pages covered

- Main Dashboard (`dashboard.tsx`) — booking pipeline, branch stock vs sales, stock by model, leads funnel, top models, stock mix pie, aged stock, purchases status.
- Sales Dashboard — trend line, pending ageing bars, mix and finance charts.
- Stock Dashboard — dealer/branch/bucket/model charts.
- Lead Dashboard — trend, stage, source, model, financier, lost-reason charts.
- My Dashboard — activity trend chart and scoreboard strip spacing.
- Executive Performance charts, since they share the same cards.

## Technical notes

- Add `useIsMobile()`-driven props via a small helper (e.g. `src/lib/chart-responsive.ts`) exporting `chartHeight`, `axisTick`, `chartMargin`, `legendProps` and a `truncateLabel` tick formatter; apply in each chart instead of hardcoded values.
- Update `src/components/dashboard/ChartCard.tsx`: `p-3 sm:p-4`, header as `grid grid-cols-[minmax(0,1fr)_auto]` with `min-w-0`/`truncate`, and a `min-w-0` chart body.
- Keep all data logic, queries and metrics unchanged — presentation only.
- Verify at 411px wide on each dashboard route with a browser check after the change.
