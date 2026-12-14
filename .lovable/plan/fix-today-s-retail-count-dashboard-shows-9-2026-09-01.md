# Fix today's retail count (dashboard shows 9)

## Why the dashboard shows 9

The dashboard is counting correctly. The database really holds 9 live invoices dated 01-Sep-2026 in this workspace — 8 under Balu Honda and 1 under Akshara Honda (both dealers share one workspace, so an unfiltered dashboard adds them together).

Expected: Balu 3 + Akshara 1 = 4. Five Balu invoices carry today's date but older portal numbers — catch-up entries typed today for earlier sale dates.

## The change (data only)

Move these five Balu Honda invoices to **31-Aug-2026**:

| Number | Customer | Branch |
| --- | --- | --- |
| TN14000226V02270 | VENKATESAN | Thanjavur |
| TN14000226V02282 | VASANTHAM TRADERS | Thanjavur |
| TN14BB0226V00361 | SENTHILKUMAR RUTHIRAPATHY | Peravurani |
| TN14BB0226V00362 | MOHAMED SATHIK JAMALUDEEN | Peravurani |
| TN14BA0226V00235 | VENNILA RAJA | Ayyampettai |

Left untouched as today's real sales: TN14000226V02284, TN14000226V02285, TN14000226V02286 (Balu) and TN60000126V00884 (Akshara).

After the change: Balu Honda 3 retails today, Akshara Honda 1, dashboard total 4; 31-Aug rises from 29 to 34 for Balu.

## Technical notes

- Data-only update via run_sql, no schema or code change.
- Update `sales_invoices.invoice_date` to `2026-08-31` for the five ids, and keep the linked vehicle units' sold/retail date stamp aligned with the new invoice date.
- The existing audit trigger on `sales_invoices` records each change automatically, so the edits show up in the Sales Audit page.
