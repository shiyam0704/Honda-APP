import { selectOne, updateById, updateWhere, type DbClient } from "@/services/database";

/** Keep insurance, registration and the vehicle unit on the same executive /
 * dealer / branch as their invoice, so branch-wise pending reporting lines up. */
export async function propagateInvoiceOwnership(
  client: DbClient | undefined,
  opts: {
    invoiceId: string;
    employeeId: string | null;
    dealerId: string | null;
    branchId: string | null;
    unitId?: string | null;
  },
): Promise<void> {
  const patch: Record<string, unknown> = { booked_by_employee_id: opts.employeeId };
  if (opts.dealerId) patch.dealer_id = opts.dealerId;
  if (opts.branchId) patch.location_id = opts.branchId;

  await Promise.all([
    updateWhere({
      table: "sales_insurances",
      patch,
      filters: [{ op: "eq", column: "invoice_id", value: opts.invoiceId }],
      client,
    }),
    updateWhere({
      table: "sales_registrations",
      patch,
      filters: [{ op: "eq", column: "invoice_id", value: opts.invoiceId }],
      client,
    }),
  ]);

  if (opts.unitId) {
    let name: string | null = null;
    if (opts.employeeId) {
      const { data } = await selectOne<{ name: string | null }>({
        table: "employees",
        columns: "name",
        filters: [{ op: "eq", column: "id", value: opts.employeeId }],
        client,
      });
      name = data?.name ?? null;
    }
    const unitPatch: Record<string, unknown> = { exe_employee_id: opts.employeeId };
    if (name) unitPatch.exe_name = name;
    await updateById({
      table: "vehicle_units",
      id: opts.unitId,
      patch: unitPatch,
      client,
    });
  }
}
