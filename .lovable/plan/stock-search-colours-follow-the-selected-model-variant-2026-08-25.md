# Stock Search: colours follow the selected model / variant

## What's happening now

The Colour dropdown is already narrowed when you pick Model or Variant from the **filter dropdowns** at the top. It is **not** narrowed when you pick a model/variant by clicking through the **grid cards** (the drill-down that puts `model` / `variant` in the page URL) — that path is ignored when the colour list is built, so every colour in the catalog still shows.

Two smaller gaps in the same code:
- Sold/retailed units are still counted when building the option lists, so a colour can appear from stock that has already left.
- If a chosen colour stops having available stock after changing model/variant, it stays selected and the view shows nothing.

## Changes (all in `src/components/stocks/CurrentStockView.tsx`)

1. **Include drill-down selections in option filtering.** The shared "upstream" match used by the Variant and Colour option lists respects the drill-down `model` and `variant` in addition to the Model/Variant multi-selects and the Category filter.
2. **Exclude retailed units from option lists.** The scope used to build options drops units whose status/sub-status is sold, matching the main grid.
3. **Colour options = available stock only** (already the rule) after all upstream filters, with the currently selected colours always kept visible so they can be cleared.
4. **Prune stale colour selections.** When the selected colours no longer appear in the colour options, drop them automatically — mirroring the existing model and variant prune behaviour.

No schema, route or query changes; this is filter-derivation logic only.

## Verification

Pick a model card in Stock Search, open the Colour dropdown, and confirm only colours with available stock for that model (and variant, once drilled in) are listed.
