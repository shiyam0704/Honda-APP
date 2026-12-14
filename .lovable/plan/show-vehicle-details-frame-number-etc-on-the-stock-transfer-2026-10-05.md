# Show vehicle details (frame number etc.) on the Stock Transfer page

## Goal
Each transfer row on `/c/<slug>/stocks/transfers` shows its vehicles' frame numbers and details without opening the edit dialog, and the Excel download lists every vehicle.

## Current state
- The list table shows only Number, Date, From, To, a vehicle count, Status and Actions (`src/routes/c.$slug/stocks.transfers.tsx`).
- The list query fetches `stock_transfer_items(id, product_id, quantity, vehicle_unit_id)` — no unit details.
- The Excel download has one row per transfer with only the vehicle count (`src/lib/stock-xlsx.ts`).

## Changes

### 1. Fetch unit details with each transfer
- Extend the list query select to embed the unit through the item FK:
  `stock_transfer_items(id, product_id, quantity, vehicle_unit_id, vehicle_units(frame_number, engine_number, model_name, model_variant, colour_name))`
- Read the embedded `vehicle_units` object from each item into the row type.

### 2. Expandable rows in the transfers table
- Add an expand toggle (chevron) per row; clicking it opens a detail row directly below the transfer row.
- The detail row lists each vehicle: frame number (mono), engine number, and model / variant / colour — one compact line per unit, matching the dialog's item styling.
- Keep the existing table columns; the Vehicles count cell stays, and clicking it (or the chevron) toggles the same expansion. No changes to sorting, filters or permissions.

### 3. Excel: one row per vehicle
- Extend `TransferExportRow` in `src/lib/stock-xlsx.ts` with Frame No, Engine No, Model, Variant, Colour.
- `downloadTransfersXlsx` now writes one row per vehicle (repeating transfer Number, Date, From, To, Status, Note), so frame numbers are exported per transfer.

## Verification
- Open Stock Transfer page, expand a transfer, confirm frame numbers and model details render.
- Download the Excel and confirm one row per vehicle with frame numbers.
- `bunx tsgo --noEmit` passes; build stays green.
