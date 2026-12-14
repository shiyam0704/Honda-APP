# Revoke allocation and draft booking on two frames

Frames: `ME4JK420HTG065578` (PRAKASH) and `ME4JK420HTG065589` (AYY).

## Current state

- `ME4JK420HTG065578` — unit Available on the floor; has an **allocated** allocation linked to a **draft** booking (PRAKASH), and the booking still points at this unit.
- `ME4JK420HTG065589` — unit Available on the floor; its allocation is already **cancelled**, but the draft booking (AYY) is still open.

Both units currently sit at a branch as Available, not In Transit.

## Correction to apply (data only, no code changes)

1. Cancel the live allocation on `ME4JK420HTG065578` and clear the unit link on the PRAKASH booking.
2. Cancel both draft bookings (PRAKASH and AYY).
3. Clear any customer/executive stamp left on the two units and set them back to plain Available stock.
4. Move both frames back to **In Transit** (clear branch and received date) so they match the stock file, unless you want them left on the floor.

## Verification

Re-check both frames: no live allocation, no open booking, unit free in stock, and Balu stock counts still line up with the 03-09-2026 file.
