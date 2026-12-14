# Balu Honda retail count: why the app shows one extra

## Confirmed cause

Comparing your file (507 rows, Aug 1-26) invoice-by-invoice with the app:

- Every one of the 507 file invoices exists in the app.
- The app has exactly one invoice the file does not: **TN14000226V02099**, dated Aug 19, customer RAMADOSS SUBRAMANIAN, frame ME4JK442GTW057898.
- The same customer/mobile (9843398321) also has **TN14000226V02130**, Aug 21, frame ME4JK442GTW058002 — that one *is* in the file. Both rows were created in the same entry batch on Aug 22, so V02099 is a duplicate entry for the same customer against a different frame.
- Frame ME4JK442GTW057898 appears nowhere in the file, yet its unit is marked Sold in the app, so it is wrongly out of stock.
- Today's two invoices (V02209, V02210) are both valid, as you confirmed.

Separately: invoice **TN14000226V02154** (RAVICHANDRAN, Aug 22) has no branch set, so it drops out of every branch-wise chart even though it counts in the total. The file shows it under the main dealer network TN140002 (Thanjavur).

## Fix

1. Delete invoice TN14000226V02099 and its customer link, using the standard stage-rollback: unit ME4JK442GTW057898 returns to Available (physical status cleared), and any linked booking/lead for it reopens.
2. Set the branch of TN14000226V02154 to Balu Honda Thanjavur.
3. Verify afterwards: August retails = 509 (507 through Aug 26 + 2 today), branch totals sum to the same 509, and Balu available stock increases by one unit.

## Technical notes

- Match key used for the comparison was the invoice number; frame numbers were cross-checked for the extra row.
- No code or schema changes — this is a data correction on `sales_invoices` and `vehicle_units`.
