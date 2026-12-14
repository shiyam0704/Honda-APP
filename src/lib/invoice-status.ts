import { selectMany, unwrap, updateById, updateWhere, type DbClient } from "@/services/database";
import { ymd } from "./dashboard";

/**
 * Invoice lifecycle: Draft (internal only) → Invoiced (done) → Cancelled.
 * Cancelling an invoice releases the vehicle unit back into stock so it can be
 * allocated again.
 */
export const INVOICE_STATUS_OPTIONS = [
  { value: "draft", label: "Draft" },
  { value: "invoiced", label: "Invoiced" },
  { value: "cancelled", label: "Cancelled" },
];

export const DEFAULT_INVOICE_STATUS = "invoiced";

/** Legacy statuses map onto the three current ones. */
export function normalizeInvoiceStatus(status: string | null | undefined): string {
  const s = (status ?? "").trim().toLowerCase();
  if (s === "draft") return "draft";
  if (s === "cancelled" || s === "canceled") return "cancelled";
  return "invoiced";
}

/** Only a live (non-draft, non-cancelled) invoice can move on to insurance. */
export function isInvoiceDone(status: string | null | undefined): boolean {
  return normalizeInvoiceStatus(status) === "invoiced";
}

/**
 * Is the unit still committed to a live booking, allocation or invoice?
 * Used before wiping the sale stamp so a unit that still has another live
 * record keeps that record's executive/customer details.
 */
export async function unitHasLiveCommitment(
  client: DbClient | undefined,
  unitId: string,
  ignore: { invoiceId?: string | null; allocationId?: string | null; bookingId?: string | null } = {},
): Promise<boolean> {
  const dead = ["cancelled", "canceled", "void", "voided"];
  const check = async (table: string, ignoreId: string | null | undefined, extraDead: string[] = []) => {
    const rows = unwrap(
      await selectMany<{ id: string; status: string | null }>({
        table,
        columns: "id, status",
        filters: [{ op: "eq", column: "vehicle_unit_id", value: unitId }],
        limit: 50,
        client,
      }),
    );
    return rows.some(
      (r) =>
        r.id !== ignoreId &&
        ![...dead, ...extraDead].includes((r.status ?? "").trim().toLowerCase()),
    );
  };
  if (await check("sales_invoices", ignore.invoiceId, ["draft"])) return true;
  if (await check("sales_allocations", ignore.allocationId)) return true;
  if (await check("sales_bookings", ignore.bookingId, ["converted"])) return true;
  return false;
}

/**
 * Wipe the sale details stamped on a vehicle unit (executive, customer,
 * booking and sold fields) once nothing live holds the unit any more.
 */
export async function clearUnitSaleStamp(
  client: DbClient | undefined,
  unitId: string | null | undefined,
  ignore: { invoiceId?: string | null; allocationId?: string | null; bookingId?: string | null } = {},
): Promise<void> {
  if (!unitId) return;
  if (await unitHasLiveCommitment(client, unitId, ignore)) return;
  unwrap(
    await updateById({
      table: "vehicle_units",
      id: unitId,
      patch: {
        exe_employee_id: null,
        exe_name: null,
        customer_name: null,
        booking_status: null,
        booking_date: null,
        sold_date: null,
        sold_location_id: null,
      },
      client,
    }),
  );
}

/**
 * Cancelling an invoice frees the vehicle completely: it returns to free stock
 * with no executive, no customer and no booking marker left on it. The linked
 * allocation and booking are cancelled by the cancel flow, so the unit must not
 * be parked back in "allocated".
 */
export async function releaseInvoiceUnit(
  client: DbClient | undefined,
  invoice: { id: string; vehicle_unit_id?: string | null; allocation_id?: string | null },
): Promise<void> {
  if (invoice.vehicle_unit_id) {
    if (
      await unitHasLiveCommitment(client, invoice.vehicle_unit_id, {
        invoiceId: invoice.id,
        allocationId: invoice.allocation_id ?? null,
      })
    ) {
      return;
    }
    unwrap(
      await updateById({
        table: "vehicle_units",
        id: invoice.vehicle_unit_id,
        patch: {
          vehicle_status: "available",
          physical_status: "Available",
          sub_status: null,
          sold_date: null,
          sold_location_id: null,
          exe_employee_id: null,
          exe_name: null,
          customer_name: null,
          booking_status: null,
          booking_date: null,
        },
        client,
      }),
    );
  }
}

