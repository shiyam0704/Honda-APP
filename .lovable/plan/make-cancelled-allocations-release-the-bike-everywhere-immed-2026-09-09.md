# Make cancelled allocations release the bike everywhere, immediately

## What the records say for ME4JK420HTG064638

Checked in the live data:

- The bike was allocated at 12:32 today (customer MANIGANDESWARI, executive SURESH KUMAR S).
- The allocation was cancelled at 12:51 and the bike was put back to Available in the same moment.
- Right now the bike is free: Available, no executive, no customer, and its booking is still open and confirmed.

So the records are correct today, and the bike should appear in the allocation search. Between 12:32 and 12:51 it was genuinely allocated and correctly hidden. What is not yet proven is why it stayed hidden after the cancellation, so the first step is to reproduce the screen before changing behaviour.

## What is fragile and will cause this again

1. **The allocation screen keeps its own copy of the stock list.** Cancelling or releasing an allocation refreshes the allocation lists and the stock lists, but not the "units I can allocate" and "bookings I can allocate" lists used inside the allocate dialog. Until the page is fully reloaded, that dialog can keep showing the bike as taken.

2. **Availability is judged by the marker on the bike, not by real allocations.** The dialog hides any unit whose stamped status reads allocated/sold/invoiced. If a cancellation ever fails halfway and leaves the marker behind, the bike is invisible even though no live allocation exists.

3. **Only the exact word "cancelled" frees a bike in the database rule.** The uniqueness rule on allocations treats "canceled", "void" and "voided" as still-live, so a bike with one of those old records can never be allocated again and the save fails with "already allocated to another customer".

## Plan

### 1. Reproduce first

Open the allocate dialog for this booking and search the frame, confirm whether it appears now, and capture what the screen shows. The fix below is applied regardless, but this confirms which of the two causes was in play.

### 2. Refresh the allocate dialog after every cancel or release

Cancelling, releasing or changing an allocation, an invoice or a booking also refreshes the allocate dialog's unit and booking lists, so a freed bike shows up instantly without a reload.

### 3. Judge availability by live allocations, not by the stamp

A unit is offered for allocation when no live allocation, invoice, insurance or registration exists for it. The stamped status is only used as a display hint. A unit that is stamped allocated but has no live allocation is shown as free, with a small note, instead of being hidden.

### 4. Treat every cancelled spelling as cancelled

The database uniqueness rule counts "canceled", "void" and "voided" as cancelled too, matching the rest of the app, so no dead record can hold a bike hostage.

### 5. Sweep for any other bike stuck the same way

Find every unit stamped allocated/sold with no live allocation or invoice and clear the leftover stamp. Today that count is zero, but the sweep is run again after the changes.

### 6. Remove the De-allocate button

The Allocations page keeps only Cancel. The admin-only De-allocate button (which deleted the allocation row instead of cancelling it) is removed, so there is one way to free a bike and one history trail.


## Technical notes

- `src/lib/stage-rollback.ts`: add `allocatable-units`, `allocatable-bookings`, `allocations-for-unit`, `bookings-for-unit` to `PIPELINE_QUERY_KEYS`; `src/routes/c.$slug/sales.allocations.tsx` already iterates those keys.
- `src/components/sales/AllocateUnitDialog.tsx`: `freeUnits` filters on the live-allocation set (already fetched via `allocations-active`) plus a new live-invoice unit set, instead of the `UNAVAILABLE` status set; keep `UNAVAILABLE` only for the row's badge text. Set `refetchOnMount: "always"` on the `allocatable-units` / `allocations-active` / `allocatable-bookings` queries so an open-close-open cycle never serves a stale list.
- Migration: drop and recreate `sales_allocations_unit_active_uidx` with `WHERE status NOT IN ('cancelled','canceled','void','voided') AND vehicle_unit_id IS NOT NULL`, mirroring `src/lib/record-status.ts`.
- Sweep is a data-only `UPDATE public.vehicle_units` for units with no live allocation/invoice; no schema change beyond the index.
- `src/routes/c.$slug/sales.allocations.tsx`: delete the De-allocate button and the `cancel: false` branch of the `release` mutation (with its now-unused `guardAllocationRemoval` / `clearUnitSaleStamp` / `Undo2` imports); the mutation always calls `cancelStageRecord("allocation", …)`.
