# Fix: allocation actions visible to executives who don't have the permission

## What's happening

RAGUNATH R signs in as an **Executive** in Balu. For that role "Manage allocations"
is switched off in Roles & Permissions (checked in the database: executive →
manage allocations = not allowed), and the Allocation page correctly hides the
buttons for him.

The stock **unit detail page** (opened from Stock Search / Current Stock by
clicking a frame) is the gap: its action buttons are shown to everyone with
access to the page, without checking permissions. So an executive still sees
"Allocate", "Allocate to booking", booking "Update" and "Transfer" there.

## The fix

On the unit page, show each action only when the person's role allows it:

| Button | Needs |
| --- | --- |
| Allocate / Allocate to booking / change allocated unit | Manage allocations |
| Add booking, booking Update, Transfer to another booking | Manage bookings |
| Registration Update | Manage registrations |
| Add fitting, Log service | Manage stock units |

When a person lacks the permission the button simply isn't rendered; the record
lists stay visible so they can still read the history.

## Technical notes

- `src/routes/c.$slug/stocks.units.$unitId.tsx`: pull `hasPermission` from
  `useWorkspace()` and gate the action buttons at lines ~628 (Allocate),
  ~631 (booking Update), ~634 (Transfer), ~650 (Allocate to booking), the
  registration Update button, and the fitting/service section actions with
  `sales.allocations.manage`, `sales.bookings.manage`,
  `sales.registrations.manage`, `stocks.units.manage` respectively.
- No change to roles, permissions data, or the allocation logic itself.

## Verification

Sign in as RAGUNATH R, open any unit from Stock Search: no Allocate or booking
edit buttons; the Allocation page behaves as it already does.
