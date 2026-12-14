# Convert to registration: frame / engine prefill + new status set

## 1. Frame number and engine number load automatically

The wording "Chassis number" is dropped everywhere — the fields are labelled **Frame number** and **Engine number**, matching the unit pages. The convert dialog currently only fills them when the record has a linked vehicle unit; it will also fall back to the frame / engine numbers already stored on the insurance record, so they are pre-filled for every row and stay editable.

## 2. Drop "Temporary reg no"

The temporary registration field is removed from the convert dialog. Permanent reg no stays.

## 3. New registration statuses

Replace Pending / Temporary / Permanent / Cancelled with:

- **Applied** — documents submitted to RTO
- **Plate Issued** — permanent registration number received
- **Registered** — plate fixed and RC book issued
- **Cancelled**

New registrations default to Applied. A short helper line under the status field explains each meaning. The Registrations list keeps showing the status and now shows the permanent reg number only (no temp fallback).

## Technical notes

- `src/components/sales/ConvertInvoiceToRegistrationDialog.tsx`: extend the passed-in record with optional `chassis_no` / `engine_no` (DB columns keep their names) and seed state from them before the unit query resolves; relabel the inputs to Frame number / Engine number; remove `temp_reg_no` from state, form and payload (column stays in the table, written as null); swap the `STATUS` list to applied / plate_issued / registered / cancelled with default `applied`.
- `src/routes/c.$slug/sales.insurance.tsx`: pass `chassis_no` and `engine_no` from the insurance row into the dialog.
- `src/components/sales/RegistrationsList.tsx` and `src/components/stocks/unit-dialogs.tsx`: use the same status options and drop the temp reg no input / fallback display.
- Existing registration rows: map old statuses to the new set (pending → applied, temp → applied, permanent → plate_issued) so nothing shows a blank status. No schema change.
