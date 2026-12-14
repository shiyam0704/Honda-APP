# Fix wrong executive name on Retail Units

## What's happening

Those two rows (TN14BB0226V00331 and TN14BB0226V00333) show "PVI" because the Retail Units list reads the executive name straight off the vehicle unit's imported text field, not off the invoice.

Checked in the database:

- Both invoices are correctly linked to employee RAAJINI Miss (both the employee link and the invoice's own executive text say RAAJINI).
- The two vehicle units for those frames carry `PVI` in the imported executive text field from the supplier stock file, while their employee link also points to RAAJINI Miss.

So the data is right; only the column being displayed is the wrong one. 5 units in total carry the imported "PVI" text, so this affects more than these two rows.

## The fix

In Retail Units, resolve the Executive column from the sale itself, in this order:

1. Invoice's linked employee (name from the employees table)
2. Invoice's stored executive text
3. Unit's linked executive employee
4. Unit's imported executive text (last resort only)

Sorting and the search box use the same resolved value, so filtering by executive matches what's on screen.

No data changes and no other page is touched.

## Technical detail

`src/routes/c.$slug/sales.retail.tsx` already loads invoices per unit (`invoiceByUnit`). Add an employee-name lookup (reuse `useSalesEmployees`) and a single `execOf(unit)` helper implementing the order above. Use it in the table cell, in the `executive` sort accessor, and in the search field list, replacing the direct `u.exe_name` reads.
