# Fix: in-transit stock file won't update

## What we know

The failure is in the stock file upload (Sync Stock File / supplier import) when the file contains in-transit vehicles. The diagnosis is not confirmed yet, so the first step is to reproduce it with the actual file.

Two things are worth checking, because the transit export from HMSI is not the same shape as the opening-stock file:

- Column names — the importer only recognises a fixed set of headers (Frame #, Chassis No, Engine No, Model Name, LOCATION, etc.). A transit file that names a column differently produces rows with no frame number, and every row is then dropped as a problem instead of being imported.
- Partial file handling — a transit-only file lists just the units on the road. The sync compares it against every unit of the dealer, so the rest of the stock is reported as "missing", which makes the summary look wrong even when the transit rows are fine.

## Plan

1. Reproduce with your file: parse the uploaded transit file, list the detected headers, and confirm exactly which step drops the rows (parse, product match, or apply).
2. Fix the cause found:
   - If headers don't match, add the transit file's header names as aliases so frame/engine/model/colour/location are picked up.
   - If rows are rejected because the product doesn't exist, show the exact unmatched model list in the preview instead of a generic error, and let the row still import as In Transit where the model/variant/colour are known.
   - If it's the partial-file case, treat a transit upload as additive: only rows in the file are created/updated, nothing else is flagged.
3. Make the outcome readable: the preview must show new / updated / unchanged / skipped counts with reasons, and the apply step must report how many units are now In Transit.
4. Verify by uploading the same file again and confirming the units appear under In Transit for the correct dealer, with no branch, and can then be received into a branch.

## What I need

Please attach the transit file you were trying to upload (the exact one that failed), and tell me which dealer it belongs to. Without it I'd be guessing at the column layout.
