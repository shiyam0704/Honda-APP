# Match the Register form to the Insurance form

The "Convert invoice to insurance" dialog shows customer, dealer/branch, frame and engine in a fixed grey summary box at the top, and only the fields you actually type into below. The registration dialog still shows those as editable text inputs. Make it match.

## Changes to "Convert to registration"

- Add the same read-only summary box at the top: Customer, Dealer / Branch, Frame, Engine — pulled from the source record (insurance/invoice) and the vehicle unit, not editable.
- Remove the editable Customer name, Dealer/Branch select, Frame number and Engine number fields from the form.
- Keep only what needs input: Registration date, Permanent reg no, RTO office, Status (Applied / Plate Issued / Registered / Cancelled), Notes.
- Reference number field is dropped from the form (auto/blank), matching the insurance dialog which has no reference field.
- Duplicate warning banner and the save behaviour stay as they are today.

## Technical notes

- `src/components/sales/ConvertInvoiceToRegistrationDialog.tsx`: adopt the insurance dialog's layout — `useLocations` + `formatDealerBranch` for the summary box; keep `customer_name`, `dealer_id`, `location_id`, `chassis_no`, `engine_no` in state (still sent in the insert payload) but render them read-only.
- Frame/engine keep the existing prefill chain: values passed in, else looked up from `vehicle_units`.
- No database or permission changes.
