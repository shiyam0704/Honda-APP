# Capture Leads: limit "Show moved on" to booking / allocation

## What changes

- Unchecked (default): the list stays exactly as today — only leads still at the Lead stage.
- Checked "Show moved on (already booked / allocated)": the list shows captured leads **plus** leads that moved to Booking or Allocation only. Leads that already reached Invoice, Insurance or Registration stay hidden.
- The checkbox label is reworded to "Show moved on (already booked / allocated)".
- For any row that already moved on (Booked / Allocated), the **Book** button is disabled with a tooltip "Already booked", so the same lead can't be booked twice.
- The count line drops the "Later" figure and shows: `Pending N · Booked N · Allocated N`.
- When the box is checked, the **stage filter** gains two extra options — **Booked** and **Allocated** — so those moved-on leads can be isolated. Unchecking the box removes them again (and clears the selection if one was picked).
- In the Stage column, a lead sitting at the booking stage reads **Booked** (not "Booking"), and one at allocation reads **Allocated**, shown as read-only text since they can't be moved back by hand.

## Technical notes

- `src/routes/c.$slug/sales.leads.tsx`: in the `rows` filter, replace `if (!showMoved && !pipeline.isCurrent(r.id)) return false;` with logic that, when `showMoved` is on, still excludes leads whose `pipeline.movedStage(r.id)` is beyond `allocation` (invoice / insurance / registration).
- Stage filter options: `SELECTABLE_SALES_CYCLES` plus `{booked, allocated}` entries when `showMoved`; matching those values filters on `pipeline.movedStage(r.id)` rather than `sales_cycle`. Clear `cycle` in the checkbox handler when unchecking.
- Stage cell: when `pipeline.movedStage(r.id)` is `booking`/`allocation`, render the label "Booked"/"Allocated" as text instead of the editable `Select`; keep the existing `→ moved` hint only for other cases.
- Book cell: compute `moved = pipeline.movedStage(r.id)`; render the button `disabled` when `moved` is set, keeping the column layout unchanged.
- `src/components/sales/StageCountChip.tsx`: add an optional `stages` prop (list of downstream stages to count individually) so the leads page can show Booked and Allocated counts and omit "Later"; existing callers keep current behaviour.
