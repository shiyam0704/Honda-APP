# Remove allocation and booking on frame ME4JK364HTG082368

## What I found

- Unit ME4JK364HTG082368 (Honda workspace) is currently marked **Available**, with no booking status set on the unit itself.
- Allocation `0bd046ef…` — customer "vv", status **invoiced**, linked to booking `2c412661…` and to this unit.
- Booking `2c412661…` — customer "vv", status **converted**, linked to this unit and to lead "vv" (mobile 9876543210, stage "qualified").
- No invoice, insurance or registration references this allocation, booking or unit, so nothing downstream breaks.

## What I'll do

1. Delete allocation `0bd046ef-428c-4672-ad38-4c4f9b4ecd7d`.
2. Delete booking `2c412661-16ce-4b94-bf33-e994ca8b1f6d`.
3. Leave the unit as **Available** (no change needed) and clear any stale booking fields on it if present.
4. Leave the lead "vv" in place. With the booking gone it will reappear as an open lead in the Leads list. Tell me if you want the lead removed too.

## Technical notes

Both rows are removed with a data migration scoped to those two IDs (delete the allocation first, then the booking, to respect the foreign key). No schema or app-code changes.
