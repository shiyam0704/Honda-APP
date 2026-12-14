# Current Stock check — colours, dates and conditions

## What I checked

I compared the uploaded `Current_Stock_11.09.2026.csv` (579 rows, all "Available",
574 of them Balu / TN140002) against what the app currently holds.

Confirmed findings:

- **Colour is taken from the matched product, not from the file.** The frame you
  raised earlier, `ME4JK364FTG022777`, is `PEARL SIREN BLUE-A` (code PB123) in the
  file but is stored in the app as `REBEL RED METALLIC 2`. Its history shows no
  later colour edit — it was saved with the wrong colour when it was first brought in
  on 26-08-2026.
- **Duplicate products are the cause.** The same model + variant + colour exists more
  than once in Products (e.g. ACTIVA STD-OBD2B + PEARL SIREN BLUE-A exists three
  times with different codes). When a combination is duplicated, the matcher treats
  it as ambiguous, drops it, and falls back to the supplier code — which can land on
  a different product, and the unit then inherits that product's colour.
- **Counts drift slightly.** Balu shows 582 available/allocated units against 574 in
  the file, and per-colour counts differ by a few in eight colours (Siren Blue 120 vs
  121, Precious White 53 vs 51, Decent Blue 35 vs 37, Deep Ground Grey 9 vs 7,
  Rebel Red 30 vs 29, and so on).
- **Status text is inconsistent.** The same condition is stored with different
  spellings — `Available` / `available`, `Allocated` / `allocated` — so any check
  that compares status text can miscount.
- Dates themselves read correctly (day-first) for the rows I sampled.

## What to build

1. **Stock file audit (new screen under Stocks)**
   - Upload a Current Stock file, pick dealer, and get a line-by-line comparison
     against the app: colour differs, manufacturing date differs, dispatch date
     differs, in the app but not in the file, in the file but not in the app.
   - Results shown as a table with counts per issue type, downloadable to Excel.
   - A single "Apply corrections" action that updates colour and dates on the
     mismatching units from the file, with a confirmation summary before applying.

2. **Stop future wrong colours**
   - When the supplier/stock file gives a colour, that colour wins: the unit stores
     the file's colour name and the matching catalogue colour, even when the product
     link is ambiguous.
   - Ambiguous rows are reported in the import summary as "duplicate product —
     please merge", instead of silently falling back to a supplier code.

3. **Clean up duplicate products and status text**
   - One-off data cleanup: report duplicate model+variant+colour products so they can
     be merged, and normalise vehicle status casing to a single spelling.

## Technical notes

- New route `src/routes/c.$slug/stocks.audit.tsx` reusing `parseSupplierFile` and the
  existing dealer/branch scope pattern; results computed client-side against
  `vehicle_units` (frame, colour_id, colour_name, manufacturing_date, dispatch_date,
  vehicle_status).
- `src/lib/product-match.ts`: colour resolution moves off the product; add a colour
  lookup by name (and code where present) so `colour_id` / `colour_name` come from
  the file. Ambiguity is surfaced, not silently resolved by SKU.
- `src/lib/stock-sync.ts` and `SupplierImportDialog.tsx` use the same colour rule.
- Migration only for the status-casing normalisation on `vehicle_units`; no schema
  change. Colour corrections run through the audit screen so you can review first.
