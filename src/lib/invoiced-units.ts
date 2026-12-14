import { useQuery } from "@tanstack/react-query";
import { pagedSelect, unwrap } from "@/services/database";

/**
 * Safety net for stock screens: a vehicle unit that carries a live (non
 * cancelled) invoice has left stock, even if its unit status was never
 * updated. Stock views subtract this set from availability.
 */
export async function fetchInvoicedUnitIds(wsId: string): Promise<Set<string>> {
  const rows = unwrap(
    await pagedSelect<{ vehicle_unit_id: string | null; status: string | null }>({
      table: "sales_invoices",
      columns: "vehicle_unit_id, status",
      filters: [
        { op: "eq", column: "workspace_id", value: wsId },
        { op: "not", column: "vehicle_unit_id", notOp: "is", value: null },
      ],
      orderBy: { column: "id", ascending: true },
      label: "invoiced-unit-ids",
    }),
  );
  const set = new Set<string>();
  for (const r of rows) {
    const s = (r.status ?? "").toLowerCase();
    if (s === "cancelled" || s === "canceled") continue;
    if (r.vehicle_unit_id) set.add(r.vehicle_unit_id);
  }
  return set;
}

export function useInvoicedUnitIds(wsId: string | undefined) {
  const q = useQuery({
    queryKey: ["invoiced-unit-ids", wsId],
    enabled: !!wsId,
    queryFn: () => fetchInvoicedUnitIds(wsId!),
  });
  return q.data ?? EMPTY;
}

const EMPTY = new Set<string>();
