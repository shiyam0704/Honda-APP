# Main Dashboard — stock KPIs first

Both stock cards already exist on the dashboard, but they sit after the sales cards. The change is ordering and labelling so stock leads the KPI row.

## What changes

1. Move **Available stock** to the very first KPI card, before Total sales (retails). It keeps its current figure (available units for the selected dealer/branch) and its "Total units" footer.
2. Move **Aged 90+ days** to the second position, right after Available stock. It keeps the count of available units older than 90 days (by manufacturing date, MRN date as fallback) and its "Share of available" footer.
3. Everything after those two keeps today's order: Total sales, Total registrations, Total insurance, Bookings, In transit, New leads, Cancelled, Damaged units, Avg manufacturing age.

Cards stay hidden for users without stock access, exactly as now.

## Technical notes

- `src/routes/c.$slug/dashboard.tsx`: reorder the `KpiCard` blocks inside the KPI grid — move the `canStocks` "Available stock" and "Aged 90+ days" cards above the `canSales` "Total sales" card. No query, calculation, or data changes; `stockKpiQuery` already returns `available` and `aged["90+"]`.
