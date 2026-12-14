# Products menu: Details, Catalogue, Selling Points, Offers

## What you will see
Products opens as a tile menu (same style as Sales/Stock) with four tiles:

1. **Product Details** – the current products page, moved here unchanged, opening in **list view** by default (card view still available).
2. **Product Catalogue** – picture cards, one per model: photo, category, variants, colour swatches and price range. Search and category filter. Tap a card for a detail view. Editors can upload/replace a model photo and a short description.
3. **Unique Selling Points** – pick a model to see its selling points (title + short note, ordered). Editors add, edit, reorder and delete points. A **Compare** tab puts 2–3 models side by side: price, variants, colours and their selling points.
4. **Offers** – list of offers with title, models covered (or all), discount amount, start and end date, notes. Status is worked out automatically: Upcoming / Active / Expired. Filters by status and model; Excel download. Editors add, edit, delete.

## Who can do what
New switches in Roles & Permissions (Admin gets all on; others view only by default):
- Catalogue: view / manage
- Selling points: view / manage
- Offers: view / manage

## Technical details
- Routes: `products.tsx` becomes a layout with `<Outlet />`; new `products.index.tsx` (tiles), `products.details.tsx` (existing page, default view "list"), `products.catalogue.tsx`, `products.usp.tsx`, `products.offers.tsx`. ROUTE_PERMISSIONS updated.
- DB migration:
  - `vehicle_models` add `image_url`, `description`.
  - `product_usps` (workspace_id, vehicle_model_id, title, detail, sort_order, timestamps).
  - `product_offers` (workspace_id, title, model_ids uuid[] (empty = all models), discount_amount, start_date, end_date, notes, active, timestamps).
  - GRANTs, RLS by workspace membership, write restricted by the new permission keys; seed default switches for existing roles.
- Storage bucket `product-images` (public read, member upload) for model photos.
- Dates use Asia/Kolkata for offer status.
