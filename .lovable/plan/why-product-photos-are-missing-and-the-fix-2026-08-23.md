# Why product photos are missing, and the fix

## What I found

The photo pipeline itself is working. Photos are stored privately and signed correctly:

- 88 photo files exist in storage; every product photo path points at a real file, in the right company folder.
- Balu Honda has 169 products, but only 78 carry a photo. 91 have none.
- The product list is sorted newest first, and every recently added product (the 2026-08-10 to 2026-08-21 batches, which came in through imports) was created without a photo. That's why the whole first screen shows placeholder icons.

So nothing is broken in display or permissions — those products genuinely have no photo attached.

The important part: most of them don't need a new photo. 86 of the 91 are duplicates of a model/variant/colour that already has a photo on another product record:

- 67 have another product with the same variant + colour that has a photo
- 19 have another product with the same model + colour that has a photo
- 5 have no photo anywhere for that colour (genuinely need an upload)

## What will change

1. **Reuse existing photos automatically (UI)** — On the Products page (grid and table) and in the product form, when a product has no photo of its own, fall back to a sibling product's photo: first same variant + colour, then same model + colour. The card shows that photo with a small "inherited" hint so it's clear the product itself has no image attached. This is the same fallback approach the stock views already use.

2. **Backfill the 86 products (data)** — Copy the sibling photo path onto the 86 products that have a match, so exports, stock views and anything else reading `photo_url` also get the image. Nothing is uploaded or duplicated in storage; only the reference is copied.

3. **Flag the remaining 5** — After the backfill, only 5 products still have no photo available. The Products page filter bar gets a "No photo" status option so you can find and upload for exactly those.

## Technical notes

- UI: build a fallback map in `src/routes/c.$slug/products.tsx` keyed by `variant_id|colour_id` then `model_id|colour_id`, from products that have `photo_url`; resolve per row before signing, and include fallback paths in the `createSignedUrls` batch.
- Data: single update on `public.products` setting `photo_url` from the sibling match, scoped per workspace, only where `photo_url is null`.
- Signed URLs are generated for 1 hour and refreshed when the product list refetches; no change needed there.
