/**
 * Cancelling a stage record (Booking -> Allocation -> Invoice -> Insurance ->
 * Registration). Cancelling never deletes: the row stays with status
 * "cancelled" and the stage's rollback logic runs so stock and the upstream
 * steps return to the state they had before.
 *
 * Cancelling an invoice cascades: the registration and the insurance linked to
 * that invoice are cancelled first, then the invoice itself.
 */
import {
  selectMany,
  selectOne,
  unwrap,
  updateById,
  updateWhere,
} from "@/services/database";
import {
  guardAllocationRemoval,
  rollbackAllocation,
  rollbackBooking,
  rollbackInsurance,
  rollbackInvoice,
  rollbackRegistration,
} from "@/lib/stage-rollback";
import { isCancelledStatus as isCancelled } from "@/lib/record-status";

export type CancelStage = "booking" | "allocation" | "invoice" | "insurance" | "registration";

export interface CancellableRow {
  id: string;
  status?: string | null;
  vehicle_unit_id?: string | null;
  allocation_id?: string | null;
  booking_id?: string | null;
  invoice_id?: string | null;
}

/** True when the row can still be cancelled (i.e. it is not cancelled already). */
export function canCancelRow(row: { status?: string | null }): boolean {
  return !isCancelled(row.status);
}

async function setStatus(table: string, id: string, status = "cancelled") {
  unwrap(await updateById({ table, id, patch: { status } }));
}

/** Cancel every live registration + insurance attached to the invoice. */
async function cancelDownstreamOfInvoice(invoiceId: string): Promise<void> {
  const regs = unwrap(
    await selectMany<CancellableRow>({
      table: "sales_registrations",
      columns: "id, status, invoice_id",
      filters: [{ op: "eq", column: "invoice_id", value: invoiceId }],
      limit: 50,
    }),
  );
  for (const r of regs) {
    if (isCancelled(r.status)) continue;
    await setStatus("sales_registrations", r.id);
    await rollbackRegistration({ id: r.id, invoice_id: invoiceId });
  }

  const ins = unwrap(
    await selectMany<CancellableRow>({
      table: "sales_insurances",
      columns: "id, status, invoice_id",
      filters: [{ op: "eq", column: "invoice_id", value: invoiceId }],
      limit: 50,
    }),
  );
  for (const r of ins) {
    if (isCancelled(r.status)) continue;
    await setStatus("sales_insurances", r.id);
    await rollbackInsurance({ id: r.id, invoice_id: invoiceId });
  }
}

/** How many downstream records a given invoice would take with it. */
export async function invoiceCascadeCounts(invoiceId: string): Promise<{ insurance: number; registration: number }> {
  const count = async (table: string) => {
    const rows = unwrap(
      await selectMany<CancellableRow>({
        table,
        columns: "id, status",
        filters: [{ op: "eq", column: "invoice_id", value: invoiceId }],
        limit: 50,
      }),
    );
    return rows.filter((r) => !isCancelled(r.status)).length;
  };
  return { insurance: await count("sales_insurances"), registration: await count("sales_registrations") };
}

/** The live links of an allocation, read fresh so cancelling works from any list. */
async function allocationLinks(row: CancellableRow): Promise<CancellableRow> {
  const data = unwrap(
    await selectOne<CancellableRow>({
      table: "sales_allocations",
      columns: "id, vehicle_unit_id, booking_id",
      filters: [{ op: "eq", column: "id", value: row.id }],
    }),
  );
  return data ?? row;
}

/** Cancel the booking(s) behind an allocation or invoice. */
async function cancelBookingsFor({ bookingId, unitId }: { bookingId?: string | null; unitId?: string | null }): Promise<void> {
  const ids = new Set<string>();
  if (bookingId) ids.add(bookingId);
  if (unitId) {
    const data = unwrap(
      await selectMany<CancellableRow>({
        table: "sales_bookings",
        columns: "id, status",
        filters: [{ op: "eq", column: "vehicle_unit_id", value: unitId }],
        limit: 50,
      }),
    );
    for (const b of data) if (!isCancelled(b.status)) ids.add(b.id);
  }
  if (!ids.size) return;
  unwrap(
    await updateWhere({
      table: "sales_bookings",
      patch: { status: "cancelled" },
      filters: [{ op: "in", column: "id", value: [...ids] }],
    }),
  );
}

