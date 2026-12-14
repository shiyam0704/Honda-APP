/**
 * Stage rollback: cancelling or deleting a record pushes the deal back to the
 * previous step of the pipeline (Lead -> Booking -> Allocation -> Invoice ->
 * Insurance -> Registration).
 *
 * Two rules:
 *  1. A step can only be removed when nothing later exists for the same deal.
 *  2. Removing it restores the state the previous step expects (unit status,
 *     booking link, invoice insurance fields).
 */
import {
  executeQuery,
  selectMany,
  selectOne,
  unwrap,
  updateById,
  updateVehicleUnit,
  updateWhere,
} from "@/services/database";
import { releaseInvoiceUnit, unitHasLiveCommitment } from "@/lib/invoice-status";
import { isCancelledStatus } from "@/lib/record-status";
import { releasedUnitFullPatch, shouldReleaseUnit, STOCK_QUERY_KEYS } from "@/lib/allocation-unit-status";

async function existsActive(table: string, column: string, value: string | null | undefined): Promise<boolean> {
  if (!value) return false;
  const rows = unwrap(
    await selectMany<{ id: string; status: string | null }>({
      table,
      columns: "id, status",
      filters: [{ op: "eq", column, value }],
      limit: 50,
    }),
  );
  return rows.some((r) => !isCancelledStatus(r.status));
}

async function guard(cond: Promise<boolean>, message: string) {
  if (await cond) throw new Error(message);
}

export interface RollbackRegistration { id: string; invoice_id?: string | null }
export interface RollbackInsurance { id: string; invoice_id?: string | null }
export interface RollbackInvoice {
  id: string;
  vehicle_unit_id?: string | null;
  allocation_id?: string | null;
  booking_id?: string | null;
  /** Status of the row before removal; omit when the caller knows it was live. */
  status?: string | null;
}
export interface RollbackAllocation {
  id: string;
  vehicle_unit_id?: string | null;
  booking_id?: string | null;
  status?: string | null;
}
export interface RollbackBooking { id: string; vehicle_unit_id?: string | null }

/** Registration is the last step — nothing downstream to guard. */
export async function guardRegistrationRemoval(): Promise<void> {
  /* no downstream stage */
}

export async function rollbackRegistration(_row: RollbackRegistration): Promise<void> {
  // Removing the registration is enough: the deal falls back to Insurance.
  void _row;
}

export async function guardInsuranceRemoval(row: RollbackInsurance): Promise<void> {
  await guard(
    existsActive("sales_registrations", "invoice_id", row.invoice_id),
    "This vehicle is already registered. Cancel or delete the registration first.",
  );
}

/** Clears the insurance details copied onto the invoice so it looks uninsured again. */
export async function rollbackInsurance(row: RollbackInsurance): Promise<void> {
  if (!row.invoice_id) return;
  unwrap(
    await updateById({
      table: "sales_invoices",
      id: row.invoice_id,
      patch: { insurance_name: null, insurance_start_date: null, insurance_end_date: null },
    }),
  );
}

export async function guardInvoiceRemoval(row: RollbackInvoice): Promise<void> {
  await guard(
    existsActive("sales_insurances", "invoice_id", row.id),
    "This invoice already has an insurance policy. Cancel or delete the insurance first.",
  );
  await guard(
    existsActive("sales_registrations", "invoice_id", row.id),
    "This invoice is already registered. Cancel or delete the registration first.",
  );
}

