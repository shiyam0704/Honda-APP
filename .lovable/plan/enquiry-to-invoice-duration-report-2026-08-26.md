# Enquiry-to-Invoice Duration Report

## What the data says today (checked before planning)

- Invoices (non-cancelled): 604 for Balu Honda, 2 for the demo workspace. Akshara Honda has **no invoices** loaded.
- Imported app enquiries: 1,767 rows, **all Balu Honda**. Akshara Honda has **zero imported enquiries**, so it cannot appear in this report until its Honda exports are uploaded.
- Matching invoices to enquiries by mobile number (last 10 digits): **104 of 604 invoices (17%)** find an enquiry with an enquiry date. The rest have no matching app enquiry.
- For those 104 matched: average 0.7 days, median 0 days, max 25 days, no negative values.
- Within the enquiry file itself (enquiry date to portal invoiced date, 560 rows): average 0.8 days, median ~0.06 days.

Meaning: most enquiries are being logged in the Honda app at (or just after) the moment of invoicing, so the true "first enquiry to invoice" journey is only visible for a small slice of customers. The report must show coverage honestly rather than publishing a misleading "0 day" average.

## The report

New page: **Leads > Enquiry to Invoice** (sits with the other lead reports, separate from Sales).

Top cards
- Invoices in range, matched to an app enquiry, and match coverage %.
- Average days, median days, fastest and slowest — computed only on matched invoices.
- Same-day share (0 days) called out separately, so walk-in style entries do not distort the average.

Buckets chart
- Same day, 1-3, 4-7, 8-15, 16-30, 31-60, 60+ days.

Detail table (searchable, sortable, exportable to CSV)
- First enquiry date, invoice date, days taken, customer name, mobile, model/variant, executive (from allocation/invoice, falling back to enquiry DSE), branch, invoice number.
- A toggle to show **unmatched invoices** so the team can see which customers were never logged as enquiries.

Filters, matching the sales dashboard: date range (defaults to this month, applied on invoice date), dealer, branch, executive. Role scoping stays as it is elsewhere — executives see their own, managers their branch/dealer.

## Technical notes

- New helper `src/lib/enquiry-to-invoice.ts`: loads non-cancelled invoices and lead enquiries through the existing paged query helper, normalises mobiles with `normMobile` from `lead-enquiries.query.ts`, and joins on last-10-digit mobile, taking the **earliest** enquiry date per customer. Where an invoice already carries `captured_lead_id`/booking linkage, that link wins over the mobile match.
- New route `src/routes/c.$slug/leads.duration.tsx`, reusing `DateRangeToolbar`, `KpiCard`, `ChartCard` and the responsive chart sizing helpers already used by the lead dashboard.
- Nav entry and role permission added alongside the existing lead report entries.
- Duration = invoice date minus first enquiry date, in whole days; negative results (enquiry logged after invoice) are shown as 0 and counted in a small "logged after invoice" note.
