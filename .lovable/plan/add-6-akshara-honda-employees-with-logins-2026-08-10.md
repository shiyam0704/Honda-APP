# Add 6 Akshara Honda employees with logins

Load the uploaded sheet into the Honda company under the **AKSHARA Honda** dealer, and create an app login for each person.

## What the file gives us

6 people, all: Sales Executive, Sales department, dealer AKSHARA Honda, branch "DEFAULT LOCATION", joined 2024-01-15, Active, role Executive, with a login password.

Current state: AKSHARA Honda dealer exists with branches Akshara Honda Mannargudi (code DEFAULT LOCATION) and Akshara Honda koothanallur. The Sales department exists. No Akshara employees exist yet, so all 6 are new records.

## One data issue to settle

Two emails contain a space, which is not a valid email address:

- `mani kandan@akshara.com` → proposed `manikandan@akshara.com`
- `maha bharathi@akshara.com` → proposed `mahabharathi@akshara.com`

Also note two passwords end with a trailing space (`2026@Mani `, `2026@Maha `); the space will be trimmed so the passwords are `2026@Mani` and `2026@Maha`.

Tell me if you want different values, otherwise I'll use these.

## What gets created

For each of the 6 rows:

- Employee record: name, corrected email, phone, Sales Executive, Sales department, dealer AKSHARA Honda, branch Akshara Honda Mannargudi, joined 2024-01-15, Active.
- An app login with the **Executive** role and the sheet password, so each person signs in at the company URL and sees only Sales and Leads.

Rows matching an existing employee (by email) are updated rather than duplicated.

## Technical notes

- Rows written to `public.employees` for workspace `honda`, `dealer_id` = AKSHARA Honda, `location_id` = Akshara Honda Mannargudi, `department_id` = Sales.
- Logins created as auth users plus a `workspace_members` row with role `executive` for the Honda workspace.
- Passwords are taken from the sheet (trimmed); users should change them after first sign-in.
- No schema or code changes — data load only.
