# Remove Quotation from Executive Performance

Quotation shows in two places on the Executive Performance page; remove both.

## Changes

1. **Stage breakup card** (`src/routes/c.$slug/leads.executive.tsx`)
   - Drop the Quotation tile from the five-tile breakup, leaving Enquiry, Booking, Invoiced, Lost.
   - Enquiries sitting at quotation stage are counted under Enquiry instead of disappearing (same treatment the executive detail page already uses), so the tiles still add up to the total.

2. **Executive leaderboard** (`ExecScorecard`)
   - Pass `showQuotation={false}` so the Quotation column and its total disappear; the rest of the leaderboard is unchanged.
   - Clean up the now-unused quotation counting in the page.

## Out of scope

- Lead Dashboard (Quotation already removed there).
- Executive detail page (already shows no Quotation).
- No data, filter or date changes.

## Technical details

- `src/routes/c.$slug/leads.executive.tsx`: replace `STAGE_KEYS` in the stage breakup with a list excluding `quotation`; make `stageCounts` fold quotation rows into `enquiry`; pass `showQuotation={false}` to `ExecScorecard`; drop unused `quotation` accumulators in `totals`/`stageCounts`.
- `ExecScorecard.tsx` already supports `showQuotation` — no change needed there.
- Verify with `bunx tsgo --noEmit` and `bunx vitest run`, plus a browser check of `/c/honda/leads/executive`.
