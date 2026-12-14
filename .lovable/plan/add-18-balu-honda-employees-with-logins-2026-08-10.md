# Add 18 Balu Honda employees with logins

Load the uploaded employee sheet into the Honda company, under the **Balu Honda** dealer, and create an app login for each person.

## What the file gives us

18 people, all with: email, phone, Sales Executive, Sales department, Balu Honda dealer, branch "Mainlocation", joining date, Active, role Executive, and a login password.

Current state: the company has one employee ("Test Emp"); departments Sales and Administration exist; "Mainlocation" is the code of the branch **Balu Honda Thanjavur**, so everyone maps there.

## Three data issues to settle before loading

1. **Duplicate email** — ARUNKUMAR C and ARUNKUMAR N K both use `arunkumar@balu.com`. Emails must be unique per company, so one must change. Proposed: keep `arunkumar@balu.com` for ARUNKUMAR C and use `arunkumarnk@balu.com` for ARUNKUMAR N K.
2. **Invalid joining date** — VENKATRAMAN G has 2024-01-32, which is not a real date. Proposed: 2024-01-31.
3. **Branch name** — the sheet says "Mainlocation" (a location code). It will be read as the branch Balu Honda Thanjavur.

If you prefer different values for 1 and 2, tell me and I'll use those instead.

## What gets created

For each of the 18 rows:

- Employee record: name, email, phone, Sales Executive, Sales department, dealer Balu Honda, branch Balu Honda Thanjavur, joining date, Active.
- An app login with the **Executive** role and the password from the sheet, so each person can sign in at the Balu Honda company URL and see only Sales and Leads.

Existing "Test Emp" is left untouched. Rows matching an existing employee are updated rather than duplicated.

## Technical notes

- Rows written to `public.employees` for workspace `honda`, `dealer_id` = Balu Honda, `location_id` = Balu Honda Thanjavur, `department_id` = Sales.
- Logins created as auth users plus a `workspace_members` row with role `executive` for the Honda workspace.
- Passwords are taken verbatim from the sheet; users should change them after first sign-in.
- No schema or code changes — data load only.
