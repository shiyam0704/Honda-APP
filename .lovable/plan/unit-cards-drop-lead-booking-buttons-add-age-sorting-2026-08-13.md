# Unit cards: drop Lead/Booking buttons, add age sorting

## What changes

1. **Remove the Lead and Booking buttons from each unit card** in the grid drill-down (Model → Variant → Colour → Units). The card stays fully clickable and opens the unit detail page, where booking and transfer actions already live. Variant and colour tiles keep their Lead/Booking buttons.
2. **Add a sort control above the unit cards** with options:
   - Default (current order)
   - Mfg age — oldest first / newest first
   - Dispatch age — oldest first / newest first

   Units with no manufacturing or dispatch date sink to the bottom. Sorting applies to the cards currently shown and works alongside the in-transit selection bar.

## Technical notes

File: `src/components/stocks/CurrentStockView.tsx`
- Delete the button row (Lead + Booking) inside the unit card; keep the `openLead` / `openBooking` handlers for the variant/colour tiles.
- Add a small `unitSort` state (`"default" | "mfg-desc" | "mfg-asc" | "disp-desc" | "disp-asc"`) rendered as a compact select next to the unit-count/in-transit bar, and sort `unitCards` in a memo using existing `daysSince` values with null-last handling.
