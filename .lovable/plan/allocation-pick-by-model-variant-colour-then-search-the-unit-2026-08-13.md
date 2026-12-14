# Allocation: pick by model / variant / colour, then search the unit

Make the Allocate vehicle unit dialog work the way the showroom works: first narrow down to the bike (model → variant → colour, only what is actually in stock), then find the exact unit by frame or engine number. Also allow swapping the allocated unit later.

## 1. Vehicle selection step

Inside the allocate dialog, below the booking selector:

- **Model** dropdown — only models that have at least one free unit in stock.
- **Variant** dropdown — only variants of the chosen model that have free stock.
- **Colour** dropdown — only colours with free stock for that model + variant, each showing the available count (e.g. "Pearl Igneous Black — 3 available").
- Selections cascade: changing model clears variant/colour/unit; changing variant clears colour/unit.
- When a booking is chosen, model / variant / colour prefill automatically from that booking — and, when the booking came from a lead, from the lead's vehicle choice if the booking itself is missing any of them. Prefilled values stay editable, and the dialog defaults to matching stock at the booking's dealer/branch. The existing "Show all available units" toggle relaxes the dealer/branch match.
- If the prefilled colour (or variant) has no free stock, it is shown with a "no stock" note so it can be changed instead of silently emptying the unit list.
- "Free stock" excludes units already allocated (active allocation) and units whose status is sold / invoiced / registered / delivered.

## 2. Vehicle unit search + select

- Replaces the plain dropdown with a searchable picker: type frame number, engine number or location to filter, then pick from the matching list.
- Each row shows frame no., engine no., model / variant / colour, dealer / branch and ageing-relevant status.
- The list is limited to the model / variant / colour chosen above; if nothing is selected yet it shows all free units so a straight frame-number search still works.
- Selected unit summary card (frame, engine, model, colour, location) stays as it is today.

## 3. One allocation per unit

- Already-allocated units never appear in the list (current behaviour kept) and the database uniqueness rule stays the final guard.
- If the save still hits that rule (someone else allocated it a second earlier), the message stays "This unit is already allocated to another customer." and the unit list refreshes so a new unit can be picked.
- Unit-first mode (allocating from the unit page) is unchanged — the unit stays locked and only the booking is chosen.

## 4. Change the allocated unit later

- Allocation list gets a **Change unit** action on rows with status `allocated` (permission `sales.allocations.manage`).
- It opens the same dialog in "change" mode: booking is fixed and read-only, model / variant / colour and unit search work as above.
- On save it releases the old unit back to available, points the allocation at the new unit, refreshes frame / engine snapshot, and updates the booking's unit link — all in one action, with a confirmation line naming the old and new frame numbers.
- Changing is blocked once the allocation is `invoiced` (with a message to cancel the invoice first) so invoices and registrations never point at a freed unit.

## Technical notes

- `src/components/sales/AllocateUnitDialog.tsx`: add `mode` (`create` | `change`) and an optional `allocation` prop; add model/variant/colour state derived from the existing `vehicle_units` query (no new tables), plus a search-filtered unit list. Change mode issues an `update` on `sales_allocations` and status updates on the old and new `vehicle_units` rows instead of an insert.
- `src/routes/c.$slug/sales.allocations.tsx`: add the "Change unit" button wired to the dialog in change mode.
- No database migration needed; the partial unique index on `vehicle_unit_id` already enforces one active allocation per unit.
