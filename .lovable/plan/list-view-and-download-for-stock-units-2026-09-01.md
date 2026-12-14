# List view and download for stock units

Stock Search / Current Stock currently shows units only as cards. Add a list (table) view and an Excel download.

## What changes

- **View toggle** next to the existing Sort control: `Cards | List`. The choice is remembered while you stay on the page.
- **List view**: a compact table of the same units, with columns —
  Frame No, Engine No, Model, Variant, Colour, Status, Location (code), Executive, Mfg age (days), Dispatch age (days), Fitting, Condition, Received date.
  - Rows stay clickable and open the unit detail page.
  - Transit rows keep the bulk-select checkbox so "Receive units" still works.
  - Column sorting via the existing sorting behaviour used on other list pages; the Mfg/Dispatch age sort dropdown keeps working.
- **Download button**: exports to Excel (`.xlsx`) with the same columns as the list.
  - Exports whatever is currently in view after filters/search — if you have drilled into a model/variant/colour it exports those units; if not, it exports all units matching the current filters, so a full stock download is possible without drilling.
  - File name: `stock-<date>.xlsx`, e.g. `stock-2026-09-01.xlsx`.
- Cards remain the default so nothing changes for users who like the current layout.

## Technical details

1. `src/components/stocks/CurrentStockView.tsx`:
   - add `unitView: "cards" | "list"` state and the toggle in the units toolbar;
   - build a `unitRows` array (flat, export-ready shape) from `sortedUnitCards` when drilled, else from `filteredUnits`;
   - render either the existing card grid or a new table body from the same rows.
2. New helper `src/lib/stock-xlsx.ts` with `downloadStockXlsx(rows)`, following the existing `xlsx` `writeWorkbook` pattern used in `employees-xlsx.ts`.
3. Location column uses the code helper (`shortLocationLabel`), consistent with the rest of the app; "In Transit" units show `In Transit`.
4. Display only — no schema or stock-logic changes. Both `stocks.current.tsx` and `sales.search.tsx` get this automatically since they share the component.
