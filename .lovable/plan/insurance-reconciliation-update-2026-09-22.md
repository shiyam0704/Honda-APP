# Insurance Reconciliation & update

A third reconciliation option next to Stock and Retail: upload the monthly insurer report, see where the app's insurance records differ, tick the rows you want, and apply.

## The sample file

`SEPTEMBER_MONTH_REPORT.xlsx` has one sheet per insurer plus a small "by party" list:

| Sheet | Rows | Has chassis? | Key fields |
|---|---|---|---|
| ORIENTAL | 100 | No | customer name, mobile, policy number, date |
| RELIANCE | 218 | Yes | chassis, engine, policy no., start date, customer |
| ROYAL | 10 | Yes | chassis, engine, policy, inception date, holder |
| BY PARTY | 3 | No | customer name + insurer name only |

Every sheet uses different column names, so the reader matches by meaning (chassis / policy / date / customer / mobile), and the sheet name becomes the agency.

## How rows are matched

1. Chassis number against the vehicle on the invoice — the strongest match (Reliance, Royal).
2. Where there is no chassis (Oriental), customer name plus mobile number against the sale's customer.
3. Policy number against an existing insurance record, so a policy is never added twice.

## What the report shows

- **Not in app** — policy in the file with a matched sale but no insurance record yet. Applying creates it (policy number, policy date, agency, customer, branch, chassis/engine from the vehicle, linked to the invoice, status Active) so the sale moves Invoice → Insurance and the Register button appears.
- **Policy number differs** / **Policy date differs** / **Agency differs** — applying updates the app record to the file value.
- **Insured outside (by party)** — the three names from the BY PARTY sheet. Applying records an insurance entry with that insurer name, no policy number, status Applied.
- **No matching sale** — policy in the file whose chassis or customer is not an invoiced vehicle in the app. Review only, with the reason shown.
- **In app, not in file** — live policies for the file's period that the report does not contain. Review only; nothing is cancelled.

Every row has a tick box with select-all per group, a confirmation before applying, and the full comparison can be downloaded as Excel. Nothing is written until Apply.

## Where it lives

A new "Insurance Reconciliation" card on the Upload page (visible with the insurance-manage permission), opening `/c/$slug/uploads/insurance` with the same three-step flow as the other two: pick dealer → upload file → tick and apply.

Any agency name in the file that is not yet in Insurance Agencies settings is added, so the dropdown stays consistent.

## Technical notes

- New `src/lib/insurance-recon.ts`: header aliases per insurer layout, multi-sheet reading via the existing `readSheetRowsByHeader` (extended to return every matching sheet, not just the first, with the sheet name carried through as the agency), day-first date parsing reusing `parseRetailDate`, and a pure `reconcileInsurance()` diff with unit tests, mirroring `retail-recon.ts`.
- New route `src/routes/c.$slug/uploads_.insurance.tsx` modelled on `uploads_.retail.tsx`: loads invoices, units, customers and `sales_insurances` for the dealer, renders `ReconGroup` per kind, applies inserts/updates through `sales_insurances`.
- Name+mobile matching normalises case/spacing and strips non-digits, last 10 digits compared; ambiguous matches (same name, several sales) stay review-only.
- Card added to `src/routes/c.$slug/uploads.tsx`; route permission added in `src/lib/nav.ts` under `sales.insurance.manage`.
- No schema changes; existing audit triggers record who applied what.
