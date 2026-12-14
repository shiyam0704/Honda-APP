# Standardize Purchase Vehicle Categories

## Goal
Treat factory codes and full category names as the same category throughout Purchases:

- `MC` and `Motorcycle` → **Motorcycle**
- `SC`, `Scooter`, and `Scooters` → **Scooter**
- `EV` and `Electric Vehicle` → **Electric Vehicle**

## Changes
1. Add one shared category normalizer so every purchase screen, filter, chart, and Excel download uses the same three display names.
2. Update **Purchase Action Board** grouping so demand, old stock, purchases, sales, and future purchases for the same model never split because one source says `SC` and another says `Scooter`.
3. Apply the same normalization to **Future Stock**, **Load Plans**, and load-plan uploads, including category filters and exported files.
4. Prefer the product catalogue category when a model is matched; use the code mapping only as a fallback. Leave unrelated legacy codes unchanged rather than guessing their category.
5. Normalize existing purchase-related category values so old and newly uploaded records behave consistently.
6. Add focused tests for all aliases and verify the Purchase Action Board shows only one category per model.

## Technical details
- Keep category conversion in one reusable utility rather than duplicating mappings across pages.
- Preserve model, variant, colour, quantities, dealer ownership, and financial-data exclusion unchanged.
- Any database cleanup will update category labels only; no purchase, stock, enquiry, sales, or load-plan rows will be deleted.
