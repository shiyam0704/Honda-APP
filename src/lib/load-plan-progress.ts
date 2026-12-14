import { useQuery } from "@tanstack/react-query";
import {
  listArrivedLoadRefs,
  listRetainedLoadPlansWithItems,
  RETAINED_LOAD_PLAN_START,
  unwrap,
} from "@/services/database";
import { ymd } from "@/lib/dashboard";
import { normalizeVehicleCategory } from "@/lib/vehicle-category";

export interface PendingPlanLine {
  planId: string;
  loadRef: string;
  dealerId: string | null;
  dispatchDate: string | null;
  modelId: string | null;
  variantId: string | null;
  colourId: string | null;
  modelName: string | null;
  variantName: string | null;
  colourName: string | null;
  category: string;
  planned: number;
  dispatched: number;
  pending: number;
}

export function currentMonthStart(): string {
  return ymd(new Date()).slice(0, 8) + "01";
}

/** Keep load plans dispatched on or after 21 September 2026. Older plans are dropped. */
export const retainedLoadPlanStart = RETAINED_LOAD_PLAN_START;

/**
 * Returns retained load plan lines as future stock.
 * Planned units are taken as-is: dispatched/received units are NOT deducted.
 */
export async function fetchLoadPlanProgress(wsId: string): Promise<PendingPlanLine[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const all = unwrap(await listRetainedLoadPlansWithItems<any>(wsId));

  // A load drops out of future stock once any of its vehicles reach In Transit / stock.
  const refs = Array.from(new Set(all.map((p) => String(p.number ?? "").trim()).filter(Boolean)));
  const arrived = new Set<string>();
  if (refs.length) {
    const units = unwrap(await listArrivedLoadRefs(wsId, refs));
    for (const u of units) {
      if (u.hmsi_load_ref) arrived.add(u.hmsi_load_ref.trim().toUpperCase());
    }
  }
  const list = all.filter((p) => !arrived.has(String(p.number ?? "").trim().toUpperCase()));

  const out: PendingPlanLine[] = [];
  for (const p of list) {
    for (const it of p.load_plan_items ?? []) {
      const qty = it.quantity ?? 0;
      out.push({
        planId: p.id, loadRef: p.number, dealerId: p.dealer_id, dispatchDate: p.planned_date ? String(p.planned_date).slice(0, 10) : null,
        modelId: it.vehicle_model_id, variantId: it.vehicle_variant_id, colourId: it.colour_id,
        modelName: it.model_name, variantName: it.variant_name, colourName: it.colour_name,
        category: normalizeVehicleCategory(it.option_code),
        planned: qty, dispatched: 0, pending: qty,
      });
    }
  }
  return out;
}


export function useLoadPlanProgress(wsId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["load-plan-progress", wsId],
    enabled: !!wsId && enabled,
    queryFn: () => fetchLoadPlanProgress(wsId!),
  });
}
