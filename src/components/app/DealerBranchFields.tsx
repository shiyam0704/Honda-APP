import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { listLocations, unwrap } from "@/services/database";
import { SelectField } from "@/components/app/FormFields";
import { useWorkspace } from "@/hooks/use-workspace";
import { effectiveScope } from "@/lib/scope";

export interface LocationRow {
  id: string;
  name: string;
  code?: string | null;
  kind: "dealer" | "branch";
  parent_id: string | null;
}

/** Code-only label; falls back to the full name when no code is stored. */
export function locationLabel(l: { name: string; code?: string | null }): string {
  return l.code ? l.code : l.name;
}

/**
 * Compact dashboard label: dealers show just their code (`BH`), branches show
 * `CODE (DEALERCODE)`. Falls back to the full name when no code is stored.
 */
export function shortLocationLabel(
  id: string | null | undefined,
  byId: Map<string, LocationRow>,
  fallback = "Unknown",
): string {
  if (!id) return fallback;
  const l = byId.get(id);
  if (!l) return fallback;
  if (!l.code) return l.name;
  if (l.kind === "dealer") return l.code;
  const parentCode = l.parent_id ? byId.get(l.parent_id)?.code : null;
  return parentCode ? `${l.code} (${parentCode})` : l.code;
}

/**
 * Company locations. Dealer/branch option lists are limited to the signed-in
 * employee's own dealership unless `unscoped` is set (company-wide surfaces
 * such as stock search and the locations master).
 */
export function useLocations(workspaceId: string | undefined, opts?: { unscoped?: boolean }) {
  const { scope } = useWorkspace();
  const s = effectiveScope(scope);
  const q = useQuery({
    queryKey: ["locations-hierarchy", workspaceId],
    enabled: !!workspaceId,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    queryFn: async () => {
      const res = await listLocations<LocationRow>(workspaceId!, {
        columns: "id, name, code, kind, parent_id",
      });
      return unwrap(res);
    },
  });
  const all = useMemo(() => q.data ?? [], [q.data]);
  const limited = !opts?.unscoped && s.level !== "all";

  const dealers = useMemo(
    () =>
      all.filter(
        (l) => l.kind === "dealer" && (!limited || !s.dealerId || l.id === s.dealerId),
      ),
    [all, limited, s.dealerId],
  );

  const branchesByDealer = useMemo(() => {
    const map = new Map<string, LocationRow[]>();
    all
      .filter((b) => b.kind === "branch" && b.parent_id)
      .filter((b) => {
        if (!limited) return true;
        if (s.level === "branch") return !s.branchId || b.id === s.branchId;
        return !s.dealerId || b.parent_id === s.dealerId;
      })
      .forEach((b) => {
        const arr = map.get(b.parent_id!) ?? [];
        arr.push(b);
        map.set(b.parent_id!, arr);
      });
    return map;
  }, [all, limited, s.level, s.branchId, s.dealerId]);

  const byId = useMemo(() => new Map(all.map((l) => [l.id, l])), [all]);
  return { all, dealers, branchesByDealer, byId, isLoading: q.isLoading, scope: s };
}

export function DealerBranchSelect({
  dealerId,
  branchId,
  onChange,
  workspaceId,
  required,
  unscoped,
  noEmpty,
}: {
  dealerId: string | null | undefined;
  branchId: string | null | undefined;
  onChange: (v: { dealer_id: string | null; location_id: string | null }) => void;
  workspaceId: string | undefined;
  required?: boolean;
  unscoped?: boolean;
  /** Hide the blank "—" option and auto-select the first available dealer / branch. */
  noEmpty?: boolean;
}) {
  const { dealers, branchesByDealer, scope } = useLocations(workspaceId, { unscoped });
  const dealerOptions = useMemo(
    () => dealers.map((d) => ({ value: d.id, label: locationLabel(d) })),
    [dealers],
  );
  const branchOptions = useMemo(() => {
    if (!dealerId) return [];
    return (branchesByDealer.get(dealerId) ?? []).map((b) => ({ value: b.id, label: locationLabel(b) }));
  }, [dealerId, branchesByDealer]);

  // Pre-fill and keep new records inside the user's own dealership.
  useEffect(() => {
    if (unscoped) return;
    if (scope.level === "all") return;
    const wantDealer = scope.dealerId ?? dealerId ?? null;
    const wantBranch = scope.level === "branch" ? scope.branchId ?? null : branchId ?? null;
    if ((wantDealer && wantDealer !== dealerId) || (scope.level === "branch" && wantBranch !== (branchId ?? null))) {
      onChange({ dealer_id: wantDealer, location_id: wantBranch });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unscoped, scope.level, scope.dealerId, scope.branchId, dealerId, branchId]);

  // Required mode: never sit on a blank value when an option is available.
  useEffect(() => {
    if (!noEmpty) return;
    if (!dealerId && dealerOptions.length > 0) {
      onChange({ dealer_id: dealerOptions[0].value, location_id: null });
      return;
    }
    if (dealerId && !branchId && branchOptions.length > 0) {
      onChange({ dealer_id: dealerId, location_id: branchOptions[0].value });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noEmpty, dealerId, branchId, dealerOptions, branchOptions]);

  return (
    <>
      <SelectField
        label={required || noEmpty ? "Dealer *" : "Dealer"}
        value={dealerId ?? ""}
        onChange={(v) => onChange({ dealer_id: v || null, location_id: null })}
        options={dealerOptions}
        allowEmpty={!noEmpty}
      />
      <SelectField
        label={noEmpty ? "Branch *" : "Branch"}
        value={branchId ?? ""}
        onChange={(v) => onChange({ dealer_id: dealerId ?? null, location_id: v || null })}
        options={branchOptions}
        allowEmpty={!noEmpty}
      />
    </>
  );
}



export function formatDealerBranch(
  dealerId: string | null | undefined,
  branchId: string | null | undefined,
  byId: Map<string, LocationRow>,
): string {
  const dRow = dealerId ? byId.get(dealerId) : null;
  const bRow = branchId ? byId.get(branchId) : null;
  const d = dRow ? locationLabel(dRow) : null;
  const b = bRow ? locationLabel(bRow) : null;
  if (d && b) return `${d} · ${b}`;
  if (d) return d;
  if (b) return b;
  return "—";
}
