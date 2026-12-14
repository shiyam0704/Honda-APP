# Fix the three "no staff record" executives on lead upload

## What's actually wrong

All three executives named in the upload warning **do exist** in the Staff Directory:

| Name in file | Staff record | Branch |
|---|---|---|
| AJMAL IMRAN . (142 rows) | two records — see below | Thiruvaiyar / Thanjavur |
| ARUNKUMAR N K (69 rows) | ARUNKUMAR N K, arunkumarnk@balu.com | Balu Honda Thanjavur |
| ARUNKUMAR C (49 rows) | ARUNKUMAR C, arunkumar@balu.com | Balu Honda Thanjavur |

They are reported as missing because the name matcher drops single-letter
initials and then refuses any name key that two people share:

- "ARUNKUMAR C" and "ARUNKUMAR N K" both reduce to `arunkumar` → treated as
  ambiguous → both dropped.
- "AJMAL IMRAN" and the duplicate record "AJMAL IMRAN ." both reduce to
  `ajmal imran` → both dropped.

So it is a genuine data duplicate for Ajmal, and a matcher limitation for the
two Arunkumars.

## Changes

1. **Merge the Ajmal duplicate.** Keep `AJMAL IMRAN` (ajmal@balu.com, Sales
   department, branch Balu Honda Thiruvaiyar). Move the 74 enquiries currently
   pointing at the duplicate `AJMAL IMRAN .` (Thanjavur, no email, no
   department) onto the kept record, then delete the duplicate. After this,
   Ajmal's leads report under Thiruvaiyar.

2. **Make the matcher keep initials as a tiebreaker.** When the base name key is
   shared by more than one active person, fall back to comparing the initials
   too, so "ARUNKUMAR C" and "ARUNKUMAR N K" each resolve to their own record
   instead of both being discarded. Names that stay genuinely ambiguous are
   still left unassigned rather than guessed.

3. **Re-check after the fix** that the upload preview reports 0 unmatched
   executives for this file, and backfill dealer/branch on the existing
   `lead_enquiries` rows for the two Arunkumars so past imports also report
   under Balu Honda Thanjavur.

The two "Vinoth V" records belong to other companies (Smart Marketing System /
Smart IT Solutions), not Balu Honda, so they are left untouched.

## Technical notes

- `src/lib/employee-match.ts`: build a secondary index keyed by
  `base key + sorted initials`; `matchEmployee` tries the exact base key first,
  then the initials-qualified key when the base key was dropped as ambiguous.
- Data changes run as data updates (no schema change): repoint
  `lead_enquiries.dse_employee_id` from the duplicate Ajmal id to the kept id,
  delete the duplicate `employees` row, and refresh `dealer_id` / `location_id`
  on enquiries linked to the two Arunkumar records.
- No permission, RLS, or route changes.
