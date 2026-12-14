# Leads list + Kanban rework

Rework Sales → Capture Leads so the table reads like a working list, and make the Kanban board match the current stages.

## Table columns

Executive (own-scope) view:

```text
Created | Vehicle | Customer (name + mobile, tap-to-call) | Stage (inline change) | Book | Actions
```

Manager / general manager / senior manager / admin view: same, with **Executive** inserted just before Stage.

Details:
- Created: date only, compact (e.g. 13 Aug 2026).
- Vehicle: model · variant · colour.
- Customer: name on top, mobile below as a phone link with a small call button; hides when no mobile.
- Stage: compact dropdown on the row that saves instantly (Enquiry / Quotation / Booking / Invoiced / Lost). Read-only text without lead-manage permission. Changing it keeps the internal kanban stage in sync.
- Book: a dedicated Booking button placed just before Actions, always available (not only at Booking stage), opening the existing convert-to-booking dialog with the lead's customer and vehicle prefilled — same pattern as allocation from a booking. Shown only with booking-manage permission.
- Actions: edit.

## Filters

Single row that wraps on mobile:

```text
Search | All dealers | All branches | All executives | All stages
```

- Search moves to the front (name / mobile / enquiry no).
- "All teams" filter is removed.
- Executive options follow the branch filter: a branch shows only that branch's executives; a dealer alone shows that dealer's executives; otherwise all. Changing dealer or branch clears an executive selection that no longer applies.
- Stages: Enquiry, Quotation, Booking, Invoiced, Lost.
- Executive filter stays hidden for own-scope users.

## Kanban view

Three columns only: **Enquiry**, **Quotation**, **Lost** (Booking and Invoiced drop off the board — those leads move on to bookings). Columns are driven by the lead's sales cycle; a lead already at Booking/Invoiced is not shown on the board.

Each card shows:
- Customer name.
- Mobile number as a tap-to-call link with a small call button.
- Vehicle: model · variant · colour.
- Dealer / branch and executive on the footer line, as today.

Drag between the three columns updates the lead's sales cycle (and internal stage) directly; the follow-up / won-loss prompts are replaced by that simple move. Cards stay clickable to open the same Capture Lead form for editing.

## Technical notes

- `src/routes/c.$slug/sales.leads.tsx`: rebuild the filter bar and table body; drop the `team` search param and the sales-team column; `showExecutiveColumn` from effective scope level (`!== "own"`); reuse `filterSalesEmployees` from `SalesEmployeeField.tsx` for executive options; inline stage `Select` mutating `leads.sales_cycle` + `stage` via `stageForCycle`, invalidating the `leads` query; booking button reuses `ConvertLeadToBookingDialog`.
- `src/components/sales/LeadsKanban.tsx`: replace `COLUMNS` with enquiry / quotation / lost keyed on `sales_cycle`, filter out booking/invoiced leads, simplify the drop handler to a direct cycle update, and rewrite `LeadCard` for name / call link / vehicle. Remove the now-unused follow-up and won-loss dialogs; card click opens `LeadCaptureDialog` instead of the local edit dialog.
- Capture/edit dialog itself stays unchanged.
