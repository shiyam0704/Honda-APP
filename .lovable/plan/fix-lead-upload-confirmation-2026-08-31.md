# Fix lead upload confirmation

## Confirmed current state

- `AJMAL IMRAN`, `ARUNKUMAR C`, and `ARUNKUMAR N K` are active Balu Honda employees with dealer and branch assignments.
- Existing enquiries are already linked to each of those employee records.
- The signed-in Balu Honda account is an Admin and has `leads.import` permission.
- The lead tables allow authenticated workspace members to insert and update records.
- The preview currently builds employee matches twice: once for the actual import payload and again for the warning banner. Those two indexes can become inconsistent in a live session, which explains why valid employees can still appear in the warning.
- The actual import currently performs each changed enquiry as a separate browser request and only records import history after every request succeeds. The exact request failing during the current confirmation still needs to be captured.

## Plan

1. **Use one authoritative employee match result**
   - Derive the matched/unmatched summary from the same employee index and payload used by Confirm Import.
   - Keep initial-qualified matching deterministic for `ARUNKUMAR C` versus `ARUNKUMAR N K`.
   - Remove the false “No staff record” warning for employees already present in the directory.

2. **Diagnose and harden Confirm Import**
   - Reproduce the confirmation against the current Balu Honda file and capture the first database error, including the affected enquiry number.
   - Replace the fragile per-row request loop with bounded batch writes while preserving sparse field updates, tenant isolation, and duplicate prevention.
   - Do not clear the preview unless all intended writes and the import-history record succeed.

3. **Show actionable results**
   - Report successful, unchanged, and failed row counts.
   - If any row fails, retain the preview and show its enquiry number plus a readable reason so it can be retried safely.
   - Refresh lead data and recent import history after a successful confirmation.

4. **Verification**
   - Re-upload the same enquiry file and confirm all three executives match their existing staff records and branches.
   - Confirm the 68 pending updates complete and a new import-history row is created.
   - Re-upload once more and verify it becomes a no-change import without duplicates.
   - Verify the upload route no longer triggers the current React update-depth runtime error.

## Technical notes

- No employee records or role grants will be added because the required records and permission already exist.
- All writes remain scoped to the active workspace and authenticated member.
