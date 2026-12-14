import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { pagedSelect, unwrap } from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter } from "@/lib/scope";
import { PageHeader } from "@/components/app/PageHeader";
import { DataTable } from "@/components/app/DataTable";
import { Button } from "@/components/ui/button";
import { formatDealerBranch, useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { useWorkspaceFormat } from "@/lib/format";
import { isInTransit, isSold, unitAge } from "@/lib/stock-fields";
import { useInvoicedUnitIds } from "@/lib/invoiced-units";
import { useTableSort } from "@/hooks/use-table-sort";
import { downloadAgedStockXlsx } from "@/lib/stock-xlsx";

export const Route = createFileRoute("/c/$slug/stocks/aged")({
  head: () => ({
    meta: [
      { title: "Aged Stock — Smart Work Plus" },
      { name: "description", content: "Ageing buckets for vehicle units and product stock across dealers and branches." },
    ],
  }),
  component: AgedStock,
});


interface UnitRow {
  id: string; frame_number: string; engine_number: string | null;
  model_name: string | null; model_variant: string | null; colour_name: string | null;
  vehicle_status: string | null; dealer_id: string | null; location_id: string | null;
  mrn_date: string | null; manufacturing_date: string | null; dispatch_date: string | null;
  created_at: string;
}

type AgeBasis = "mrn" | "manufacturing" | "dispatch";
const AGE_BASIS: { key: AgeBasis; label: string }[] = [
  { key: "manufacturing", label: "Manufacturing age" },
  { key: "dispatch", label: "Dispatch age" },
  { key: "mrn", label: "MRN age" },
];


const BUCKETS = [
  { key: "0-30", label: "0-30 days", test: (d: number) => d <= 30 },
  { key: "31-60", label: "31-60 days", test: (d: number) => d > 30 && d <= 60 },
  { key: "61-90", label: "61-90 days", test: (d: number) => d > 60 && d <= 90 },
  { key: "90+", label: "90+ days", test: (d: number) => d > 90 },
] as const;

function ageClass(days: number) {
  return days > 90
    ? "bg-destructive/10 text-destructive"
    : days > 60
      ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
      : days > 30
        ? "bg-sky-500/10 text-sky-600 dark:text-sky-400"
        : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";
}

function bucketOf(days: number) { return BUCKETS.find((b) => b.test(days))?.label ?? ""; }

function AgedStock() {
  const { currentWorkspace, loading: wsLoading, scope: userScope } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { byId, dealers, branchesByDealer } = useLocations(wsId);
  const invoicedUnitIds = useInvoicedUnitIds(wsId);
  const { formatDate } = useWorkspaceFormat();
  const [basis, setBasis] = useState<AgeBasis>("manufacturing");
  const [dealer, setDealer] = useState("");
  const [branch, setBranch] = useState("");
  const effScope = scopedFilter(userScope, dealer || undefined, branch || undefined);
  const effDealer = effScope.dealerId ?? "";
  const effBranch = effScope.branchId ?? "";
  const [bucket, setBucket] = useState<string>("");

  const units = useQuery({
    queryKey: ["aged-units", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<UnitRow>({
          table: "vehicle_units",
          columns:
            "id, frame_number, engine_number, model_name, model_variant, colour_name, vehicle_status, dealer_id, location_id, mrn_date, manufacturing_date, dispatch_date, created_at",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "aged-units",
        }),
      ),
  });

  const now = Date.now();
  const ageFrom = (d: string | null | undefined, fallback?: string) => {
    const src = d ?? fallback;
    if (!src) return null;
    const t = new Date(src).getTime();
    return isNaN(t) ? null : Math.max(0, Math.floor((now - t) / 86400000));
  };

  const unitRows = useMemo(() => (units.data ?? [])
    .filter((u) => !isSold(u.vehicle_status) && !invoicedUnitIds.has(u.id))
    .map((u) => {
      const mrnAge = ageFrom(u.mrn_date, u.created_at) ?? 0;
      const mfgAge = ageFrom(u.manufacturing_date);
      const dispAge = ageFrom(u.dispatch_date);
      const ageDays = unitAge(u, basis) ?? 0;
      return { ...u, mrnAge, mfgAge, dispAge, ageDays };
    }), [units.data, now, basis, invoicedUnitIds]);

  const scoped = useMemo(
    () => unitRows.filter((r) => (!effDealer || r.dealer_id === effDealer) && (!effBranch || r.location_id === effBranch)),
    [unitRows, dealer, branch, effDealer, effBranch],
  );

  const summary = useMemo(() => BUCKETS.map((b) => {
    const items = scoped.filter((r) => b.test(r.ageDays));
    return { ...b, count: items.length, qty: items.length };
  }), [scoped]);

  const vehicleList = useMemo(() => {
    let out = scoped;
    if (bucket) {
      const b = BUCKETS.find((x) => x.key === bucket);
      if (b) out = out.filter((r) => b.test(r.ageDays));
    }
    return out.slice().sort((a, b2) => b2.ageDays - a.ageDays);
  }, [scoped, bucket]);

  const sorter = useTableSort<(typeof vehicleList)[number]>({
    model: (u) => [u.model_name, u.model_variant].filter(Boolean).join(" — "),
    colour: (u) => u.colour_name,
    frame: (u) => u.frame_number,
    location: (u) => (!u.location_id && isInTransit(u.vehicle_status) ? "In Transit" : formatDealerBranch(u.dealer_id, u.location_id, byId)),
    status: (u) => u.vehicle_status,
    mrn: (u) => u.mrn_date,
    mfg: (u) => u.mfgAge,
    disp: (u) => u.dispAge,
    age: (u) => u.ageDays,
    bucket: (u) => u.ageDays,
  });
  const sortedVehicles = sorter.sortRows(vehicleList);

  const branchOptions = effDealer ? branchesByDealer.get(effDealer) ?? [] : [];
  const isLoading = wsLoading || units.isLoading;
  const error = units.error;

  return (
    <div>
      <PageHeader
        title="Aged Stock Analysis"
        subtitle={`Vehicle ageing = days since ${basis === "manufacturing" ? "manufacturing" : basis === "dispatch" ? "dispatch" : "MRN (goods received)"} date`}
        actions={
          <Button
            variant="outline"
            size="sm"
            disabled={vehicleList.length === 0}
            onClick={() =>
              downloadAgedStockXlsx(vehicleList.map((u) => ({
                "Model / Variant": [u.model_name, u.model_variant].filter(Boolean).join(" — ") || "—",
                Colour: u.colour_name ?? "",
                "Frame No": u.frame_number,
                "Dealer / Branch": !u.location_id && isInTransit(u.vehicle_status) ? "In Transit" : formatDealerBranch(u.dealer_id, u.location_id, byId),
                Status: u.vehicle_status ?? "",
                "MRN Date": u.mrn_date ? formatDate(u.mrn_date) : "",
                "Mfg Age (days)": u.mfgAge == null ? "" : u.mfgAge,
                "Dispatch Age (days)": u.dispAge == null ? "" : u.dispAge,
                "Age (days)": u.ageDays,
                Bucket: bucketOf(u.ageDays),
              })))
            }
          >
            <Download className="h-4 w-4" /> <span className="hidden sm:inline">Download</span>
          </Button>
        }
      />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-input p-1 bg-background/60">
            {AGE_BASIS.map((b) => (
              <button
                key={b.key}
                type="button"
                onClick={() => { setBasis(b.key); setBucket(""); }}
                className={`px-3 py-1.5 text-sm rounded-lg transition-colors ${basis === b.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {b.label}
              </button>
            ))}
          </div>
          <div className="text-xs text-muted-foreground">{unitRows.length} units</div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {summary.map((b) => (
            <button key={b.key} type="button" onClick={() => setBucket(bucket === b.key ? "" : b.key)}
              className={`glass rounded-2xl p-4 shadow-card text-left transition-shadow ${bucket === b.key ? "ring-2 ring-primary" : ""}`}>
              <div className="text-xs text-muted-foreground">{b.label}</div>
              <div className="mt-1 text-2xl font-display font-semibold">{b.qty}</div>
              <div className="text-xs text-muted-foreground">{b.count} unit{b.count === 1 ? "" : "s"}</div>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 items-center">
          <select className="h-9 rounded-md border border-input bg-background text-foreground px-3 text-sm" value={effDealer} onChange={(e) => { setDealer(e.target.value); setBranch(""); }}>
            <option value="">All dealers</option>
            {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
          </select>
          <select className="h-9 rounded-md border border-input bg-background text-foreground px-3 text-sm" value={effBranch} onChange={(e) => setBranch(e.target.value)} disabled={!effDealer}>
            <option value="">All branches</option>
            {branchOptions.map((b) => <option key={b.id} value={b.id}>{locationLabel(b)}</option>)}
          </select>
          {bucket && (
            <button type="button" className="text-xs text-primary underline" onClick={() => setBucket("")}>
              Clear bucket filter
            </button>
          )}
        </div>

        {error ? (
          <div className="text-sm text-destructive">Couldn't load aged stock: {(error as Error).message}</div>
        ) : isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : vehicleList.length === 0 ? (
          <div className="text-sm text-muted-foreground">No vehicle units match these filters.</div>
        ) : (
          <DataTable
            columns={[
              { label: "Model / Variant", sortKey: "model" },
              { label: "Colour", sortKey: "colour" },
              { label: "Frame No.", sortKey: "frame" },
              { label: "Dealer / Branch", sortKey: "location" },
              { label: "Status", sortKey: "status" },
              { label: "MRN Date", sortKey: "mrn" },
              { label: "Mfg Age", sortKey: "mfg" },
              { label: "Dispatch Age", sortKey: "disp" },
              { label: "Age (days)", sortKey: "age" },
              { label: "Bucket", sortKey: "bucket" },
            ]}
            sort={sorter.sort}
            onSortChange={sorter.toggleSort}
          >
            {sortedVehicles.map((u) => (
              <tr key={u.id} className="border-b border-glass-border/60 last:border-0">
                <td className="px-4 py-2.5 text-sm">{[u.model_name, u.model_variant].filter(Boolean).join(" — ") || "—"}</td>
                <td className="px-4 py-2.5 text-xs">{u.colour_name ?? "—"}</td>
                <td className="px-4 py-2.5 text-xs font-mono">{u.frame_number}</td>
                <td className="px-4 py-2.5 text-xs">{!u.location_id && isInTransit(u.vehicle_status) ? "In Transit" : formatDealerBranch(u.dealer_id, u.location_id, byId)}</td>
                <td className="px-4 py-2.5 text-xs">{u.vehicle_status ?? "—"}</td>
                <td className="px-4 py-2.5 text-xs">{u.mrn_date ? formatDate(u.mrn_date) : "—"}</td>
                <td className="px-4 py-2.5 text-xs">{u.mfgAge == null ? "—" : `${u.mfgAge}d`}</td>
                <td className="px-4 py-2.5 text-xs">{u.dispAge == null ? "—" : `${u.dispAge}d`}</td>
                <td className="px-4 py-2.5 text-sm">{u.ageDays}</td>
                <td className="px-4 py-2.5 text-xs">
                  <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] ${ageClass(u.ageDays)}`}>{bucketOf(u.ageDays)}</span>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </div>
    </div>
  );
}
