# Remove captured leads from the app

Sales now start at Booking. Keep the Leads section (the imported enquiries) and remove everything to do with captured leads.

## Changes
1. **Stock Search / Current Stock**: remove the "Capture lead" button and its pop-up from the unit cards and the list.
2. **Sales menu**: remove the "Capture Leads" tile and its page. The old link will go to the Sales menu.
3. **Booking form**: remove the "pick a lead" box. You type the customer details directly. Saving a booking no longer creates a hidden captured lead behind the scenes. This also applies to booking from a unit.
4. **Dashboards and other screens**: My Dashboard, the sales counts and the allocation screens no longer read captured leads. My Dashboard's enquiry figure uses imported enquiries only.
5. **Delete old records** (your choice): permanently delete all 725 captured leads.
   - The 618 bookings linked to them keep their customer name, phone and every other detail. Only the link is cleared.
   - The 118 imported enquiries linked to them lose only that link. The enquiries themselves stay.

## Not changed
The Leads menu (Lead Dashboard, Executive Performance, Lead Duration, Lead Data, Upload) stays as it is.

## Technical notes
- Delete `sales.leads.tsx`, `LeadCaptureDialog.tsx`, `LeadsKanban.tsx`, `LeadPicker.tsx`, `ConvertLeadToBookingDialog.tsx` and `booking-lead.ts`. Change `/c/$slug/sales/leads` into a redirect to `/c/$slug/sales`.
- `CurrentStockView.tsx`: remove the `leadOpen`/`leadDefaults` state, the button and the dialog.
- Edit `BookingForm.tsx`, `unit-dialogs.tsx`, `sales.index.tsx` and `nav.ts` (drop the `/sales/leads` permission entry).
- Remove every read of the `leads` table from `dashboard.queries.ts`, `my-dashboard.queries.ts`, `invoice-status.ts`, `stage-rollback.ts`, `AllocateUnitDialog.tsx` and `assistant/apply.functions.ts`. `leads.upload.tsx` stops matching enquiries to captured leads.
- Data: `delete from public.leads` using the SQL tool. The foreign keys on `sales_bookings.lead_id` and `lead_enquiries.captured_lead_id` already clear themselves when a lead is deleted. The table stays in the database, empty. The Excel downloads for leads are removed.
- Checks: tsgo, vitest, and a browser check of Stock Search, the Sales menu and a new booking.
