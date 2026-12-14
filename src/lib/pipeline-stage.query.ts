import { useQuery } from "@tanstack/react-query";
import { pagedSelect, unwrap } from "@/services/database";
import { computePipelineStages, type PipelineStages } from "@/lib/pipeline-stage";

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

const EMPTY: PipelineStages = computePipelineStages({
  leads: [],
  bookings: [],
  allocations: [],
  invoices: [],
  insurances: [],
  registrations: [],
});

/** Shared "which record is the current step of its deal" map for the workspace. */
export function usePipelineStages(workspaceId?: string) {
  const q = useQuery({
    enabled: !!workspaceId,
    queryKey: ["pipeline-stages", workspaceId],
    staleTime: 30_000,
    queryFn: async () => {
      const ws = workspaceId!;
      const [leads, bookings, allocations, invoices, insurances, registrations] = await Promise.all([
        page("leads", "id, customer_id, contact, sales_cycle, stage", ws),
        page("sales_bookings", "id, lead_id, vehicle_unit_id, customer_id, customer_phone, status", ws),
        page("sales_allocations", "id, booking_id, vehicle_unit_id, customer_id, customer_phone, status", ws),
        page("sales_invoices", "id, booking_id, allocation_id, vehicle_unit_id, customer_id, customer_phone, status", ws),
        page("sales_insurances", "id, invoice_id, customer_id, status", ws),
        page("sales_registrations", "id, invoice_id, customer_id, status", ws),
      ]);
      return computePipelineStages({ leads, bookings, allocations, invoices, insurances, registrations });
    },
  });
  return q.data ?? EMPTY;
}
