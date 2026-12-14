import { useQuery } from "@tanstack/react-query";
import { listOperationalLocations, unwrap } from "@/services/database";

export interface OperationalLocationRow {
  id: string;
  workspace_id: string;
  name: string;
  sort_order: number;
  active: boolean;
}

export const STANDARD_OPERATIONAL_LOCATIONS = [
  "Showroom Display",
  "Showroom Outside",
  "Showroom Test Drive",
  "PDI Damage",
  "Bigwing",
  "Demo Van",
] as const;

const spotKey = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

/** Returns the approved spelling for known spots; blank, default, branch names and legacy text become null. */
export function normalizeOperationalLocation(value: string | null | undefined): string | null {
  const key = spotKey(value ?? "");
  if (!key || key === "default" || key.startsWith("defaultlocation")) return null;
  if (key === "showroomdisplay") return "Showroom Display";
  if (key === "showroomoutside") return "Showroom Outside";
  if (key === "showroomtestdrive" || key === "testdrive") return "Showroom Test Drive";
  if (key === "pdidamage" || key === "damage") return "PDI Damage";
  if (key === "bigwing") return "Bigwing";
  if (key === "demovan") return "Demo Van";
  return null;
}

/** Company-defined spots a unit can sit at (Showroom Display, Demo Van, …). */
export function useOperationalLocations(workspaceId: string | undefined) {
  return useQuery({
    queryKey: ["operational-locations", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      return unwrap(
        await listOperationalLocations<OperationalLocationRow>(workspaceId!, {
          columns: "id, workspace_id, name, sort_order, active",
        }),
      );
    },
  });
}

/**
 * Dropdown options: blank = Default (same location). Any legacy value still
 * stored on the unit is kept selectable so nothing is lost silently.
 */
export function operationalOptions(
  rows: OperationalLocationRow[] | undefined,
  current?: string | null,
): { value: string; label: string }[] {
  const list = (rows ?? []).filter((r) => r.active || r.name === current);
  const opts = list.map((r) => ({ value: r.name, label: r.name }));
  if (current && !opts.some((o) => o.value === current)) {
    opts.push({ value: current, label: `${current} (not in list)` });
  }
  return [{ value: "", label: "Default (same location)" }, ...opts];
}
