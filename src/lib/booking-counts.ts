/**
 * ONE booking definition for the whole app: PENDING bookings.
 *
 * Bookings are DEMAND, like leads: they are taken on model / variant / colour
 * and never hold a vehicle. A real unit is attached at allocation.
 *
 * A booking counts only while it is still the current step of its deal:
 * not cancelled, and no live allocation / invoice / insurance / registration
 * behind it. Once it moves on, it is no longer a booking figure anywhere.
 *
 * No booking figure ever changes physical stock counts.
 */
import { pagedSelect, unwrap, type QueryFilter } from "@/services/database";
import { isCancelledStatus } from "./record-status";
import { computePipelineStages } from "./pipeline-stage";

export interface BookingLike {
  id: string;
  status?: string | null;
  booking_date?: string | null;
  dealer_id?: string | null;
  location_id?: string | null;
  lead_id?: string | null;
  customer_id?: string | null;
  customer_phone?: string | null;
}

/** Cancelled bookings never count anywhere. */
export function isLiveBooking(b: BookingLike): boolean {
  return !isCancelledStatus(b.status);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function page(table: string, cols: string, wsId: string): Promise<any[]> {
  return unwrap(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await pagedSelect<any>({
      table,
      columns: cols,
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: table,
    }),
  );
}

/** Reads every booking of the workspace (paged — a single response caps at 1000 rows). */
export async function fetchBookings(
  wsId: string,
  opts?: { dealerId?: string | null; branchId?: string | null },
): Promise<BookingLike[]> {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: wsId }];
  if (opts?.dealerId) filters.push({ op: "eq", column: "dealer_id", value: opts.dealerId });
  if (opts?.branchId) filters.push({ op: "eq", column: "location_id", value: opts.branchId });
  return unwrap(
    await pagedSelect<BookingLike>({
      table: "sales_bookings",
      columns: "id, status, booking_date, dealer_id, location_id, lead_id, customer_id, customer_phone",
      filters,
      orderBy: { column: "id", ascending: true },
      label: "bookings",
    }),
  );
}

/**
 * Bookings still sitting at the booking step — the single figure shown on every
 * screen. Deals matched exactly as the Bookings list does (pipeline links plus
 * customer / mobile fallback), so the menu chip and the dashboards agree.
 */
export async function fetchPendingBookings(
  wsId: string,
  opts?: { dealerId?: string | null; branchId?: string | null },
): Promise<BookingLike[]> {
  const [bookings, allocations, invoices, insurances, registrations] = await Promise.all([
    fetchBookings(wsId),
    page("sales_allocations", "id, booking_id, vehicle_unit_id, customer_id, customer_phone, status", wsId),
    page("sales_invoices", "id, booking_id, allocation_id, vehicle_unit_id, customer_id, customer_phone, status", wsId),
    page("sales_insurances", "id, invoice_id, customer_id, status", wsId),
    page("sales_registrations", "id, invoice_id, customer_id, status", wsId),
  ]);

  const pipeline = computePipelineStages({
    leads: [],
    bookings: bookings.map((b) => ({
      id: b.id,
      lead_id: b.lead_id ?? null,
      customer_id: b.customer_id ?? null,
      customer_phone: b.customer_phone ?? null,
      status: b.status ?? null,
    })),
    allocations,
    invoices,
    insurances,
    registrations,
  });

  return bookings.filter((b) => {
    if (!isLiveBooking(b)) return false;
    if (!pipeline.isCurrent(b.id)) return false;
    if (opts?.dealerId && b.dealer_id !== opts.dealerId) return false;
    if (opts?.branchId && b.location_id !== opts.branchId) return false;
    return true;
  });
}

/** Count of bookings still at the booking step. */
export function pendingBookingCount(bookings: BookingLike[]): number {
  return bookings.length;
}

/** Ids of the bookings still at the booking step — for views that read their own booking rows. */
export async function fetchPendingBookingIds(wsId: string): Promise<Set<string>> {
  const rows = await fetchPendingBookings(wsId);
  return new Set(rows.map((r) => r.id));
}
