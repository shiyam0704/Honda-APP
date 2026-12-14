# Automatically archive completed sales records

## Archive rule

- Keep **the current calendar month** visible in normal sales and stock screens.
- Keep **every incomplete transaction visible**, regardless of age.
- A sale becomes eligible only when:
  - its registration status is **Registered**;
  - its invoice and vehicle are linked and active;
  - the registration date is before the first day of the current month in India time.
- Apply this consistently to all dealers and branches.
- Current data shows **405 records** meet this rule now. The 45 registrations still at **Applied** remain active.

## Safe archive behavior

- Archive instead of deleting, preserving audit history, reports, customer history, and service history.
- Archive the completed sale chain together: booking, allocation, invoice, insurance, registration, and sold vehicle unit.
- Do not archive customer master records or service records; they remain available for future service and contact work.
- If any required step is incomplete, keep the entire chain in normal operational screens.

## Automatic monthly process

- Add an archive date to the linked sales and vehicle records.
- Add one protected database operation that finds eligible records and archives the whole linked chain together.
- Run it automatically once at the start of each month.
- Make it safe to rerun: already archived records are skipped, and partial chains cannot be archived accidentally.
- Backfill the 405 currently eligible completed sales after deployment.

## App changes

- Exclude archived records from normal stock, bookings, allocations, invoices, insurance, registrations, retail, reconciliation, and pending-work screens.
- Add a permission-controlled **Sales Archive** tile and page.
- Provide all-time search by customer, mobile, invoice, registration, frame, or engine number, with dealer, branch, and month filters.
- Show the linked sale journey in one read-only result: vehicle, customer, booking, allocation, invoice, insurance, and registration details.
- Keep date-range dashboards and historical reports accurate by including archived completed records where they are reporting historical activity rather than pending work.

## Verification

- Confirm all 405 eligible records move out of operational lists and appear in Sales Archive.
- Confirm current-month completed records remain visible until next month.
- Confirm all 45 incomplete registrations and every other incomplete sale remain visible.
- Confirm stock totals exclude archived sold units, historical sales reports retain their totals, and archived records cannot be edited or cancelled from normal screens.

## Technical details

- Use a schema migration for archive fields, indexes, the transactional archive function, permissions, and the monthly schedule.
- Use India month boundaries for eligibility.
- Preserve existing row security and workspace/dealer scope on the archive page.
