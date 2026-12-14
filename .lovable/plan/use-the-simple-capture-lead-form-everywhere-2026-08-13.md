# Use the simple Capture Lead form everywhere

Right now, "Add Lead" and the edit pencil on Sales → Capture Leads open a 4-step wizard (Customer → Product → Details → Status) that re-asks Executive and Sales Team and feels like a different app. That wizard goes away.

## What changes

- Both **Add Lead** and **Edit Lead** open the same simple single-screen Capture Lead form.
- The form keeps its current fields: Name, Contact, Stage, Mode of Payment, Dealer/Branch, Executive, Model, Variant, Colour, Notes.
- No separate "Sales Team" question, no second Executive step — the Executive auto-fills from the signed-in employee as it does today.
- **Stage** options become: Enquiry, Quotation, Booking, Invoiced, Lost (replacing New / Contacted / Qualified / Won / Lost).
- Editing loads the existing lead's values into the same form and updates that record.
- The leads table, Kanban and filters keep working — the stage list they read stays the shared Enquiry → Quotation → Booking → Invoiced → Lost set.

## Technical notes

- `src/components/sales/LeadCaptureDialog.tsx`: accept an optional `lead` prop; prefill state from it when present; switch the local `STAGES` list to the shared `SALES_CYCLES`; write both `sales_cycle` and the derived `stage` (via `stageForCycle`) so Kanban/board logic is unaffected; update instead of insert when a lead id is present.
- `src/routes/c.$slug/sales.leads.tsx`: replace `LeadWizard` usage with `LeadCaptureDialog`, passing the `editing` record.
- Move `SALES_CYCLES`, `stageForCycle` and the `LeadRecord` type into a small shared module (or keep exporting them from `LeadWizard`) so the leads route and Kanban imports stay valid; delete `LeadWizard.tsx` once nothing imports it.
