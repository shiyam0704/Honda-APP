# Confirm popup when allocating another branch's stock

## Goal
When a user allocates a vehicle unit that sits at a different branch/location than the executive who owns the booking, show a confirmation popup before saving — so cross-branch allocations are deliberate, not accidental.

## How it works today
- `src/components/sales/AllocateUnitDialog.tsx` saves an allocation immediately on submit.
- The allocation executive is resolved as: booking's `booked_by_employee_id` → unit's `exe_employee_id` → the logged-in employee.
- Employees have `dealer_id` and `location_id` (see `use-current-employee`); units have `dealer_id` / `location_id`.
- Today nothing compares the unit's location with the executive's location.

## Changes

### 1. Detect the mismatch (AllocateUnitDialog.tsx)
- Fetch the resolved executive's `dealer_id` / `location_id` from `employees` (already fetched for the name — extend the select).
- Compute `crossLocation` when the selected unit's `location_id` (or `dealer_id` when location is empty) differs from the executive's:
  - Different dealer → "different dealer" warning.
  - Same dealer, different branch → "different branch" warning.
- No mismatch → save proceeds exactly as today (no extra click).

### 2. Confirmation popup
- On submit, if `crossLocation` and not yet confirmed, open an `AlertDialog` instead of saving:
  - Message names the executive, the unit's branch (dealer/branch codes only, per app convention) and the executive's branch, e.g. "This bike is at TPJ but the booking executive ABIRAMI P belongs to TRY. Allocate anyway?"
  - Buttons: **Cancel** (closes popup, nothing saved) and **Allocate anyway** (runs the same save mutation).
- Applies to both new allocations and the "Change allocated unit" flow.
- If the executive has no branch set on their employee record, no popup (can't compare).

### 3. No data or permission changes
- Pure UI confirmation — no schema, RLS or policy changes; the allocation still saves with the booking's dealer/location as today.

## Technical notes
- File: `src/components/sales/AllocateUnitDialog.tsx` only.
- Reuse existing shadcn `AlertDialog`; add a `pendingConfirm` state that gates `save.mutate()`.
- Executive lookup already exists inside `resolveExec`; lift the employee's dealer/location into state when the booking/unit changes so the check is instant on submit.
- Verify with `bunx tsgo --noEmit` and existing vitest suite.
