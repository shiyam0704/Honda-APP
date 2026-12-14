# Restore missing unit in Stock Search

## Confirmed cause
Frame `ME4JK442GTW057898` (Balu Honda / `MAINLOCATION`) is `Available`, with no booking, allocation, or invoice of any kind. Its leftover `sub_status` is `Retail`, and Stock Search treats a retail/sold sub-status as "left stock", so the frame is filtered out even when searched by frame number.

## Scope check across all units
A full scan of the vehicle units found:
- Exactly **1** unit in this state (this frame) — an available unit carrying a retail/sold sub-status with no live invoice.
- **0** units in the reverse state (a sold/invoiced vehicle status with no live invoice).

So this is a one-off data leftover, but the filter logic still allows it to recur.

## Changes
1. Clear the stale `Retail` sub-status on `ME4JK442GTW057898` so its state matches reality (available, uninvoiced).
2. Update the shared Current Stock / Stock Search filter so a stale sub-status alone can no longer hide a unit: a unit leaves stock based on its sold vehicle status or a live (non-cancelled) invoice link, not sub-status alone.
3. Verify the frame appears in both Stock Search and Current Stock with manufacturing date 30-07-2026 and branch MAINLOCATION, and confirm no genuinely invoiced unit reappears in stock.

## Technical details
- Apply the one-row data correction as a recorded data change, and leave all other units untouched.
- Adjust the sold/left-stock predicate used by the stock view so `sub_status` is corroborating rather than decisive.
- Run typecheck and confirm the rendered result in the preview.
