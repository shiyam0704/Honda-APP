import { selectOne, updateById, type DbClient } from "@/services/database";

/** Shared rule: the branch a retail is credited to.
 *
 * Invoices are often raised at the main branch while the sale actually happens
 * at a branch, so branch reporting follows the sales executive's branch:
 *   executive branch -> invoice branch -> unit branch
 */
export interface SalesBranchInvoice {
  location_id?: string | null;
  booked_by_employee_id?: string | null;
}

export function salesBranchOf(
  inv: SalesBranchInvoice | null | undefined,
  empBranchById: Map<string, string | null>,
  fallback?: string | null,
): string | null {
  if (!inv) return fallback ?? null;
  const exeBranch = inv.booked_by_employee_id ? empBranchById.get(inv.booked_by_employee_id) ?? null : null;
  return exeBranch ?? inv.location_id ?? fallback ?? null;
}

/** Stamp the sold dealer/branch on a vehicle unit at invoicing time.
 * The sold branch follows the sales executive's branch, falling back to the
 * invoice branch. Keeps unit-level reporting aligned with the dashboard. */
export async function stampUnitSaleBranch(
  client: DbClient | undefined,
  opts: {
    unitId: string | null | undefined;
    dealerId: string | null;
    invoiceBranchId: string | null;
    employeeId: string | null;
  },
): Promise<void> {
  if (!opts.unitId) return;
  let exeBranch: string | null = null;
  let exeName: string | null = null;
  if (opts.employeeId) {
    const { data } = await selectOne<{ location_id: string | null; name: string | null }>({
      table: "employees",
      columns: "location_id, name",
      filters: [{ op: "eq", column: "id", value: opts.employeeId }],
      client,
    });
    exeBranch = data?.location_id ?? null;
    exeName = data?.name ?? null;
  }
  const soldBranch = exeBranch ?? opts.invoiceBranchId ?? null;
  const patch: Record<string, unknown> = { sold_location_id: soldBranch };
  if (opts.dealerId) patch.dealer_id = opts.dealerId;
  if (opts.employeeId) {
    // Retail units show the same executive as the invoice.
    patch.exe_employee_id = opts.employeeId;
    if (exeName) patch.exe_name = exeName;
  }
  await updateById({
    table: "vehicle_units",
    id: opts.unitId,
    patch,
    client,
  });
}
