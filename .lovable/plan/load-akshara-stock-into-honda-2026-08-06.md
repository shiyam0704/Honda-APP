# Load Akshara stock into Honda

Import the uploaded Akshara file (235 vehicles, sheet "Akshara Opening Stock 08 aug") as opening stock for the dealer **AKSHARA MOTO DREAMS PRIVATE LIMITED**, mirroring how Balu Honda's stock was loaded.

## What the file contains
- 235 rows, all with unique frame numbers, no blanks
- Status: 195 `Received-OK`, 40 `In Transit`
- Locations: 217 `DEFAULT LOCATION TN600001 AKSHO LOC`, 18 `KOOTHANALLUR`
- 11 models, 24 variants, 19 colours, categories SC (129) and MC (106)
- Dates available: Manufacturing, Dispatch, Invoice, MRN

## Current state (verified)
- Dealer `AKSHARA MOTO DREAMS PRIVATE LIMITED` (code AH) exists with two branches: `DEFAULT LOCATION` (Akshara Honda Mannargudi) and `KOOTHANALLUR` (Akshara Honda koothanallur)
- Akshara currently has **0 vehicle units**; Honda workspace has 561 units (all Balu)
- Catalog already has 145 products, 15 models, 30 colours — some Akshara models/variants/colours will be new

## How the load works
1. **Catalog**: create any missing categories, models, variants, colour groups, colours and products so every row maps to a real product. Existing entries are reused, not duplicated.
2. **Units**: insert 235 `vehicle_units` under the Akshara dealer with frame/engine numbers, model/variant/colour, category, and all four dates (manufacturing, dispatch, invoice, MRN) so ageing KPIs work.
3. **Location mapping**:
   - `DEFAULT LOCATION TN600001 AKSHO LOC` → Akshara Honda Mannargudi branch
   - `KOOTHANALLUR` → Akshara Honda koothanallur branch
   - The 40 **In Transit** rows keep the Akshara dealer + their mapped branch, are marked in transit (no received date) with "In Transit" written into the free-text operational location, and stay counted in available stock until received.
4. **Purchases**: create received purchase entries from supplier **Honda**, grouped one purchase per dispatch date, linked to the units of that date. In-transit units are attached but not marked physically received.
5. **Stock totals**: refresh on-hand quantities per branch so Current Stock, Stock Dashboard and Aged Stock show the new units.

## Verification after load
- Unit count per branch and in-transit count match the file (195 received / 40 in transit)
- No duplicate frame numbers with existing Balu units
- Stock Dashboard and Aged Stock show Akshara units with correct manufacturing/dispatch ages

## Technical notes
Data-only change via the insert tool; no schema migration and no app code changes are required. Existing helpers (`stock-fields.ts`, `CurrentStockView`) already handle transit and ageing.
