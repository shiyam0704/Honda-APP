import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedEmployeeId } from "@/lib/scope";
import { listDepartments, listEmployees, unwrap } from "@/services/database";
import { SelectField } from "@/components/app/FormFields";

export const PAYMENT_MODES = [
  { value: "cash", label: "Cash" },
  { value: "finance", label: "Finance" },
  { value: "others", label: "Others" },
];

export type SalesEmployee = {
  id: string;
  name: string;
  designation: string | null;
  dealer_id: string | null;
  location_id: string | null;
};

/**
 * Returns active employees who likely have Sales access.
 * Heuristic: employees in a department whose name contains "sales", or
 * whose designation mentions sales/executive/manager. Falls back to all
 * active employees when no matches are found so the field is never empty.
 */
export function useSalesEmployees(workspaceId: string | undefined) {
  return useQuery({
    queryKey: ["sales-employees", workspaceId],
    enabled: !!workspaceId,
    queryFn: async (): Promise<SalesEmployee[]> => {
      const [empRes, depRes] = await Promise.all([
        listEmployees<{
          id: string; name: string; designation: string | null; department_id: string | null;
          dealer_id: string | null; location_id: string | null;
        }>(workspaceId!, {
          activeOnly: true,
          columns: "id, name, designation, department_id, dealer_id, location_id, active",
        }),
        listDepartments<{ id: string; name: string }>(workspaceId!, "id, name"),
      ]);

      const emps = unwrap(empRes);
      const salesDeptIds = new Set(
        unwrap(depRes)
          .filter((d) => /sales/i.test(d.name))
          .map((d) => d.id),
      );

      const salesDesig = (d: string | null) =>
        !!d && /(sales|executive|consultant|advisor|dsa|dse|team\s*lead|manager)/i.test(d);

      const filtered = emps.filter(
        (e) => (e.department_id && salesDeptIds.has(e.department_id)) || salesDesig(e.designation),
      );

      const list = filtered.length > 0 ? filtered : emps;
      return list.map((e) => ({
        id: e.id,
        name: e.name,
        designation: e.designation,
        dealer_id: e.dealer_id ?? null,
        location_id: e.location_id ?? null,
      }));
    },
  });
}

/** Narrows a sales employee list to the selected dealer / branch (branch wins). */
export function filterSalesEmployees(
  list: SalesEmployee[],
  dealerId?: string | null,
  branchId?: string | null,
): SalesEmployee[] {
  if (branchId) return list.filter((e) => e.location_id === branchId);
  if (dealerId) return list.filter((e) => e.dealer_id === dealerId);
  return list;
}

export function SalesEmployeeSelect({
  workspaceId,
  value,
  onChange,
  label = "Executive",
  dealerId,
  branchId,
  required,
}: {
  workspaceId: string | undefined;
  value: string | null | undefined;
  onChange: (id: string) => void;
  label?: string;
  dealerId?: string | null;
  branchId?: string | null;
  /** Hide the blank option, mark the label required and auto-pick the only option. */
  required?: boolean;
}) {
  const { data = [] } = useSalesEmployees(workspaceId);
  const { scope } = useWorkspace();
  const ownEmployeeId = scopedEmployeeId(scope);
  const scoped = ownEmployeeId
    ? data.filter((e) => e.id === ownEmployeeId)
    : filterSalesEmployees(data, dealerId, branchId);

  // Executives can only file records under their own name.
  useEffect(() => {
    if (ownEmployeeId && value !== ownEmployeeId) onChange(ownEmployeeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownEmployeeId]);

  // Required mode: never sit on a blank value when an option is available.
  useEffect(() => {
    if (!required || value || scoped.length === 0) return;
    onChange(scoped[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [required, value, scoped.length, dealerId, branchId]);

  const options = scoped.map((e) => ({
    value: e.id,
    label: e.designation ? `${e.name} — ${e.designation}` : e.name,
  }));
  return (
    <div className="space-y-1">
      <SelectField
        label={required ? `${label} *` : label}
        value={value ?? ""}
        onChange={onChange}
        options={options}
        allowEmpty={!required}
      />
      {options.length === 0 && (dealerId || branchId) ? (
        <p className="text-xs text-muted-foreground">No sales employees for the selected dealer / branch.</p>
      ) : null}
    </div>
  );
}
