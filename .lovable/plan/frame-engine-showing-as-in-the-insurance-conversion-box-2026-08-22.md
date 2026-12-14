# Frame / Engine showing as "—" in the insurance conversion box

## What I checked

In the database the data is fine: of 541 invoices, only **1** has no vehicle linked, and only that same one has no frame/engine number. The invoice in your screenshot (TN14BB0226V00333 — THENMOZHI VIVEK) does have both frame `ME4JK420HTG063256` and engine `JK42EG0121346` stored on its unit. So this is a display bug in the dialog, not missing data.

## Cause

"Convert invoice to insurance" fills frame and engine in two steps:

1. When the dialog opens it resets every field, including chassis/engine, to blank.
2. A separate step copies frame/engine in **only when the vehicle lookup result changes**.

The lookup result is cached per invoice. So the first time you open the dialog for an invoice it fills in correctly, but if you close and reopen the same invoice (or the cached result is reused), step 1 blanks the fields and step 2 never runs again — you see "—". The registration conversion dialog uses the same pattern and has the same issue.

## Fix

- Derive the read-only Frame / Engine shown in the summary box straight from the fetched vehicle unit instead of from form state, so it always reflects the unit.
- Seed the chassis/engine values used on save from the unit whenever the dialog opens, rather than only when the lookup result changes (keep any value the user typed).
- Show a short "Loading…" placeholder while the unit lookup is in flight so a blank never looks like missing data.
- Apply the same correction to the invoice → registration dialog.

## Note on the one genuinely blank invoice

One invoice has no vehicle unit attached at all, so it will legitimately show "—". If you tell me which one it should point to, I can link it.

## Technical notes

Files: `src/components/sales/ConvertInvoiceToInsuranceDialog.tsx` and `src/components/sales/ConvertInvoiceToRegistrationDialog.tsx`. Replace the `unit.data`-dependent `useEffect` with values read from the unit query for display, and include the unit data in the open-reset effect for the saved payload. No schema or query changes.
