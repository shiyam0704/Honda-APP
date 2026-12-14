# Improve the Tasks mobile controls

## Changes

- Move **New task** into the top-right of the My Tasks header on mobile, aligned with the title and count.
- Reduce the button to a compact **+ New task** action while keeping it easy to tap.
- Replace the High / Medium / Low filter chips with one **Priority** dropdown containing:
  - All priorities
  - High
  - Medium
  - Low
- Make **All** the default task view instead of Today.
- Keep Today, Next 7 days, Assigned by me and Completed available in the existing view selector.
- Preserve department and employee filters for managers.

## Verification

- Check the Tasks page at a phone-sized viewport for wrapping, clipping and comfortable tap targets.
- Confirm All tasks and All priorities are selected on first open.
- Confirm New task, quick add, every view, priority filtering, department filtering and employee filtering still work.
- Run the existing task checks and confirm the app builds without errors.

## Technical details

- Update only the Tasks page presentation and its initial filter state; task data, permissions and recurrence behavior remain unchanged.
- Use the existing shared button and form styles, with a task-page-specific mobile header arrangement so other pages are unaffected.