/** Unit goes back to its allocation (or to free stock when there is none). */
export async function rollbackInvoice(row: RollbackInvoice): Promise<void> {
  // An already-cancelled invoice no longer holds anything — removing it must
  // not touch the vehicle, allocation, booking or lead.
  if (!shouldReleaseUnit(row.status, false)) return;
  if (row.vehicle_unit_id) {
    const data = unwrap(
      await selectMany<{ id: string; status: string | null }>({
        table: "sales_invoices",
        columns: "id, status",
        filters: [
          { op: "eq", column: "vehicle_unit_id", value: row.vehicle_unit_id },
          { op: "neq", column: "id", value: row.id },
        ],
        limit: 50,
      }),
    );
    const otherLive = data.some(
      (r) => !["cancelled", "canceled", "void", "voided", "draft"].includes((r.status ?? "").trim().toLowerCase()),
    );
    // The vehicle was sold again on a newer invoice — leave that sale intact.
    if (otherLive) return;
  }
  unwrap(await executeQuery((db) => releaseInvoiceUnit(db, row)));
  // The allocation closed when the invoice was raised — reopen it.
  if (row.allocation_id) {
    unwrap(
      await updateWhere({
        table: "sales_allocations",
        patch: { status: "allocated" },
        filters: [
          { op: "eq", column: "id", value: row.allocation_id },
          { op: "eq", column: "status", value: "invoiced" },
        ],
      }),
    );
  } else if (row.vehicle_unit_id) {
    unwrap(
      await updateWhere({
        table: "sales_allocations",
        patch: { status: "allocated" },
        filters: [
          { op: "eq", column: "vehicle_unit_id", value: row.vehicle_unit_id },
          { op: "eq", column: "status", value: "invoiced" },
        ],
      }),
    );
  }
  // Reopen the booking and its lead so the deal falls back one step.
  const bookingIds = new Set<string>();
  if (row.booking_id) bookingIds.add(row.booking_id);
  if (row.vehicle_unit_id) {
    const data = unwrap(
      await selectMany<{ id: string }>({
        table: "sales_bookings",
        columns: "id",
        filters: [
          { op: "eq", column: "vehicle_unit_id", value: row.vehicle_unit_id },
          { op: "eq", column: "status", value: "converted" },
        ],
        limit: 20,
      }),
    );
    for (const b of data) bookingIds.add(b.id);
  }
  if (!bookingIds.size) return;
  const ids = [...bookingIds];
  await updateWhere({
    table: "sales_bookings",
    patch: { status: "confirmed" },
    filters: [
      { op: "in", column: "id", value: ids },
      { op: "eq", column: "status", value: "converted" },
    ],
  });
  const linked = unwrap(
    await selectMany<{ lead_id: string | null }>({
      table: "sales_bookings",
      columns: "lead_id",
      filters: [{ op: "in", column: "id", value: ids }],
    }),
  );
  const leadIds = [...new Set(linked.map((b) => b.lead_id).filter(Boolean))] as string[];
  if (!leadIds.length) return;
  await updateWhere({
    table: "leads",
    patch: { sales_cycle: "booking", stage: "won", invoiced_date: null },
    filters: [
      { op: "in", column: "id", value: leadIds },
      { op: "eq", column: "sales_cycle", value: "invoiced" },
    ],
  });
}

export async function guardAllocationRemoval(row: RollbackAllocation): Promise<void> {
  await guard(
    existsActive("sales_invoices", "allocation_id", row.id),
    "This allocation is already invoiced. Cancel or delete the invoice first.",
  );
}

/** Unit returns to free stock with no executive or booking marker left on it. */
export async function rollbackAllocation(row: RollbackAllocation): Promise<void> {
  const held = row.vehicle_unit_id
    ? unwrap(await executeQuery((db) => unitHasLiveCommitment(db, row.vehicle_unit_id!, { allocationId: row.id })))
    : false;
  if (row.vehicle_unit_id && shouldReleaseUnit(row.status, held)) {
    const unit = unwrap(
      await selectOne<{ location_id: string | null }>({
        table: "vehicle_units",
        columns: "location_id",
        filters: [{ op: "eq", column: "id", value: row.vehicle_unit_id }],
      }),
    );
    if (!unit) throw new Error("Allocated vehicle was not found");
    unwrap(await updateVehicleUnit(row.vehicle_unit_id, releasedUnitFullPatch(unit)));
  }
  if (row.booking_id) {
    unwrap(
      await updateById({
        table: "sales_bookings",
        id: row.booking_id,
        patch: { vehicle_unit_id: null },
      }),
    );
  }
}

export async function guardBookingRemoval(row: RollbackBooking): Promise<void> {
  await guard(
    existsActive("sales_allocations", "booking_id", row.id),
    "This booking already has an allocation. Cancel or delete the allocation first.",
  );
  await guard(
    existsActive("sales_invoices", "booking_id", row.id),
    "This booking is already invoiced. Cancel or delete the invoice first.",
  );
}

/**
 * A booking never holds physical stock, so removing it must not change the
 * vehicle status. It only clears the booking marker stamped on the unit so
 * booking counts stay accurate.
 */
export async function rollbackBooking(row: RollbackBooking): Promise<void> {
  if (!row.vehicle_unit_id) return;
  unwrap(await updateVehicleUnit(row.vehicle_unit_id, { booking_status: null, booking_date: null }));
}


/** Query keys refreshed after any rollback so the earlier list updates at once. */
export const PIPELINE_QUERY_KEYS: unknown[][] = [
  ["pipeline-stages"],
  ["leads"],
  ["sales_bookings"],
  ["sales_allocations"],
  ["allocations-active"],
  ["sales_invoices"],
  ["sales_insurances"],
  ["sales_registrations"],
  ["insurance-invoices"],
  ["vehicle_units"],
  // The allocate dialog keeps its own copies — refresh them too, or a freed
  // unit keeps looking taken until the page is reloaded.
  ["allocatable-units"],
  ["allocatable-bookings"],
  ["allocatable-locked-unit"],
  ["allocations-for-unit"],
  ["bookings-for-unit"],
  ["invoiced-unit-ids"],
  ["flow-dash"],
  ...STOCK_QUERY_KEYS,
];
