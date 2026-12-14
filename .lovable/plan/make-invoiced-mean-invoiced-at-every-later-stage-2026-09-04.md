# Make "invoiced" mean invoiced at every later stage

## The shop process we are locking in

- A bike is stock while it is only booked or allocated.
- The moment an invoice is raised the bike is sold and leaves stock.
- Insurance and registration are steps that happen after the sale. They never change the fact that the bike is already sold and already a retail.

## What is right today

Checked in the data: every live invoice's bike is already marked Sold, all invoices sit at "invoiced"/"paid", and no bike is Sold without a live invoice. So the current numbers are correct — the risk is that nothing enforces this, and retail reconciliation reads invoices alone with no view of what happened after them.

One stray record exists: 1 insurance entry whose invoice is cancelled or gone. It should be cancelled too.

## What to change

1. Retail reconciliation counts a bike as retailed from the invoice, regardless of later stages
   - Alongside each invoice, load whether insurance and registration exist for it, and show that as a small "Insurance / Registration" marker on each compared row.
   - A bike that already carries insurance or registration can never be reported as "not invoiced in app" — if the file lacks it, it is flagged for review, never treated as missing.

2. Safer actions in reconciliation
   - Creating a missing invoice is blocked when that bike already has a live invoice or is already Sold, with the reason shown.
   - Cancelling an "in app, not in file" invoice warns first when insurance or registration exist, and continues to cascade Registration → Insurance → Invoice through the existing cancel logic.

3. Keep the rule true everywhere
   - One shared rule: a bike with a live invoice is Sold and out of stock, no matter what insurance or registration say.
   - Insurance and registration screens never touch the bike's stock status.
   - Fix the one orphan insurance record so it is cancelled with its invoice.

## Technical notes

- `src/lib/retail-recon.ts`: extend `ReconInvoice` with `hasInsurance` / `hasRegistration`; use them to downgrade "missing" to review-only and to gate `create`/`cancel` flags.
- `src/routes/c.$slug/uploads_.retail.tsx`: fetch `sales_insurances(invoice_id)` and `sales_registrations(invoice_id)` for the dealer, map them onto invoices, surface the stage markers, and extend the confirm dialog copy when downstream stages are affected.
- `src/lib/record-status.ts`: add `isRetailedInvoice` (live, non-draft) as the single predicate reconciliation and dashboards share.
- `src/lib/stock-fields.ts`: `unitBucket` stays as is — `isSold` already wins over booked/allocated; add a short comment recording that insurance and registration do not alter the bucket.
- Data: cancel the single insurance row whose parent invoice is cancelled/missing.
- No schema changes, no write-offs.