/**
 * An invoice can be raised from several places (allocation dialog, booking
 * dialog, the Invoices page). Whichever path is used, the upstream steps for
 * the same vehicle unit must close, otherwise they stay in the pending lists:
 * allocation -> invoiced, booking -> converted, lead -> invoiced.
 */
export async function closeUpstreamForInvoice(
  client: DbClient | undefined,
  {
    workspaceId,
    unitId,
    invoiceId,
    bookingId,
    invoiceDate,
  }: {
    workspaceId: string;
    unitId?: string | null;
    invoiceId?: string | null;
    bookingId?: string | null;
    invoiceDate?: string | null;
  },
): Promise<void> {
  const closed = ["cancelled", "canceled", "invoiced", "converted"];
  const bookingIds = new Set<string>();
  if (bookingId) bookingIds.add(bookingId);

  if (unitId) {
    // The unit has left stock the moment it is invoiced.
    await updateById({
      table: "vehicle_units",
      id: unitId,
      patch: {
        vehicle_status: "Sold",
        physical_status: "Sold",
        sold_date: invoiceDate ?? ymd(new Date()),
      },
      client,
    });

    const rows = unwrap(
      await selectMany<{ id: string; status: string | null; booking_id: string | null }>({
        table: "sales_allocations",
        columns: "id, status, booking_id",
        filters: [
          { op: "eq", column: "workspace_id", value: workspaceId },
          { op: "eq", column: "vehicle_unit_id", value: unitId },
        ],
        limit: 20,
        client,
      }),
    );
    for (const a of rows) if (a.booking_id) bookingIds.add(a.booking_id);
    const open = rows.filter((a) => !closed.includes((a.status ?? "").toLowerCase()));
    if (open.length) {
      await updateWhere({
        table: "sales_allocations",
        patch: { status: "invoiced" },
        filters: [{ op: "in", column: "id", value: open.map((a) => a.id) }],
        client,
      });
      if (invoiceId) {
        await updateById({
          table: "sales_invoices",
          id: invoiceId,
          patch: { allocation_id: open[0].id },
          client,
        });
      }
    }

    const bookings = unwrap(
      await selectMany<{ id: string; status: string | null }>({
        table: "sales_bookings",
        columns: "id, status",
        filters: [
          { op: "eq", column: "workspace_id", value: workspaceId },
          { op: "eq", column: "vehicle_unit_id", value: unitId },
        ],
        limit: 20,
        client,
      }),
    );
    for (const b of bookings) bookingIds.add(b.id);
  }

  if (!bookingIds.size) return;
  const ids = [...bookingIds];
  await updateWhere({
    table: "sales_bookings",
    patch: { status: "converted" },
    filters: [
      { op: "in", column: "id", value: ids },
      { op: "not", column: "status", notOp: "in", value: "(cancelled,canceled,converted)" },
    ],
    client,
  });

  const linked = unwrap(
    await selectMany<{ lead_id: string | null }>({
      table: "sales_bookings",
      columns: "lead_id",
      filters: [{ op: "in", column: "id", value: ids }],
      client,
    }),
  );
  const leadIds = [...new Set(linked.map((b) => b.lead_id).filter(Boolean))] as string[];
  if (!leadIds.length) return;
  await updateWhere({
    table: "leads",
    patch: { sales_cycle: "invoiced", stage: "won" },
    filters: [
      { op: "in", column: "id", value: leadIds },
      { op: "neq", column: "sales_cycle", value: "lost" },
    ],
    client,
  });

  // Only stamp the invoiced date when it has never been set — editing an
  // invoice must never overwrite the real historical sale date.
  await updateWhere({
    table: "leads",
    patch: { invoiced_date: invoiceDate ?? ymd(new Date()) },
    filters: [
      { op: "in", column: "id", value: leadIds },
      { op: "neq", column: "sales_cycle", value: "lost" },
      { op: "is", column: "invoiced_date", value: null },
    ],
    client,
  });
}
