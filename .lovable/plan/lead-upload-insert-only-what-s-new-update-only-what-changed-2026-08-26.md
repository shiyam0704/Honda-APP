# Lead upload: insert only what's new, update only what changed

Today the upload already avoids duplicates — a row that matches an existing enquiry (by Enquiry #, or mobile + model) is merged into that enquiry instead of inserted. The gap is that **every** matched row is rewritten on every upload, even when the file carries the same values as last time, so re-uploading the same file reports hundreds of "updates" and touches rows needlessly.

## What changes

1. **New enquiries** — inserted as new (unchanged behaviour).
2. **Existing enquiries** — compared field by field against what is stored. Only the fields whose value actually differs are written; blank values in the file never overwrite stored data. Follow-up fields (follow-up count, last/next follow-up date, status, executive, stage dates) are treated as the newest truth and update the same enquiry.
3. **No change** — a matched row whose values are identical to the stored enquiry is skipped entirely: no write, and it is not counted as an update.

The original enquiry number and the earliest enquiry date are always preserved.

## Preview before importing

The preview cards become four counts:

- New enquiries
- Updated (only rows with real changes; shows which rule matched and how many fields differ)
- No change (skipped)
- Not found / skipped rows

The preview table gets a small "changes" column listing the field names that will be updated for that row, so it is clear what the import will do before confirming.

Import history then records true insert/update counts.

## Technical notes

- `src/routes/c.$slug/leads.upload.tsx`: the existing-enquiry query currently selects only id, enquiry_no, mobile, model and enquiry_date. Widen it to select all columns the importer writes so a real diff is possible.
- `src/lib/lead-upload-match.ts`: add a `diffFields(existing, incoming)` helper that returns the changed subset — skipping empty incoming values, normalising dates to date-only and text with trim/case-insensitive compare so formatting noise is not treated as a change. `raw` is merged as today and does not by itself count as a change.
- Both lanes (enquiry export and follow-up summary) route through the same diff, so an unchanged follow-up file is a no-op.
- Rows with an empty diff are dropped before the update loop, which also cuts the number of round trips on repeat uploads.
- No schema change.
