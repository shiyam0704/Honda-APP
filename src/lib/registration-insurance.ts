import { selectByIds, unwrap, type DbClient } from "@/services/database";
import { normalizeRegistrationStatus } from "@/lib/registration-status";

export const INSURANCE_PENDING_MESSAGE =
  "Insurance data pending for this vehicle. Registration can be applied, but it cannot be completed until insurance is entered.";

/** Without insurance a registration may only be "applied" (or cancelled) — never completed. */
export function capRegistrationStatus(status: string | null | undefined, insured: boolean): string {
  const s = normalizeRegistrationStatus(status);
  if (insured || s === "cancelled") return s;
  return "applied";
}

const NOT_LIVE = "(cancelled,canceled,void,voided,draft)";

/** Returns the set of invoice ids that have a live insurance policy (by invoice, unit or frame). */
export async function insuredInvoiceIds(
  client: DbClient | undefined,
  workspaceId: string,
  invoices: Array<{ id: string; vehicle_unit_id?: string | null; frame?: string | null }>,
): Promise<Set<string>> {
  const out = new Set<string>();
  if (!invoices.length) return out;
  const ids = invoices.map((i) => i.id);
  const units = invoices.map((i) => i.vehicle_unit_id).filter(Boolean) as string[];
  const frames = invoices.map((i) => (i.frame ?? "").trim().toUpperCase()).filter(Boolean);
  const rows: Array<{ invoice_id: string | null; vehicle_unit_id: string | null; chassis_no: string | null }> = [];

  for (const [col, vals] of [
    ["invoice_id", ids],
    ["vehicle_unit_id", units],
    ["chassis_no", frames],
  ] as const) {
    if (!vals.length) continue;
    const partRows = unwrap(
      await selectByIds<{ invoice_id: string | null; vehicle_unit_id: string | null; chassis_no: string | null }>({
        table: "sales_insurances",
        columns: "invoice_id, vehicle_unit_id, chassis_no",
        column: col,
        ids: vals,
        filters: [
          { op: "eq", column: "workspace_id", value: workspaceId },
          { op: "not", column: "status", notOp: "in", value: NOT_LIVE },
        ],
        client,
      }),
    );
    rows.push(...partRows);
  }
  const byInv = new Set(rows.map((r) => r.invoice_id).filter(Boolean));
  const byUnit = new Set(rows.map((r) => r.vehicle_unit_id).filter(Boolean));
  const byFrame = new Set(rows.map((r) => (r.chassis_no ?? "").trim().toUpperCase()).filter(Boolean));
  for (const i of invoices) {
    const f = (i.frame ?? "").trim().toUpperCase();
    if (byInv.has(i.id) || (i.vehicle_unit_id && byUnit.has(i.vehicle_unit_id)) || (f && byFrame.has(f))) out.add(i.id);
  }
  return out;
}
