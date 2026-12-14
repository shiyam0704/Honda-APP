# Stock & Retail reconciliation upload

Add two new upload options in the Upload menu so you can drop in the HMSI opening-stock file and the monthly retail report yourself, see exactly how the app differs from the file, tick the rows you want, and apply only those.

## What you get

Upload hub gains two cards next to Lead Upload and In-Transit Upload:

- **Stock Reconciliation** — upload the OPENING_STOCK / STOCK_REPORT file
- **Retail Reconciliation** — upload the MONTH RETAIL REPORT file

Each opens its own page with the same three-step flow:

```text
1. Pick dealer + upload file  ->  2. Difference report (grouped, tick rows)  ->  3. Apply selected
```

### Stock reconciliation report groups

- **Branch mismatch** — frame is in a different branch in the app than in the file
- **Status mismatch** — file says In Transit, app says on floor (or the reverse)
- **Missing in app** — frame in the file with no unit record
- **Extra in app** — free unit in the app that is absent from the file (write-off candidates)
- **Already sold / allocated** — listed separately and never auto-changed

Frames that are sold, invoiced or have a live allocation are shown read-only, so a reconciliation can never silently release a customer's bike.

### Retail reconciliation report groups

- **Missing invoice** — retail row in the file with no matching invoice number in the app
- **Date mismatch** — invoice exists but the invoice date differs (file date wins, since invoice date is the sale date)
- **Number/frame mismatch** — same frame invoiced under a different number
- **Extra in app** — live app invoice in the period that is not in the file
- **Cancelled** — listed for information only, never changed

### Applying

Every row has a checkbox (with select-all per group). "Apply selected" writes only the ticked rows, shows a per-row success/failure summary, and records the change in the audit history the same way manual edits do. Nothing is written until you press Apply.

A summary of the full comparison can be downloaded as Excel before or after applying.

## Technical notes

- New routes `src/routes/c.$slug/uploads.stock.tsx` and `uploads.retail.tsx`, linked from `src/routes/c.$slug/uploads.tsx` (guarded by `stocks.manage` / `purchases.data.manage` and `sales.invoices.manage`).
- Parsing reuses the existing XLSX reader used by the in-transit importer; column detection is header-name based (Frame/Chassis, Engine, Model, Variant, Colour, Branch/Location, Physical Status, Invoice No, Invoice Date, Customer) so minor header changes still match.
- Diff logic goes into `src/lib/stock-recon.ts` and `src/lib/retail-recon.ts` as pure functions (frame-number keyed for stock, invoice-number + frame keyed for retail) with unit tests, so the comparison rules are testable and reused by the download.
- Stock apply reuses the existing unit-update paths (branch move, transit normalisation, write-off) and honours the "in transit excludes location/received date" rule; retail apply reuses the invoice update path plus `sold_date` mirroring of invoice date.
- Committed frames (sold / invoiced / live allocation) are excluded from the applyable set, matching the safeguards used in previous reconciliations.
- No schema changes.
