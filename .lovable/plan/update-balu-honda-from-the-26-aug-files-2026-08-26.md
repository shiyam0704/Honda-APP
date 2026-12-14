# Update Balu Honda from the 26-Aug files

Three files uploaded: the August retail report (MAIN SHEET, 493 invoices, 01–25 Aug,
all BALU AUTOS, no duplicate invoice numbers or frames), the 26-Aug stock report
(666 units: 506 Received-OK + 160 In Transit) and the August insurance data
(3 sheets: Royal Sundaram 63, Reliance 326, Oriental 88).

## Gap vs the app today (checked)

| | Report | App |
|---|---|---|
| August invoices | 493 | 494 |
| Stock (not sold) | 666 | 551 |
| In Transit | 160 | 40 |
| Insurance policies for Balu | 477 | 353 |

- **1 invoice missing**: `TN14000226V02197` (25-Aug, MADURAIVEERAN, DIO STD-OBD2B
  I RED-M, frame `ME4JK420HTG062916` — that unit is currently only *allocated* in the app).
- **2 app invoices not in the report**: `TN14000226V02099` is already cancelled (fine),
  and `TN14000226V02198` is dated 26-Aug, i.e. after the report cut-off — kept.
- **121 frames in the stock report are not in the app** (120 In Transit, 1 at MAINLOCATION).
- **8 app units are absent from the stock report** — 6 are allocated and 2 are available.
- **2 report frames are marked Sold in the app.** One (`ME4JK362BTG133985`) belongs to the
  26-Aug invoice, so the report is simply older. The other (`ME4JK430FTG265855`) is held by a
  **test invoice with no invoice number and customer "dfsdf"** dated 17-Aug.
- Insurance: 19 Royal Sundaram and 109 Reliance policies are new; the Oriental sheet has
  policy number + name + mobile only (no chassis), 68 of its 88 rows match an August invoice
  by mobile.

## What the update will do

1. **Stock sync**
   - Create the 121 missing units (120 In Transit with their HMSI load reference, 1 at
     MAINLOCATION) with model / variant / colour / product links, model code, MTOC, HSN,
     manufacturing, dispatch and MRN dates, executive and booking info from the file.
   - Refresh location, status, executive, customer name, ages and sub-status for every
     matched frame, so branch-wise stock and ageing KPIs are correct.
   - Balu In Transit goes from 40 to 160; total non-sold stock reads 666 (plus anything
     invoiced after the report date).
   - The 8 units not in the report are **left as they are and listed for review** —
     6 are allocated to customers and would be wrong to remove.

2. **Retails**
   - Add invoice `TN14000226V02197` with customer, executive, purchase type, financier,
     hypothecation, booklet and reference, and mark frame `ME4JK420HTG062916` Sold.
   - Refresh the 492 existing August invoices where the report differs (executive, purchase
     type, financier, hypothecation, booking date/reference). Matching on invoice number,
     so nothing duplicates.
   - Delete the test invoice ("dfsdf", no number) and return `ME4JK430FTG265855` to
     Available so it matches the stock report.

3. **Insurance**
   - Add the 128 new policies (19 Royal Sundaram, 109 Reliance) linked to their invoice and
     vehicle unit by chassis number, with agency name and policy number.
   - Add the Oriental policies matched by customer mobile to the August invoice (68 of 88);
     the 20 that match no August invoice are reported, not guessed.
   - Existing 353 policies are left untouched apart from filling a blank policy number.

## Verification afterwards

Report back: Balu August invoice count (expected 494 — 493 from the report plus the 26-Aug
one), invoices with no executive (expected 0), stock available vs in transit
(expected 506 / 160 minus anything invoiced since), insurance rows added, and any
frame or policy that could not be matched.

## Technical notes

- Data-only change; no application code is modified.
- Keys: `sales_invoices.number`, `vehicle_units.frame_number` (upper/trim),
  `customers.mobile`, `sales_insurances.chassis_no` / `policy_number`.
- Dealer Balu Honda `e20b4c07…` in workspace `221e664a…`; branches resolved from the
  report LOCATION text against `locations.code`; unmatched location names reported.
- Missing catalog rows (model / variant / colour / product) created on demand so no unit
  is imported unlinked.
