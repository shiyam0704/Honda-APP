# Product Active / Inactive control

## What you get

1. An **Active / Inactive** switch when creating or editing a product.
2. Inactive products stop appearing anywhere downstream — Stock Search tiles, Capture Lead, Bookings, Allocations, Invoices — while their history stays intact.
3. The DIO 125 "PARL DEP GROND GRY+G" tile from your screenshot is cleaned up.

## 1. Products page

- Add an Active switch to the New / Edit Product dialog (defaults to Active).
- Show an "Inactive" badge in both list and grid views, with the card dimmed.
- Add a Status filter (All / Active / Inactive) to the products toolbar; default shows Active first, inactive listed at the bottom.

## 2. Hiding inactive products everywhere

- **Stock Search / Current Stock:** only active products are used for photos and tiles. A model / variant / colour tile is hidden when it has no physical units and no active product behind it — so obsolete colours no longer show as "0 available".
- **Vehicle pickers** (Capture Lead, Booking, Convert-to-Booking, Allocation, Invoice): when a variant has products defined, the colour list is limited to colours that still have an active product for that variant. Variants with no product rows keep their current behaviour so nothing breaks.
- Units that already exist for an inactive product still show in stock (a real bike is still a real bike) — only the empty catalog entries disappear.

## 3. Data clean-up for the screenshot tile

The tile is DIO 125 STD 3D EMBLEM-OBD2B in colour "PARL DEP GROND GRY+G" — a stale colour name for that variant, which is why it reads 0 available while the real stock sits under "PEARL DEEP GROUND GR" (6 live units).

- Move the one draft booking (Ramadoss) to colour **PEARL DEEP GROUND GR** on the same variant, keeping customer, date, executive and status unchanged.
- Mark the duplicate legacy product row **"DIO 125 STD 3D EMBLEM -Pearl Deep Ground Gr"** inactive so one active product remains for that variant + colour.
- No stock, invoice or registration data is touched.

## Technical notes

- `products.active` already exists in the database — no schema change needed.
- Edits: `src/routes/c.$slug/products.tsx` (form field, badge, status filter), `src/components/stocks/CurrentStockView.tsx` (filter product queries to active, suppress empty catalog-only tiles), `src/components/app/VehicleFields.tsx` (optional variant-scoped active-product colour filtering), and the sales dialogs that consume the cascade.
- Booking move and product deactivation run as data updates.
