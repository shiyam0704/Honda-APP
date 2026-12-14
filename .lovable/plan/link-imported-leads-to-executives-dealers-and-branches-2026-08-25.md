# Link imported leads to executives, dealers and branches

Imported enquiries currently sit outside your branch reporting. Verified in the data today:

- 1,767 imported enquiries: **0** have a branch, only **433** (Akshara rows) have a dealer.
- The 1,334 Balu rows are matched to a staff member (`dse_employee_id` filled) but carry no dealer/branch, because their division field is empty.
- The 433 Akshara rows have a dealer from the division name but **no staff match at all**, because the importer matches names exactly and the spellings differ: the file says `MAHA BHARATHI B`, 9`NALINI A`, `SNEHA S`, while staff records read `S.Maha Bharathi`, `A.NALINI`, `S.Sneha`. Honorifics ("RAAJINI Miss") and trailing dots ("STALIN .") are also in the files.

Result: the Dealer and Branch filters on Lead Data, Lead Dashboard and Executive Performance return nothing useful, and lead numbers can't be compared with sales numbers.

## What will change

**1. Smarter executive matching**
Match the file's executive name to a staff record even when the spelling style differs — ignore case, dots, extra spaces, honorifics (Mr/Mrs/Miss/Ms), and compare name words in any order so `MAHA BHARATHI B` finds `S.Maha Bharathi`. Ambiguous names (two staff sharing the same normalised name) are left unmatched rather than guessed.

**2. Branch/dealer credited the same way as sales**
Reuse the existing sales rule — the executive's branch wins:

```text
executive's branch  ->  branch from the division name  ->  none
```

Every imported enquiry gets its dealer and branch stamped from the matched executive, so lead reporting and sales reporting agree on who sits in which branch.

**3. Applied to existing and future data**

- A one-time data update fills executive, dealer and branch on all 1,767 existing enquiries.
- The Upload Lead Data screen applies the same matching on every future import, and the preview shows how many rows matched an executive and how many did not, so unmatched staff can be corrected in the Staff Directory.

**4. Lead screens become branch-aware**

- Dealer and Branch filters on Lead Data, Lead Dashboard and Executive Performance start returning correct rows.
- The Lead Data list shows the resolved Dealer / Branch instead of the raw division text.
- Executive Performance shows each executive's branch next to their name, and the executive dropdown narrows to the selected dealer/branch.
- Managers/executives keep seeing only their own scope — the same role rules already used in sales.

## Technical notes

- New `src/lib/employee-match.ts`: `normalizeEmpName()` + `buildEmployeeIndex()` returning name -> `{ id, dealer_id, location_id }`, dropping ambiguous keys.
- New `src/lib/lead-branch.ts`: `leadDealerBranchOf(row, empById)` mirroring `salesBranchOf()` in `src/lib/sales-branch.ts`.
- `src/routes/c.$slug/leads.upload.tsx`: replace the exact-name `empByName` map with the shared index; when the employee resolves, write `dse_employee_id`, `dealer_id`, `location_id`; keep `resolveDivision()` as the fallback. Add matched/unmatched counts to the preview.
- `leads.details.tsx`, `leads.dashboard.tsx`, `leads.executive.tsx`, `src/lib/lead-report.ts`: resolve dealer/branch through the shared helper (using the employees lookup) instead of reading the stored columns directly, so rows imported before the backfill still group correctly.
- Backfill: one data-only update joining `lead_enquiries.dse_name` to `employees` on the normalised name, setting `dse_employee_id`, `dealer_id`, `location_id`. No schema change needed — all three columns already exist.