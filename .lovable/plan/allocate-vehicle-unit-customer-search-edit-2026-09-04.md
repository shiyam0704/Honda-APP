# Allocate vehicle unit: customer search + edit

## Today

The "Allocate vehicle unit" dialog picks the booking from a plain dropdown listing every open
booking as `number · customer · phone`. With hundreds of bookings this is hard to scan, and the
customer name/phone shown afterwards is read-only — a typo made at booking time has to be fixed
on the Bookings page and the dialog reopened.

## Changes (dialog only — `src/components/sales/AllocateUnitDialog.tsx`)

### 1. Searchable customer / booking picker

Replace the booking dropdown with the same search-and-pick control the Booking form already uses
for leads:

- A search box: type customer name, phone or booking number.
- A short result list underneath showing customer name, phone, booking number, and the booked
  model / variant / colour, with the unit-matching bookings still sorted first when the dialog is
  opened from a fixed unit.
- Picking one selects it and collapses the list to the chosen customer with a "Change" button.
- Bookings that already have an active allocation stay hidden unless the existing
  "allocate another unit" confirmation is ticked, exactly as today.

### 2. Edit the customer on the allocation

Next to the customer line in the summary panel, add an **Edit** action that opens a small inline
form with **Customer name** and **Mobile**, prefilled from the booking (or, when changing an
allocated unit, from the allocation).

- Saving writes the corrected name/phone to the allocation and to its linked booking, so both
  stages stay in step, and to the customer record when the booking is linked to one.
- Available in both modes: new allocation and "Change allocated unit".
- Only name and mobile are editable here; vehicle, dealer/branch and executive keep coming from
  the booking and the unit.

Everything else — model/variant/colour cascade, unit search, executive resolution, duplicate-unit
guard — is unchanged.

## Technical notes

- No schema change. Edits touch `sales_allocations.customer_name/customer_phone`,
  `sales_bookings.customer_name/customer_phone` and, when present, `customers.name/phone`.
- The picker reuses the existing `bookingsQ` data already loaded by the dialog, so no extra query;
  it follows the `LeadPicker.tsx` layout for consistency.
- After a customer edit the dialog invalidates `sales_allocations`, `sales_bookings` and
  `allocations-active` so lists refresh.
