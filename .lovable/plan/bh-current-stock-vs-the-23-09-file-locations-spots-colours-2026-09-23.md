# BH current stock vs the 23-09 file — locations, spots, colours

## What I checked

The file holds 615 Balu Honda bikes, all received (614 Available, 1 Allocated).
The app holds 617 BH bikes on the floor. Nothing in the file is missing from the app.

### 1. Colours — all correct

Every bike present in both was compared on colour: **zero differences**. Model and
variant also agree, except one bike with no variant saved in the app:
ME4MC56FCSA001325 (NX200-OBD2B).

### 2. Branch differs on 18 bikes

- Thirukattupalli in file, Main Location in app: 4
- Sengipattai in file, Main Location in app: 4
- Peravurani in file, Main Location in app: 3
- Thiruvaiyaru in file, Main Location in app: 2
- Orathanadu in file, Main Location in app: 1
- Ayyampettai in file, Main Location in app: 1
- Thiruvaiyaru in file, Thirukattupalli in app: 1
- Main Location in file, Thirukattupalli in app: 1
- Main Location in file, no branch at all in app: 1

### 3. Spot (operational location) differs on 31 bikes

The file uses Showroom Display, Showroom Outside, Showroom Testdrive, BigWing and
Damage. The app still holds old typed-in spots on many of them — "Balu Honda
Thanjavur" (15 bikes), "Workshop" (3) and "Default Location TN140002 BALHON LOC"
(1) — plus genuine swaps between display / outside / test drive.

### 4. The 2 extra bikes in the app

| Frame | Branch | App status | History |
|---|---|---|---|
| ME4JK420JTG067800 | Main Location | Allocated (Stella Mary V, 22-09) | received 21-09, HMSI invoice 3F2026026744 |
| ME4JK423HTG033972 | Thirukattupalli | Available | brought in 12-08, HMSI invoice 3F2026019921, never MRN'd |

Neither has a sales invoice in the app, so nothing was billed on our side. They
dropped out of the manufacturer file, which normally happens once the bike is
retailed there. The first one is committed to a customer, so it must not be
removed blindly.

### 5. Other locations (reference)

Akshara: 181 on the floor, 40 in transit. SIS: 39 on the floor. This file only
covers Balu Honda.

## What to do

1. **Correct the branch on the 18 bikes** to the file, including the one with no
   branch at all.
2. **Correct the spot on the 31 bikes** to the file's spot, mapped onto the managed
   list (Damage → PDI Damage, Showroom Testdrive → Showroom Test Drive, rest match
   by name). The old typed-in spots disappear in the process.
3. **Keep the 2 extra bikes in stock as they are** (confirmed) — the allocated one
   stays with its customer, the other stays available at Thirukattupalli.
4. **Fill the missing variant** on ME4MC56FCSA001325 from the file (NX200).
5. **Add branch and spot to the stock reconciliation upload**, so the same file can
   be ticked and applied from Uploads > Stock next time instead of a manual fix.

## Technical notes

- `src/lib/stock-recon.ts`: add `branch` and `spot` diff kinds beside the existing
  colour / mfg / dispatch kinds. Branch patch resolves the file's Inventory
  Location against `locations` branch codes, tolerating the `TN140002` /
  `TN14SA02` / `TN 140002` suffixes; spot patch writes `inventory_location` using
  `operational_locations` names with the two aliases above. Extend
  `src/lib/stock-recon.test.ts`.
- `src/routes/c.$slug/uploads_.stock.tsx`: select `location_id` and
  `inventory_location` on the unit query, pass branch/spot lookups, render two new
  `ReconGroup` sections.
- Data fix for today's file: one data update setting `location_id` on the 18 bikes,
  `inventory_location` on the 31, and the variant on the one NX200, matched by
  frame number. No schema change.
