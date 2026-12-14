# Update BH records to match the uploaded files

The uploaded reports are for **BH**:

- Stock file: **630 bikes** — 549 received and 81 in transit
- Retail file: **326 sales** from 01-09-2026 through 21-09-2026
- App now: **650 stock bikes** and **303 matching live invoices** for that period

The difference is fully accounted for: three bikes are absent from the app, while 23 bikes still in app stock were sold in the retail file.

## Updates

1. **Add the three missing stock bikes first**
   - Add `ME4JC85MJTG203468`, `ME4JC85MJTG203472`, and `ME4JC85MJTG203474` to BH as **In Transit**.
   - Copy their engine, model, variant, colour, load, HMSI invoice, dispatch, transporter, and other available details from the stock file.
   - Link them to the existing matching product; do not create duplicate catalogue entries.

2. **Add the 23 missing sales**
   - Match each retail row by frame number and invoice number.
   - Create only the 23 invoices absent from the app, using the file’s invoice date, customer, invoice number, and the bike’s existing branch.
   - Mark each linked bike sold and set its sold date to the invoice date.
   - Close any live allocation for that bike through the normal sale process; preserve the booking/customer relationship.
   - Leave the 303 already-correct invoices unchanged.

3. **Do not overwrite unrelated records**
   - Do not cancel app invoices merely because they fall outside this report’s date range.
   - Do not change committed bikes that are not one of the 23 matched sales.
   - Treat the stock file’s **Current Main Dealer Code** as authoritative for BH; retain the original selling-dealer details as source information.

4. **Verify the final result**
   - Stock reconciliation: **630 bikes**, split into **549 received** and **81 in transit**, with no unexplained missing or extra frames.
   - Retail reconciliation: **326 live invoices matched**, all invoice numbers, frames, and dates correct.
   - Confirm the three newly added bikes remain in transit and no transit bike has a sold date unless it has an invoice.

## Technical notes

- Use the existing stock and retail reconciliation operations so normal audit and stock-transition rules run.
- Apply stock additions before sales because retail creation requires the frame to exist.
- No schema or interface changes are required for this update.
