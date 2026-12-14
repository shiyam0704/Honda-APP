/**
 * ONE allocation definition for the whole app: PENDING allocations.
 *
 * An allocation counts only while it is still the current step of its deal:
 * not cancelled, and no live invoice / insurance / registration behind it.
 * Same rule as pending bookings (see booking-counts.ts), so the Allocations
 * page, the stock screens and the dashboards all show one number.
 */
import { pagedSelect, unwrap } from "@/services/database";
import { isCancelledStatus } from "./record-status";
import { computePipelineStages } from "./pipeline-stage";

export interface AllocationLike {
  id: string;
  status?: string | null;
  allocation_date?: string | null;
  dealer_id?: string | null;
  location_id?: string | null;
  booking_id?: string | null;
  vehicle_unit_id?: string | null;
  vehicle_model_id?: string | null;
  vehicle_variant_id?: string | null;
  colour_id?: string | null;
  customer_id?: string | null;
  customer_phone?: string | null;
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

const ALLOC_COLS =
  "id, status, allocation_date, dealer_id, location_id, booking_id, vehicle_unit_id, vehicle_model_id, vehicle_variant_id, colour_id, customer_id, customer_phone";

/** Reads every allocation of the workspace (paged). */
export async function fetchAllocations(wsId: string): Promise<AllocationLike[]> {
  return page("sales_allocations", ALLOC_COLS, wsId) as Promise<AllocationLike[]>;
}

/** Allocations still sitting at the allocation step — the single figure shown everywhere. */
export async function fetchPendingAllocations(
  wsId: string,
  opts?: { dealerId?: string | null; branchId?: string | null },
): Promise<AllocationLike[]> {
  const [allocations, bookings, invoices, insurances, registrations] = await Promise.all([
    fetchAllocations(wsId),
    page("sales_bookings", "id, lead_id, customer_id, customer_phone, status", wsId),
    page("sales_invoices", "id, booking_id, allocation_id, vehicle_unit_id, customer_id, customer_phone, status", wsId),
    page("sales_insurances", "id, invoice_id, customer_id, status", wsId),
    page("sales_registrations", "id, invoice_id, customer_id, status", wsId),
  ]);

  const pipeline = computePipelineStages({
    leads: [],
    bookings,
    allocations,
    invoices,
    insurances,
    registrations,
  });

  return allocations.filter((a) => {
    if (isCancelledStatus(a.status)) return false;
    if (!pipeline.isCurrent(a.id)) return false;
    if (opts?.dealerId && a.dealer_id !== opts.dealerId) return false;
    if (opts?.branchId && a.location_id !== opts.branchId) return false;
    return true;
  });
}

/** Count of allocations still at the allocation step. */
export function pendingAllocationCount(rows: AllocationLike[]): number {
  return rows.length;
}

/** Ids of the allocations still at the allocation step. */
export async function fetchPendingAllocationIds(wsId: string): Promise<Set<string>> {
  const rows = await fetchPendingAllocations(wsId);
  return new Set(rows.map((r) => r.id));
}
