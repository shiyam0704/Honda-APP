# Make the Enquiry Detailed Report upload work

## What is wrong (confirmed)

The Enquiry Detailed Report files use **different column names** than the two formats the upload page accepts today, so the file is rejected before anything is read and only "File is missing required columns" is shown. Nothing is a data or permission problem.

| This file | What the app expects |
| --- | --- |
| Enquiry Number | Enquiry # (enquiry lane) / Enquiry Name (follow-up lane) |
| Enquiry Created Date | Created Date |
| Enquiry Sales Stage | Sales Cycle |
| Customer First Name / Customer Last Name | First Name / Last Name |
| Mobile No. | Mobile Phone # |
| Current follow up date | Last follow up date |

Second confirmed point: **the repeated enquiry numbers are fine and usable.** In `Enquiry_Detailed_Report_77.xlsx` there are 385 rows but only 91 enquiries — one row per follow-up activity (each with its own Follow Up Id, current/next follow-up date and remark). All rows of an enquiry share the same customer, model, executive and created date. `Enquiry_Detailed_Report_76.xlsx` is the same report with one row per enquiry (91/91).

The report has **no Division / Dealer column**, so dealer and branch come from the executive name, which the app already handles.

## Plan

1. **Accept this report format in the enquiry lane**
   - Match each field under either name: Enquiry Number, Enquiry Created Date, Enquiry Sales Stage, Customer First/Last Name, Mobile No., Model Name, Model Variant, Color, Enquiry Source, Enquiry Type, Enquiry Classification, Purchase type, Customer Type, Date of Birth, Closure Remarks.
   - The file is accepted when an enquiry-number column and a created-date column exist under any accepted name.
   - Keep day-first (DD-MM-YYYY) date reading.

2. **Group the repeated rows by enquiry number**
   - All rows sharing an enquiry number collapse into one enquiry — never several.
   - Follow-up count = number of distinct follow-up entries for that enquiry.
   - Last follow-up = latest "Current follow up date"; next follow-up = latest "Next follow up date"; latest remark kept as the follow-up remark.
   - Created date = earliest created date seen; stage, customer, model, colour and executive taken from the most recent row.
   - Rows with a blank follow-up date still count towards the enquiry, they just don't move the dates.

3. **Map the stage correctly**
   - Enquiry / Booking / Invoiced / Enquiry Lost map to the app's existing stages.
   - Stage dates already stored are kept when the file does not supply them.

4. **Keep existing safeguards**
   - Duplicate rules unchanged: match by enquiry number, then mobile + model; never a second enquiry for the same customer.
   - Only changed fields are written, so re-uploading the same file is a no-change import.
   - Dealer and branch continue to come from the matched staff record.

5. **Better rejection message**
   - If a file still cannot be read, name the missing column and list the columns found.

## Verification

- Upload the 385-row file and confirm it reads as 91 enquiries with follow-up counts of up to 9.
- Upload the 91-row file and confirm the same 91 enquiries, with no duplicates created.
- Confirm invoiced and lost rows land on the right stage.
- Re-upload and confirm it reports no changes.

## Technical notes

- Alias-based header lookup plus per-enquiry aggregation in `src/lib/lead-enquiries.ts` (`mapRow`, `REQUIRED_HEADERS`, `parseLeadEnquiryFile`), keyed on the normalised enquiry number.
- No database or schema change; `src/routes/c.$slug/leads.upload.tsx` keeps its current classification and write path.
