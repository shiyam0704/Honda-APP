# Fix: Smart Assistant ignores uploaded CSV/Excel files

## What's wrong

Uploaded files are stored under a path that includes the user's ID (required by the storage access rules), but the assistant's server code still expects the old path format without it. Every attachment fails that check and is silently dropped, so the assistant never sees the file and answers as if nothing was attached.

## Changes

1. **Accept the current upload path.** Validate that the file path belongs to the current company and the current chat, allowing the user-ID segment in between. Reject anything else.
2. **Report failures instead of silence.** If a file is rejected or can't be downloaded/parsed, add a visible note to the message so the assistant tells the user what happened rather than ignoring the file.
3. **Read the whole CSV/Excel, not a 50-row preview.** Send all rows (up to a safe size cap) so the assistant can build a plan covering every row; if the file is too large, include an explicit note about how many rows were included.
4. **Better CSV handling.** Decode CSV as text before parsing so quoted fields, commas and non-English characters come through correctly.

## Technical notes

- File: `src/routes/api/assistant.ts`, attachment loop around lines 172-221.
- Current check: `f.path.startsWith(`${workspaceId}/${conversationId}/`)`; uploads are `${workspaceId}/${uid}/${conversationId}/...` (see `src/components/assistant/ChatWindow.tsx`).
- New check: path segments `[0] === workspaceId` and `[2] === conversationId`, with `[1]` a UUID.
- CSV branch: `await blob.text()` → `XLSX.read(text, { type: "string" })`; keep the existing array path for `.xlsx`/`.xls`.
- Raise the serialized attachment cap from 60k chars and include a truncation notice with row counts.
