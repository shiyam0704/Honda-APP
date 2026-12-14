# Remove the blank "—" choice from status dropdowns

Every dropdown in the app currently starts with an empty "—" entry. For status and stage fields that blank choice is invalid — a lead, booking, invoice, insurance or registration must always have a status.

## What changes

Status/stage dropdowns will list only real values, with no blank "—" row:

- Lead: Stage (Enquiry / Quotation / Lost)
- Booking: Status (Draft / Confirmed / Cancelled) — in the booking form and in the Lead → Booking dialog
- Invoice: Status — in the invoice form, Booking → Invoice and Allocation → Invoice dialogs
- Insurance: Status — in the insurance form and the Invoice → Insurance dialog
- Registration: Status — in the registration form and the Invoice → Registration dialog

Optional dropdowns (customer, dealer, policy type, purchase type, gender, etc.) keep the blank option, since leaving them empty is valid.

## Technical detail

- `src/components/app/FormFields.tsx`: add an optional `allowEmpty` prop to `SelectField` (default `true`); when `false`, the `<option value="">—</option>` row is not rendered.
- Pass `allowEmpty={false}` on the status/stage selects in:
  `src/components/sales/LeadCaptureDialog.tsx` (Stage),
  `src/routes/c.$slug/sales.bookings.tsx`,
  `src/routes/c.$slug/sales.invoices.tsx`,
  `src/routes/c.$slug/sales.insurance.tsx`,
  `src/routes/c.$slug/sales.registrations.tsx`,
  `ConvertLeadToBookingDialog.tsx`, `ConvertBookingToInvoiceDialog.tsx`,
  `ConvertAllocationToInvoiceDialog.tsx`, `ConvertInvoiceToInsuranceDialog.tsx`,
  `ConvertInvoiceToRegistrationDialog.tsx`.
- Each of these forms already defaults its status state to a valid value, so no data migration is needed.
