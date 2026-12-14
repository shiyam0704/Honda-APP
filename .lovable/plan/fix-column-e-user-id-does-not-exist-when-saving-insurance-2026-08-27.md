# Fix: "column e.user_id does not exist" when saving insurance

Saving insurance for invoice TN14000226V02212 fails because the audit-logging trigger that records who changed a record looks up the staff member using a field that does not exist on the employee records.

Confirmed: the employees table has no `user_id` column (columns are id, workspace_id, name, email, phone, designation, department_id, location_id, joined_at, active, created_at, dealer_id), but the audit trigger function joins on `e.user_id = auth.uid()`. Every insert/update/delete on invoices, insurance and registrations hits this and errors.

## Change

Update the audit trigger function so the "who did it" label is resolved without the missing field:

- Take the name from the user's profile first.
- If there is no profile name, match the staff record by the signed-in user's email address instead.
- If neither exists, keep the existing "System / data sync" fallback for background changes.

No table, permission or UI changes. All existing audit entries stay as they are; new entries will again record the correct person.

## Technical note

Single migration replacing `public.log_audit_event()`: drop the `FULL JOIN public.employees e ON e.user_id = auth.uid()` and instead do `SELECT full_name FROM public.profiles WHERE id = auth.uid()`, falling back to `SELECT name FROM public.employees WHERE lower(email) = lower((SELECT email FROM auth.users WHERE id = auth.uid()))`. Function stays SECURITY DEFINER with `search_path = public`; triggers are unchanged.
