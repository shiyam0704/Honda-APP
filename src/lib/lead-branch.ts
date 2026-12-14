/** The dealer / branch an imported enquiry is credited to.
 *
 * Same rule as retails (see `salesBranchOf` in `sales-branch.ts`): the sales
 * executive's own branch wins, because the lead app records the division the
 * enquiry was keyed under, not where the executive actually sits.
 *
 *   executive's branch -> branch stored on the row -> none
 */
import { useQuery } from "@tanstack/react-query";
import { listEmployees, unwrap } from "@/services/database";
import {
  buildEmployeeIndex,
  matchEmployee,
  type EmployeeIndex,
  type EmployeeLite,
  type EmployeeMatch,
} from "@/lib/employee-match";

export interface LeadBranchRow {
  dealer_id?: string | null;
  location_id?: string | null;
  dse_employee_id?: string | null;
  dse_name?: string | null;
}

export interface LeadEmployeeLookup {
  /** Normalised-name index, for rows that were never stamped with an id. */
  byName: EmployeeIndex;
  byId: Map<string, EmployeeMatch>;
}

export const EMPTY_LEAD_EMPLOYEES: LeadEmployeeLookup = { byName: new Map(), byId: new Map() };

/** Every employee in the workspace, indexed for lead attribution. */
export function useLeadEmployees(wsId: string | undefined) {
  return useQuery({
    queryKey: ["lead-employees", wsId],
    enabled: !!wsId,
    queryFn: async (): Promise<LeadEmployeeLookup> => {
      const rows = unwrap(
        await listEmployees<EmployeeLite>(wsId!, { columns: "id, name, dealer_id, location_id" }),
      );
      const byName = buildEmployeeIndex(rows);
      const byId = new Map(
        rows.map((e) => [
          e.id,
          {
            id: e.id,
            name: e.name ?? "",
            dealer_id: e.dealer_id ?? null,
            location_id: e.location_id ?? null,
          },
        ]),
      );
      return { byName, byId };
    },
  });
}

export function leadEmployeeOf(
  row: LeadBranchRow,
  emps: LeadEmployeeLookup,
): EmployeeMatch | null {
  if (row.dse_employee_id) {
    const hit = emps.byId.get(row.dse_employee_id);
    if (hit) return hit;
  }
  return matchEmployee(row.dse_name, emps.byName);
}

/** Resolved dealer / branch for one enquiry. */
export function leadDealerBranchOf(
  row: LeadBranchRow,
  emps: LeadEmployeeLookup,
): { dealerId: string | null; branchId: string | null } {
  const emp = leadEmployeeOf(row, emps);
  return {
    dealerId: emp?.dealer_id ?? row.dealer_id ?? null,
    branchId: emp?.location_id ?? row.location_id ?? null,
  };
}

/** Executive dropdown options, narrowed to the selected dealer / branch. */
export function execOptionsFor(
  rows: Array<{ dse_name?: string | null; dealerId?: string | null; branchId?: string | null }>,
  dealerId?: string,
  branchId?: string,
): { value: string; label: string }[] {
  const names = new Set<string>();
  for (const r of rows) {
    if (!r.dse_name) continue;
    if (dealerId && r.dealerId !== dealerId) continue;
    if (branchId && r.branchId !== branchId) continue;
    names.add(r.dse_name);
  }
  return [...names].sort().map((n) => ({ value: n, label: n }));
}
