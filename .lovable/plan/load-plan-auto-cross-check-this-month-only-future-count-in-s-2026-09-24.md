# Load plan: auto cross-check, this-month only, Future count in Stock Search

## 1. Auto cross-check plan against dispatched bikes
Purchase / in-transit bikes already carry the factory load number. Each dealer's plan is matched to its own dealer's bikes by load number (90 of 145 loads match today).
- Each load shows **Planned / Dispatched / Pending**: bikes already in the system with that load number count as dispatched, grouped by model + variant + colour.
- A load is marked **Dispatched** automatically once all its planned bikes are in, or **Part dispatched** when only some are.
- Runs every time the Load Plans or Future Stock page opens, and right after any purchase / in-transit upload or plan upload. No button needed.
- Future Stock "Planned" counts only the **pending** (not yet dispatched) bikes, so a bike is never counted twice (once in transit and again as planned).

## 2. Keep only this month's plan
- One-time clean-up: delete every load plan (and its lines) with a dispatch date before 1 September 2026. Today that removes 190 old loads (Nov 2025 – Aug 2026) and keeps the 13 September loads.
- Going forward, uploads save only loads dated in the current month (India date); older rows in the file are skipped and shown as "old, skipped" in the preview.
- On the 1st of each month, last month's plan is removed automatically.

## 3. "Show future stock" tick box in all stock search
In Stock Search and Current Stock, add a small tick box **Show future stock** next to the filters (off by default).
- When ticked, a **Future** count (pending planned bikes for this month) appears beside Available, In Transit and Allocated — on the summary bar, every tile and the list columns, following the same model / variant / colour / dealer filters.
- Future bikes are not real units, so they don't appear in the unit list or change the other counts.

## Technical notes
- Match: `vehicle_units.hmsi_load_ref = load_plans.number` and same `dealer_id`; per item, dispatched = count of units matching the load + model/variant/colour ids (fallback names), capped at quantity. Computed client-side in a shared helper `src/lib/load-plan-progress.ts`; load status updated (`dispatched` / new `part_dispatched` label) when it differs.
- Migration: delete `load_plan_items` + `load_plans` where `planned_date < date_trunc('month', now() at time zone 'Asia/Kolkata')`; add monthly pg_cron doing the same.
- `LoadPlanImportDialog`: filter parsed plans to current month.
- `CurrentStockView.tsx`: `showFuture` search param + query of current-month plan items minus dispatched; add Future to summary, tile pills and `CountsTable`.
- `purchases.future-stock.tsx`: planned = pending only.
