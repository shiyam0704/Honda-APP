# Make India time (Asia/Kolkata) the app-wide default

## Current state

- Every company record already stores a timezone and defaults to `Asia/Kolkata` (workspaces table default, new-company creation, platform admin form).
- That stored value is never used for anything. All date/time work — "Today"/"This Month" range presets, day bucketing for charts, `ymd()` day keys, `formatDate`/`formatTime` display, and today-defaults on forms — runs in whatever timezone the viewer's device is set to.

So today the app is "device time", not India time. If a user's laptop or phone is on a different zone (or set wrong), their dashboards, day boundaries and displayed timestamps shift.

## What changes

Make Asia/Kolkata the effective clock for the whole app, regardless of device settings:

1. **Day boundaries** — "Today", "Yesterday", "This week", "This month", "Last month" and custom ranges are computed against the India calendar day, so a sale at 11pm IST stays on that day for everyone.
2. **Chart/day grouping** — the day key used for trends and reconciliation uses the India date.
3. **Date/time display** — invoice dates, created timestamps, audit history times and every other rendered date/time are shown in India time.
4. **Form defaults** — "today" prefills (invoice date, insurance date, booking date, etc.) use the India date.
5. **Company setting** — the Timezone selector stays, still defaults to India, and now actually drives display when a company picks a different zone; India is used whenever nothing is set.

No schema changes and no data changes. Stored dates are untouched — only the interpretation of "which day is it" and how times are rendered.

## Technical notes

- Add `date-fns-tz` and a single `APP_TIMEZONE = "Asia/Kolkata"` constant with helpers in `src/lib/format.ts` (`nowInTz`, `zonedYmd`, tz-aware `formatDate`/`formatTime`).
- `src/lib/dashboard.ts`: `resolveRange`, `previousPeriod`, `bucketByDay` and `ymd()` compute against the zone instead of raw local time; range endpoints convert back to real UTC instants for timestamp columns.
- `formatDate`/`formatTime`/`useWorkspaceFormat` render through the zone, falling back to `Asia/Kolkata` when the workspace has no timezone set.
- Sweep `new Date()`-based "today" defaults in sales forms and conversion dialogs to the zone-aware helper.
- Existing `src/lib/format.test.ts` timezone tests stay green; add cases for a non-IST device producing IST day keys.

## Verification

- With the browser forced to a non-India timezone, "Today" on the dashboards still matches the India date and totals are unchanged.
- A late-evening IST invoice stays in the same day/month bucket.
- Audit history timestamps read as IST.
