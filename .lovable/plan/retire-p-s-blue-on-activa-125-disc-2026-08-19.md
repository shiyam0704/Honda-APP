# Retire "P S Blue" on Activa 125 Disc

## What the data shows (verified)

- Colour "P S BLUE" and "PEARL SIREN BLUE-A" both exist in Balu Honda.
- Product "ACTIVA 125 DISC -P S Blue" (SKU `ACTIVA125DISCPSBLUE`) exists, and "ACTIVA 125 DISC -Pearl Siren Blue-a" already exists as the replacement.
- Exactly **2 bookings** on Activa 125 Disc + P S Blue: Sivakumar (draft) and Gunasekaran.B (confirmed).
- 1 linked lead (Sivakumar, won) also carries the old colour; a second P S Blue lead belongs to SP125, not Activa 125 Disc — it will be left alone.
- **No retail/vehicle units, no stock rows, no purchase/transfer/ledger rows** reference the Activa 125 Disc + P S Blue combination, so nothing physical is affected.
- Other models (Activa Smart, Activa 125 Smart) still use P S Blue and still have units, so the colour itself stays.

## Changes

1. Re-point the 2 Activa 125 Disc bookings from P S Blue to PEARL SIREN BLUE-A (statuses stay as-is: draft / confirmed).
2. Re-point the matching Activa 125 Disc lead (Sivakumar) to PEARL SIREN BLUE-A so the lead and its booking agree.
3. Deactivate the product "ACTIVA 125 DISC -P S Blue" so it no longer appears in pickers, stock views or imports. It is deactivated rather than hard-deleted so any future historical reference stays intact; it has zero stock and zero units today.
4. Leave the P S BLUE colour itself untouched (still used by other models with live units).

## Technical notes

- Data-only change through the insert/update tool: `UPDATE sales_bookings ... SET colour_id = <PEARL SIREN BLUE-A>` for the two IDs, the same for the one `leads` row, and `UPDATE products SET active = false` for `ACTIVA125DISCPSBLUE`.
- No schema change and no app code change required.
