# Fix colour shown on stock units

## What's wrong

The earlier correction only changed the colour *text* on each bike. The colour
link and the product behind the bike were left pointing at the old colour, so
the unit page and stock lists still show the old one.

Example — ME4JK364FTG023930: colour text says PEARL SIREN BLUE-A, but the
product on it is still "ACTIVA STD-OBD2B - REBEL RED METALLIC 2", which is what
the screen shows.

## Scope (verified)

36 Balu Honda bikes have a colour text that disagrees with the colour link
and/or the product on them. Every one of them has a matching product with the
same model and variant in the correct colour, so all 36 can be repaired.

Statuses included: mostly Available, plus a few Allocated and one Sold. Only
colour and product change; allocation, booking, customer, dates and invoice
stay exactly as they are.

## What will change

For each of the 36 bikes:

- point it to the product with the same model and variant in the colour its
  text says
- set the colour link to that product's colour
- keep the colour text as-is (it is already the file's colour)

Where the catalogue holds the same product twice, one is picked
deterministically and used consistently.

## Expected result

The unit page, Current Stock groups, colour-wise counts and stock search all
show the same colour for these bikes — the one from the 15-09 file.

## Technical notes

- Single data update on `vehicle_units` setting `product_id` and `colour_id`,
  matched via `products` on `vehicle_model_id` + `vehicle_variant_id` of the
  current product and `colours.name` = trimmed upper `vehicle_units.colour_name`.
- No schema or code change.
- Afterwards: re-run the mismatch query (expect 0 rows) and re-check Balu
  colour-wise totals against the file.
- Also worth noting: `vehicle_status` on some rows is again lower case
  ("available"); the same pass normalises casing so counts don't split.
