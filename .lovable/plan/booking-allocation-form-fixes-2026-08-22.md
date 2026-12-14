# Booking & allocation form fixes

## Book customer form

- **Searchable lead link** — "Link lead (optional)" becomes a searchable picker: a text box to type a customer name, phone or lead number, with the matching leads listed below to pick from (still optional, still limited to the leads the signed-in person may see). Clearing the search / choosing "no lead" keeps today's behaviour.
- **Dealer, Branch, Executive required** — same as Capture Lead: no blank "—" option; each loads its default (the user's own dealer / branch / own name, or the first available option) automatically.

## Allocate vehicle unit dialog

- **Remove the "Allocation number" field** — the number is left blank and handled as before by the record itself.
- **Model shows the real model** — today the Model dropdown can sit on a blank "—" when the booked vehicle is resolved only through the units list. It will resolve the booked model from the vehicle catalogue (model of the booking's variant, falling back to the lead), so the exact booked model is preselected and named; when that model has no free stock it still shows the model name with a "no stock" note instead of a blank.
- **Executive next to the customer** — the customer summary box gains an "Executive" line showing the booking's sales executive name (falling back to the unit's EXE.NAME).

## Technical notes

- `src/components/sales/LeadPicker.tsx`: add a search input + filtered result list (Command/Popover style like other pickers) in place of the plain `SelectField`; keep `useLinkableLeads` and the `onSelect(lead)` contract unchanged.
- `src/components/sales/BookingForm.tsx`: pass `noEmpty` to `DealerBranchSelect` and `required` to `SalesEmployeeSelect` (both already support auto-select of the first/own option).
- `src/components/sales/AllocateUnitDialog.tsx`: drop the `Allocation number` `TextField` (line 721) and stop sending a typed `number`; use `useVehicleCatalog` to map variant → model for the prefill instead of relying only on `variantToModel` built from unit rows, and label the fallback option with the real model name; add the executive line to the `selectedBooking` summary box using `useSalesEmployees` lookup on `booked_by_employee_id`.
- No database or permission changes.
