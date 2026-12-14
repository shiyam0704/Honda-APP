# Prevent duplicate enquiries during lead upload

Today an upload only recognises a repeat when the **Enquiry #** matches exactly. Anything else — the same customer re-entered by the portal under a new enquiry number — lands as a brand-new enquiry and inflates the funnel counts.

## New duplicate rules

An incoming row is treated as an update to an existing enquiry when any of these match inside the same company:

1. Same Enquiry # (existing behaviour).
2. Same mobile (last 10 digits) **and** same model interest.

In both cases the existing enquiry row is merged/updated with the newer values — never inserted as a second enquiry. The original enquiry number and its earliest enquiry date are kept; newer follow-up counts, dates, status, executive and vehicle details overwrite the old values. Blank incoming values never wipe existing data.

Rows that match nothing are imported as new.

## Follow-up summary uploads

The follow-up summary lane always refreshes the matched enquiry with the values from the newly uploaded file: follow-up count, last and next follow-up date, status, lost reason, stage dates and executive are taken from the new file even when they differ from what is stored. It never creates a second enquiry — unmatched rows are reported, not inserted.


## Already-known customers

A row whose mobile already exists in Capture Leads or on an invoice is not imported as a fresh enquiry. It is linked to that existing lead/customer instead and listed separately in the preview as "already in sales", so the lead report does not double count the same buyer.

## Upload preview

The preview before importing will split rows into four clear buckets with counts:

- New enquiries
- Updates to existing enquiries (showing which rule matched: enquiry number, or mobile + model)
- Already in Capture Leads / invoiced
- Skipped (missing enquiry number or unreadable row)

Duplicates repeated **inside the same file** collapse to a single row too, with the last occurrence winning.

## Technical notes

- `src/lib/lead-enquiries.ts`: add a normalised match key helper (digits-only last-10 mobile + normalised model text) and return per-row classification from the parser.
- `src/routes/c.$slug/leads.upload.tsx`: before importing, load existing `lead_enquiries` (id, enquiry_no, mobile, model) plus the workspace's `leads` and `sales_invoices` mobiles for the selected dealer, build lookup maps, and classify every parsed row.
  - New rows: `upsert` on `workspace_id,enquiry_no` as today.
  - Mobile+model matches: `update` by existing row `id`, merging only non-empty incoming fields (and merging the `raw` JSON rather than replacing it).
  - Sales matches: set `captured_lead_id` when an internal lead is found, still update enquiry data, but count them in their own bucket.
- Both upload lanes (enquiry export and follow-up summary) use the same classification path.
- No schema change needed; the existing `UNIQUE (workspace_id, enquiry_no)` constraint stays as the last line of defence.
