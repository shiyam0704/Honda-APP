# Unify "Received-OK" and "Available" into one status

## Problem
Units physically received at a branch are stored under two different `vehicle_status` values that mean the same thing: `Available` (426 units) and `Received-OK` (397 units). The app logic already treats both as available stock, but the literal string "Received-OK" still shows up on unit status pills and is re-introduced on every stock-sync upload, so they look like two separate statuses.

## What changes
- Collapse both into a single status: **Available**. Every received/in-stock unit shows `Available`; nothing shows `Received-OK` anymore.
- No logic change to booking, in-transit, or sold detection — those rely on `booking_status`, `sub_status`, and "In Transit"/"Sold" values, which are untouched.

## 1. Database migration
- `UPDATE public.vehicle_units SET vehicle_status = 'Available' WHERE vehicle_status ILIKE 'received%';`
- This rewrites all 397 "Received-OK" rows (including the booked ones — their booking info lives in `booking_status`/`sub_status`, not `vehicle_status`) to `Available`.
- No schema change, no new policy, no RLS impact. Read-only normalization of existing data.

## 2. Stop re-introducing "Received-OK" on future uploads
File: `src/lib/stock-sync.ts`

- Line 140 (syncing an existing unit from an uploaded file): change the `vehicle_status` target from `r.vehicle_status || match.vehicle_status` to a fixed `"Available"` when not in transit, so the file's "Received-OK" no longer overwrites the normalized value.
  - `put("vehicle_status", "Vehicle status", match.vehicle_status, transit ? "In Transit" : "Available");`
- Line 207 (`buildUnitRow`, new-unit creation): change `vehicle_status: transit ? "In Transit" : r.vehicle_status || "Available"` to `vehicle_status: transit ? "In Transit" : "Available"`.
- Result: every freshly imported or synced non-transit unit is stamped `Available` regardless of what the source file calls it.

## 3. Display / helper tidy-up (optional, no behaviour change)
- `src/lib/stock-fields.ts` `isReceivedAvailable`: keep working as-is (it still matches `available`/`received`/`ok`). No change required — it remains a safe fallback if any stray old value slips in.
- `statusPillClass` in `stocks.units.$unitId.tsx` (line 38) and `CurrentStockView.tsx` (line 81) already render `available` and `received*` identically (green), so once the data is normalized only "Available" is ever displayed. No edit needed.

## Technical notes
- Migration is a single `UPDATE` — no table creation, so no GRANT/RLS work.
- Booking detection (`isBookedUnit`) checks `booking_status` first, so normalizing the 23 booked "Received-OK" units to "Available" does not hide their booked state.
- After the migration, "Received-OK" no longer exists anywhere in `vehicle_units.vehicle_status`.
