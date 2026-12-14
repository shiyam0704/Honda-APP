# Fix the Lead Dashboard numbers

The stage cards are right; the **Retail reconciliation** panel is wrong. It says "Retails in Sales: 539 · Matched: 109 · Not in lead app: 430", which is not comparable data.

## What's actually in the data

- Sales invoices in this workspace: **539** — 435 Balu Honda, 104 Akshara Honda (plus 2 test rows).
- Imported lead-app enquiries: **433 — all Akshara Honda only.** Nothing has been uploaded for Balu Honda.
- Matching Akshara invoices on mobile number against enquiries gives exactly **102 of 104**, which is the real gap (2 invoices with no enquiry raised in the portal).

So the panel compares Akshara-only enquiries against every dealer's invoices, and its 109 "matched" is inflated because the loose name fallback matches customers across dealers.

## The fix

1. **Only reconcile dealers that have imported enquiries.** Build the dealer set from the enquiry rows in view and ignore invoices from any other dealer, so Balu Honda's 435 invoices are no longer counted as missing.
2. **Match on mobile number only** (last 10 digits). Drop the name-only fallback that produced false matches; keep name as a tie-break only when the mobile also matches.
3. **Respect the same filters as the rest of the page** — dealer, branch and the date range — and add a short caption stating which dealers and date window the comparison covers.
4. When no dealer in view has any imported enquiry, hide the panel instead of showing a misleading 0 % match.

Expected result on the current data with All Time: Retails in Sales **104** · Matched **102** · Not in lead app **2** (TN60000126V00748, TN60000126V00747).

## Note on Quotation = 0 and Booked = 0

These are correct, not a bug: the portal export only carries three sales-cycle values (Enquiry 238, Invoiced 102, Lost 93). Quotation and booking dates exist only on rows that already reached Invoiced, so no enquiry currently *sits* at those stages. I'll add a small "reached quotation / reached booking" line under the stage cards so the stage dates aren't invisible.

## Technical notes

- Changes are confined to `src/components/leads/RetailReconciliation.tsx` (dealer scoping, mobile-only match, caption) and a one-line addition under the stage cards in `src/routes/c.$slug/leads.dashboard.tsx`.
- No database or import changes.
