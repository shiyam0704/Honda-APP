# Why reconciliation can't update, and where the stock/retail gaps come from

I compared your two uploads for Balu Honda against the app:
630 stock rows in the file, 326 retail rows, 572 bikes the app still counts as stock.

## 1. The screen can't apply because the frame column is never read (the blocker)

In your screenshot the **Frame # column is empty on every row**, and each row says
"Frame is not in app stock — fix stock first". That note is wrong — all 23 frames
exist in the app.

The retail report's column heading is `Frame ` (with a trailing space). The reader
looks for "frame #", "frame no", "frame number", "chassis no" — plain "frame" is not
in the list, so the frame is read as blank. With no frame, the screen can't link the
row to a bike, so it refuses to create the invoice.

The 303 rows that matched did so on invoice number alone; the 23 unmatched rows had
nothing left to match on.

**Fix:** accept `Frame`, `Frame No.`, `Chassis`, `Chassis #` and similar spellings, and
ignore trailing spaces in headings. The same alias list is used by the stock and
insurance uploads, so all three benefit.

## 2. The 21-09-2026 sales are genuinely missing from the app (23 bikes)

Invoice numbers TN14000226V02528–02547 and TN14BA0226V00257/258/259, all dated
21-09-2026, have no invoice in the app. The same 23 bikes are still sitting in stock
as Available or Allocated — and they are exactly the 23 bikes the stock file no longer
lists. "Stock in the app that isn't in the file" and "retail with no stock movement"
are one single cause.

Once fix 1 is in, these 23 become tickable and applying them creates each invoice and
marks the bike sold on 21-09.

## 3. Three bikes were dropped by the upload without anyone being told

ME4JC85MJTG203468, ME4JC85MJTG203472, ME4JC85MJTG203474 have no record anywhere in
the app — no bike, no purchase line, no history entry.

What I confirmed:

- All three are on load 2609-3F-02424, HMSI invoice 3F2026026989, truck NL01AE5482,
  dispatched 21-09-2026 — the same consignment as 37 other bikes.
- That upload ran on 22-09 at 07:17 and created 77 bikes: 40 of 40 from the other
  load, but only 37 of 40 from this one. The three left out are the only
  SHINE 125 DISC-OBD2B / PEARL SIREN BLUE-A bikes in the whole upload.
- Their frame and engine numbers are unique — nothing in the app clashes with them, so
  they were not skipped as duplicates.
- The file itself is clean: all three rows are complete and correctly laid out.
- Today the catalogue does have SHINE 125 DISC-OBD2B / PEARL SIREN BLUE-A, so the
  upload would accept them now.

The upload screen drops a row when it cannot tie it to a product, shows a small amber
note, and still lets you press Import — so the three vanished silently. Whether the
product was missing or inactive at 07:17 cannot be proven after the fact; that is why
step 1 below is to re-run the same file and read the preview, which names the exact
reason per row.

Fix so this cannot repeat:

- List every skipped row with its frame number and reason, and require a tick to
  confirm before importing when any row would be dropped.
- Offer that skipped list as a download, so nothing leaves the screen unrecorded.
- Then bring the three bikes in through stock reconciliation as in-transit.


## 4. 78 bikes are on the floor in the file but "In Transit" in the app

Receipt was never confirmed after the transit upload. On top of that, today's upload
(07:17) wrote a **sold date of 22-09-2026 onto these brand-new in-transit bikes** —
they are not sold, so date-based sales reports can pick them up wrongly. That is a
defect in the upload, not a data-entry gap.

No bike sat under the wrong dealer, and no retail row pointed at a frame missing from
the app.

## What I will do

1. Read the frame column correctly (extra headings + trailing-space tolerance) so the
   23 rows show their frame and become applyable.
2. Make the stock upload show every skipped row with its reason, ask for confirmation
   before importing when rows would be dropped, and allow downloading that list.
3. Stop the import writing a sold date onto in-transit bikes, and clear the sold date
   on the 78 affected bikes.
4. Then, from the screens: create the 23 missing 21-09 sales, add the 3 missing bikes,
   and confirm receipt of the 78 in-transit bikes.
5. Re-run both comparisons; expected result is no differences other than bikes
   received after the file snapshot.

## Technical notes

- `src/lib/retail-recon.ts` `ALIASES.frame_number`: add `frame`, `frame#`, `frame no.`,
  `chassis`, `chassis #`; `pick()` already lowercases/trims, so the trailing space is
  handled once the bare token exists. Mirror the same additions in
  `src/lib/stock-sync.ts` and `src/lib/insurance-recon.ts` alias lists.
- Add a unit test in `src/lib/retail-recon.test.ts` using the `Frame ` heading to lock
  the behaviour in.
- `SupplierImportDialog.tsx` already computes `noProductRows`, `missingLinkRows`,
  `dupRows`, `dupInFileRows`, `noEngineRows` but only summarises them; render them as a
  per-frame list, gate the Import button behind an acknowledgement checkbox when any is
  non-empty, and add an Excel download of the skipped rows.

- Wrong sold date comes from the supplier/transit import path (`src/lib/stock-sync.ts`
  / `SupplierImportDialog.tsx`) populating `sold_date` from the dispatch date; it must
  stay null unless an invoice exists. One-off update clears `sold_date` where
  `vehicle_status = 'In Transit'`.
- Steps 3 use the existing screens (`uploads_.stock.tsx`, `uploads_.retail.tsx`); no
  schema change, nothing written until rows are ticked and applied.
