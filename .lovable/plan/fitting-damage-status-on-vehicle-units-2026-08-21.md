# Fitting & damage status on vehicle units

Today 33 units carry the text "FULL FITTINGS" in the unit's **Customer Name** field (it came in through the stock file), and damage notes are buried in the free-text **Sub Status** ("Side door & sticker Damage", "Body Parts Painting"). Both become proper fields.

## What changes

### 1. Two new fields on every unit
- **Fitting** — choose *Full Fitting* or *Unfitted* (blank allowed until set).
- **Condition** — choose *Good* or *Damaged*. Picking *Damaged* reveals a **Damage details** note box (required when damaged).

Editable from the unit page through a small "Fitting & condition" card with an edit dialog.

### 2. Clean up existing data
- The 33 units whose customer name is "FULL FITTINGS" get Fitting = Full Fitting and their customer name cleared (it was never a customer).
- Units whose sub-status mentions damage/painting are set to Condition = Damaged with the existing text copied into damage details. Sub-status text is left untouched.

### 3. Stock file import
When the customer-name column contains a fitting phrase ("FULL FITTING(S)", "UNFITTING", "UNFITTED") it is read as the Fitting field instead of being stored as a customer name, so this never comes back on the next upload.

### 4. Unit card in Stock Search / Current Stock
Next to Location and Executive the card gains two small badges:
- Fitting: "Full Fitting" / "Unfitted" (hidden when unset)
- Condition: green "Good" or red "Damaged" — damaged cards show the damage note on one truncated line.

The "Customer: …" line stays but will no longer read "FULL FITTINGS".

### 5. Executive used for allocation
Units hold two different people: **Executive (EXE.NAME)** from the stock file and the **Sold Branch (executive)** derived at invoicing. Allocation will consistently use Executive (EXE.NAME): when an allocation is created or its unit is changed, the allocation's executive resolves as booking executive → unit's EXE.NAME → logged-in user's employee record, and the chosen executive is written back to the unit's EXE.NAME so unit card, allocation list and stock views agree.

## Technical notes

- Migration on `public.vehicle_units`: `fitting_status text`, `condition_status text` (check in 'Good','Damaged'), `damage_note text`; existing grants/RLS unchanged.
- One-off data update for the "FULL FITTINGS" rows and damage-flavoured `sub_status` rows.
- Files touched: `src/routes/c.$slug/stocks.units.$unitId.tsx` (display + edit dialog), `src/components/stocks/CurrentStockView.tsx` (select the new columns, badges on the unit card), `src/lib/supplier-import.ts` + `src/lib/stock-sync.ts` (fitting phrase mapping, diff/patch of the new fields), `src/components/sales/AllocateUnitDialog.tsx` (executive resolution and write-back).