/**
 * Cancelling an allocation must NOT cancel the customer's booking. The booking
 * goes back to "confirmed" (waiting for a unit) so another bike can be given.
 */
async function reopenBookingFor(bookingId?: string | null): Promise<void> {
  if (!bookingId) return;
  const b = unwrap(
    await selectOne<CancellableRow>({
      table: "sales_bookings",
      columns: "id, status",
      filters: [{ op: "eq", column: "id", value: bookingId }],
    }),
  );
  if (!b || isCancelled(b.status)) return;
  unwrap(
    await updateById({
      table: "sales_bookings",
      id: bookingId,
      patch: { status: "confirmed", vehicle_unit_id: null },
    }),
  );
}

/** Cancelling an invoice also cancels the allocation and booking behind it. */
async function cancelUpstreamOfInvoice(inv: CancellableRow): Promise<void> {
  const allocIds = new Set<string>();
  if (inv.allocation_id) allocIds.add(inv.allocation_id);
  if (inv.vehicle_unit_id) {
    const data = unwrap(
      await selectMany<CancellableRow>({
        table: "sales_allocations",
        columns: "id, status",
        filters: [{ op: "eq", column: "vehicle_unit_id", value: inv.vehicle_unit_id }],
        limit: 50,
      }),
    );
    for (const a of data) if (!isCancelled(a.status)) allocIds.add(a.id);
  }
  if (allocIds.size) {
    unwrap(
      await updateWhere({
        table: "sales_allocations",
        patch: { status: "cancelled" },
        filters: [{ op: "in", column: "id", value: [...allocIds] }],
      }),
    );
  }
  await cancelBookingsFor({ bookingId: inv.booking_id, unitId: inv.vehicle_unit_id });
}

export async function cancelStageRecord(stage: CancelStage, row: CancellableRow): Promise<void> {
  if (isCancelled(row.status)) return;
  switch (stage) {
    case "registration": {
      await setStatus("sales_registrations", row.id);
      await rollbackRegistration({ id: row.id, invoice_id: row.invoice_id ?? null });
      return;
    }
    case "insurance": {
      await setStatus("sales_insurances", row.id);
      await rollbackInsurance({ id: row.id, invoice_id: row.invoice_id ?? null });
      return;
    }
    case "invoice": {
      // Fetch the live links so the rollback works from any list view.
      const data = unwrap(
        await selectOne<CancellableRow>({
          table: "sales_invoices",
          columns: "id, vehicle_unit_id, allocation_id, booking_id",
          filters: [{ op: "eq", column: "id", value: row.id }],
        }),
      );
      const inv = data ?? row;
      await cancelDownstreamOfInvoice(row.id);
      await setStatus("sales_invoices", row.id);
      // The whole deal is cancelled: insurance, registration, allocation and
      // booking all go, and the vehicle returns to free stock unstamped.
      await cancelUpstreamOfInvoice(inv);
      await rollbackInvoice({
        id: row.id,
        vehicle_unit_id: inv.vehicle_unit_id ?? null,
        allocation_id: inv.allocation_id ?? null,
        booking_id: inv.booking_id ?? null,
      });
      return;
    }
    case "allocation": {
      // A vehicle that is already invoiced must not be freed from here.
      await guardAllocationRemoval({ id: row.id });
      const alloc = await allocationLinks(row);
      await setStatus("sales_allocations", row.id);
      // The customer keeps their booking: it simply goes back to waiting for a
      // unit, so another bike can be allocated without re-creating it.
      await reopenBookingFor(alloc.booking_id);
      await rollbackAllocation({
        id: row.id,
        vehicle_unit_id: alloc.vehicle_unit_id ?? null,
        booking_id: alloc.booking_id ?? null,
      });
      return;
    }
    case "booking": {
      // A booking holds no stock, so cancelling it leaves the vehicle alone.
      await setStatus("sales_bookings", row.id);
      await rollbackBooking({ id: row.id, vehicle_unit_id: row.vehicle_unit_id ?? null });
      return;
    }
  }
}
