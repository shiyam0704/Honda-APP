# Expected delivery and customer engagement

## Booking

- Add an **Expected delivery date** field to the booking form.
- Require it for new bookings; existing bookings without a date remain valid and show `—` until edited.
- Save it with the booking and prefill it when an existing booking is edited.
- In the Bookings list, show the expected delivery date directly beneath the customer name and mobile in the **Customer** column.
- Add **Expected delivery date** to the booking Excel download.

## Allocation

- Add a required **Customer engagement** selector with exactly two choices: **Fixed** and **Open**.
- Default new allocations to **Open**; preserve the saved choice when changing an allocated unit.
- Show the selector in the allocation form after the customer summary.
- In the Allocations list, show a clear **Fixed** or **Open** label beside the customer details in the **Customer** column.
- Add **Customer engagement** to the allocation Excel download.

## Data and compatibility

- Add nullable `expected_delivery_date` to bookings and nullable `customer_engagement` to allocations, restricted to `fixed` or `open` when present.
- Existing records are not given an assumed value: missing dates and engagement show `—` until edited.
- Update booking/allocation reads, shared form state, allocation change mode, and exports so the values remain consistent.
- No permission, workflow, status, stock, or archival behavior changes.

## Verification

- Create and edit a booking and confirm its expected delivery date saves and appears beside the customer.
- Allocate a unit with both **Fixed** and **Open**, then confirm the saved label appears beside the customer and survives unit changes.
- Confirm both Excel downloads contain the new columns.
- Run the existing type and automated checks.
