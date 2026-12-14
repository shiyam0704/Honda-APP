# Limit "Link lead" to the executive's own leads

When an executive creates a booking, the "Link lead (optional)" dropdown lists every lead in the workspace, including other executives' customers. It should only list leads that belong to the signed-in person, using the same visibility rules already applied on the Leads page.

## Behaviour after the change

- Executive / staff: only leads where they are the executive (or leads they created that have no executive set).
- Manager / general manager: leads across their dealer.
- Admin / senior manager: all leads, unchanged.

This applies everywhere the picker appears: the Bookings page form and the "Book customer" dialog on a vehicle unit.

## Technical notes

- `src/components/sales/LeadPicker.tsx`: in `useLinkableLeads`, read `scope` from `useWorkspace()` and pass the fetched rows through `scopeRows(rows, scope)` (the select already includes `dealer_id`, `location_id`, `executive_employee_id`). Add the scope level / dealer / branch / employee id to the react-query key so the list re-fetches per user.
- No change to the booking form, the lead prefill behaviour, or any database policy.
