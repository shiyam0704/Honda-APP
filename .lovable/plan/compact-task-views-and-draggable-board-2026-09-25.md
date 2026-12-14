# Compact task views and draggable board

## What will change
- Make task rows in **My Tasks** and **Assigned Tasks** as compact as practical: tighter spacing, smaller priority treatment and one concise line of supporting details, while keeping titles readable and the completion control easy to tap.
- Make board cards similarly compact so more tasks fit in each column. Keep essential details visible; the task sheet remains the place for the full description and steps.
- Enable dragging a board card between **To do**, **In progress** and **Done** on desktop and touch devices. Drop updates the task immediately and persists its status. Completing a repeating task through dragging must still create its next occurrence, just like the existing Done action.
- Keep a usable non-drag way to move tasks, including for keyboard users. Show a clear drop target and prevent a drag from accidentally opening the task.
- Ensure the **All** board can display completed tasks in the Done column; retain the existing date and priority filters in both views.

## Technical approach
- Update the shared TasksBoard so both pages receive the same compact layout and board behavior. Use a maintained React drag-and-drop library supporting pointer, touch and keyboard input rather than native HTML drag-and-drop.
- Route every status change through the existing completion logic so recurrence, cache refresh and error handling are consistent. Preserve current task permissions and the My Tasks / Assigned Tasks separation; no database changes.
- Check list and board at desktop and phone widths, including drag-to-Done, drag back, recurring-task completion, filters and permission-limited views.
