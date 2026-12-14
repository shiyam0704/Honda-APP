# Registration without insurance: allow "Applied", block "Completed", show warning

## What changes
1. **Convert invoice to Registration (manual)** – if the invoice has no insurance policy in the app:
   - A clear yellow warning appears: "Insurance data pending for this vehicle (invoice no., frame no.). Registration can be applied but cannot be completed until insurance is entered."
   - The registration can still be saved as **Applied**. Entering a registration number / marking **Completed** is blocked with the same message.
2. **Registration Excel upload** – rows whose invoice has no insurance are still imported, but kept as **Applied** (registration number stored as pending, not completed). Preview and result screens list these rows under "Insurance pending – kept as Applied".
3. **Registrations list** – an "Insurance pending" tag on affected rows, plus a filter to show only them. Editing such a row to Completed shows the warning and is blocked.
4. **Auto-complete later** – once insurance is uploaded/entered for that vehicle, the warning disappears and the registration can be completed (upload re-run or edit).
5. **The 15 BH vehicles found earlier** (registered on 17-11-2026 without insurance) – moved back to **Applied** with the "Insurance pending" tag, keeping their registration numbers saved, so they show up for follow-up. (Only if you confirm.)

## Technical details
- Shared helper `hasLiveInsurance(invoiceId, unitId, frame)` in `src/lib/` (match by invoice_id, vehicle_unit_id or chassis_no, live statuses only) + unit test.
- Apply in `ConvertInvoiceToRegistrationDialog.tsx`, `uploads_.registration.tsx`, `RegistrationsList.tsx`/CrudPage edit, and the assistant apply path.
- Status values follow the existing registration status field (applied vs completed/registered); no schema change expected.
- Dashboards counting "registered" continue to count only Completed.
