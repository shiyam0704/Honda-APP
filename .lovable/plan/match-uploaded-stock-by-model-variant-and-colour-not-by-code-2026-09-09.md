# Match uploaded stock by model, variant and colour — not by code

## What is actually happening

HORNET 2.0 exists in your product list, but only in two colours (R RED, ATHLETIC BLUE METALL). The upload matches rows on the supplier's product **code**, so 4 rows in the file were rejected as "unknown products":

| Code in file | Model | Variant | Colour | Rows |
|---|---|---|---|---|
| CBF190MASIDNH303 | HORNET 2.0 OBD2B | HORNET 2.0-OBD2B | MAT AXIS GRAY METALL | 2 |
| CBF125S5IDPB123 | SHINE 125 OBD2B | SHINE 125 DISC-OBD2B | PEARL SIREN BLUE-A | 2 |

Codes change from time to time, so they are the wrong thing to match on.

## Plan

1. **Add the two missing products** (manually, as part of this change): HORNET 2.0-OBD2B - MAT AXIS GRAY METALL and SHINE 125 DISC-OBD2B - PEARL SIREN BLUE-A, linked to their existing category, model, variant and colour. Their model, variant and colour already exist in the app.
2. **Change the upload matching rule**: a row matches a product by **model + variant + colour**, compared loosely (case, spacing and punctuation ignored, so "HORNET 2.0 OBD2B" and "HORNET 2.0-OBD2B" match). The code is only used as a last-resort fallback and is never a reason to reject a row.
3. **Clearer preview message**: when no product matches, the warning names the model / variant / colour that could not be matched instead of a code, so it is obvious what to create.
4. **No auto-creation** — products are only added manually in Products, as you asked. The upload just matches what exists.
5. Applies to the In Transit / supplier upload and the Stock Sync upload, so both behave the same.

## Result for this file

Re-uploading `output_-_2026-09-09T101140.916.csv` matches all 41 rows; 40 import as In Transit and 1 is skipped because that engine is already in the app.

## Technical notes

- Add the two products via a data insert into `products` for the honda workspace, reusing the existing category/model/variant/colour ids; codes set from the current supplier codes but not relied upon.
- `src/components/purchases/SupplierImportDialog.tsx`: build the lookup from `products` joined to model/variant/colour names and key it on `norm(model)|norm(variant)|norm(colour)`; keep sku/name keys as fallback. Rows carry model/variant/colour text already.
- Same lookup helper reused by `src/lib/stock-sync.ts` / `StockSyncDialog.tsx`.
- No schema change.
