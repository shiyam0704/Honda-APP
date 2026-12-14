# Insurance agencies + status on conversion

## What changes

1. **New setting: Insurance Agencies**
   - A new Settings page (Settings → Insurance Agencies) where admins add, edit, activate/deactivate and delete agencies, exactly like Departments.
   - Fields: Agency name, optional contact person, optional phone, Active toggle.

2. **Convert invoice to insurance dialog**
   - "Insurance company" text box becomes an **Agency** dropdown listing active agencies from the new setting.
   - Adds an **Insurance status** select: Applied / Active / Cancelled.
     - Default follows the existing rule: Active when a policy number is entered, otherwise Applied — but the user can override it.
     - Helper text stays: Applied = papers submitted to the agency · Active = policy issued · Cancelled = policy cancelled.
   - Wording across the dialog uses "Agency" instead of "Insurance company".

3. **Insurance list page** keeps its current columns; the Agency column now shows the selected agency name.

## Technical notes

- Migration: `public.insurance_agencies` (id, workspace_id, name, contact_name, phone, active, timestamps), with GRANTs for `authenticated`/`service_role`, RLS enabled, and workspace-scoped policies matching `departments`/`colour_groups`.
- New route `src/routes/c/$slug/settings.insurance-agencies.tsx` built on `CrudPage`, gated by the existing insurance permissions (`insurance.view` / `insurance.manage`); add the tile to `settings.index.tsx`.
- `ConvertInvoiceToInsuranceDialog.tsx`: query active agencies, replace the agency `TextField` with a `SelectField`, add a status `SelectField`, and write the chosen status into `sales_insurances.status`. `agency_name` continues to store the agency name text (no schema change to `sales_insurances`).
- Data sync: the four agencies already used by the 325 existing policies are inserted into `insurance_agencies` as active rows, so the dropdown matches history and existing records keep their agency:
  - Reliance (195 policies)
  - Oriental (55)
  - Royal Sundaram (44)
  - Shriram (31)
- Names are stored exactly as they appear today, so no existing insurance record needs editing.
