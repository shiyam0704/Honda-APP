# Fix Smart Assistant spreadsheet reading

## Confirmed cause

The attachment is uploaded successfully, but `ChatWindow` clears the request attachment reference with a zero-delay timer immediately after `sendMessage`. The AI chat transport may construct its HTTP request after that timer runs, so `/api/assistant` receives the user-visible filename text but no file metadata/storage path. Without that path, the server cannot download or parse the CSV/XLS/XLSX rows. The recent saved messages confirm that only attachment labels were retained.

## Changes

1. **Make attachment delivery request-safe**
   - Keep the selected file metadata attached until the transport has copied it into the outgoing request.
   - Consume/clear only the one-message pending attachment after the request body is created, rather than on a timer.
   - Continue reusing the active attachment on clarification replies until the user clears it or changes conversations.

2. **Persist attachment metadata with chat messages**
   - Save validated attachment metadata in the existing `assistant_messages.attachments` field.
   - Restore active attachments when reopening the same conversation, so switching between the floating and full assistant views does not lose the file.
   - Keep workspace, user, and conversation path validation before any download.

3. **Make parsing explicit and reliable**
   - Parse CSV, XLS, and XLSX server-side and include detected sheets, columns, total row counts, and all rows that fit the safe request budget.
   - Return a clear parsing error when download or workbook parsing fails instead of letting the model infer that rows are unavailable.
   - Show an attachment status in chat such as “570 rows ready” or the precise failure reason before AI processing.

4. **Verify end to end**
   - Upload one CSV and one XLS/XLSX file, confirm the server receives their paths, and verify detected columns and row counts.
   - Send a clarification reply without re-uploading and confirm the same rows remain available.
   - Reopen the conversation and confirm the attachment can still be read while remaining isolated to that company and user.

## Technical scope

- Update the assistant composer/transport handoff in `ChatWindow`.
- Update `/api/assistant` message persistence and spreadsheet parse reporting.
- Reuse the existing private `assistant-uploads` storage policies and `assistant_messages.attachments` column; no new table is required.