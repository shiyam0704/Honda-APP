/**
 * Shared ordering rules for list views:
 *  - newest record first (by the document date, not the entry date)
 *  - cancelled / voided records always at the bottom
 *
 * Both helpers are stable: rows that compare equal keep their incoming order,
 * so they can be layered on top of the query order and of column sorting.
 */
import { isLiveRecord } from "@/lib/record-status";

/** Document-date fields, in priority order. Entry date (created_at) is the fallback. */
const DATE_FIELDS = [
  "invoice_date",
  "insurance_date",
  "registration_date",
  "booking_date",
  "allocation_date",
  "sold_date",
  "transfer_date",
  "date",
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRow = Record<string, any>;

function timeOf(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const t = new Date(String(value)).getTime();
  return isNaN(t) ? null : t;
}

function docTime(row: AnyRow): number | null {
  for (const f of DATE_FIELDS) {
    if (f in row) {
      const t = timeOf(row[f]);
      if (t !== null) return t;
    }
  }
  return timeOf(row["created_at"]);
}

/** Newest document date first; entry date breaks ties. Stable. */
export function newestFirst<T>(rows: T[], getTime?: (row: T) => number | null): T[] {
  const time = getTime ?? ((r: T) => docTime(r as unknown as AnyRow));
  return rows
    .map((row, i) => ({ row, i, t: time(row), c: timeOf((row as unknown as AnyRow)?.created_at) }))
    .sort((a, b) => {
      if (a.t !== b.t) {
        if (a.t === null) return 1;
        if (b.t === null) return -1;
        return b.t - a.t;
      }
      if (a.c !== b.c) {
        if (a.c === null) return 1;
        if (b.c === null) return -1;
        return b.c - a.c;
      }
      return a.i - b.i;
    })
    .map((x) => x.row);
}

/** Live rows first, cancelled / voided rows last. Stable within each group. */
export function cancelledLast<T>(rows: T[], getStatus?: (row: T) => string | null | undefined): T[] {
  const status = getStatus ?? ((r: T) => (r as unknown as AnyRow)?.status as string | null | undefined);
  return rows
    .map((row, i) => ({ row, i, g: isLiveRecord(status(row)) ? 0 : 1 }))
    .sort((a, b) => (a.g === b.g ? a.i - b.i : a.g - b.g))
    .map((x) => x.row);
}
