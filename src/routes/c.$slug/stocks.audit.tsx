import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Wand2 } from "lucide-react";
import * as XLSX from "xlsx";
import { batchUpdateVehicleUnits, listColours, pagedSelect, unwrap } from "@/services/database";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/PageHeader";
import { AccessGuard } from "@/components/app/AccessGuard";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { useWorkspace } from "@/hooks/use-workspace";
import { parseSupplierFile, type SupplierRow } from "@/lib/supplier-import";
import { normKey } from "@/lib/stock-sync";
import { buildColourLookup, type CatalogColour } from "@/lib/product-match";
import { isSold } from "@/lib/stock-fields";

export const Route = createFileRoute("/c/$slug/stocks/audit")({
  head: () => ({
    meta: [
      { title: "Stock File Audit — Smart Work Plus" },
      { name: "description", content: "Compare an uploaded current-stock file with the app: colour, manufacturing and dispatch dates, and missing units." },
      { property: "og:title", content: "Stock File Audit — Smart Work Plus" },
      { property: "og:description", content: "Line-by-line check of a dealer's current stock file against the app." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AccessGuard require="stocks.current.view">
      <StockAuditPage />
    </AccessGuard>
  ),
});

interface UnitRow {
  id: string;
  frame_number: string | null;
  colour_id: string | null;
  colour_name: string | null;
  model_name: string | null;
  model_variant: string | null;
  manufacturing_date: string | null;
  dispatch_date: string | null;
  vehicle_status: string | null;
}

type IssueKind = "colour" | "mfg" | "dispatch" | "not-in-app" | "not-in-file";

interface Issue {
  kind: IssueKind;
  frame: string;
  model: string;
  app: string;
  file: string;
  unitId?: string;
  patch?: Record<string, unknown>;
}

const KIND_LABEL: Record<IssueKind, string> = {
  colour: "Colour differs",
  mfg: "Manufacturing date differs",
  dispatch: "Dispatch date differs",
  "not-in-app": "In the file, not in the app",
  "not-in-file": "In the app, not in the file",
};

const same = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

function StockAuditPage() {
  const qc = useQueryClient();
  const { currentWorkspace } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { dealers } = useLocations(wsId);
  const [dealerId, setDealerId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<SupplierRow[]>([]);
  const [parsing, setParsing] = useState(false);
  const [kind, setKind] = useState<IssueKind | "all">("all");

  const coloursQ = useQuery({
    queryKey: ["stock-audit-colours", wsId],
    enabled: !!wsId,
    queryFn: async () => unwrap(await listColours<CatalogColour>(wsId!, { columns: "id, name" })),
  });
  const resolveColour = useMemo(() => buildColourLookup(coloursQ.data ?? []), [coloursQ.data]);

  const unitsQ = useQuery({
    queryKey: ["stock-audit-units", wsId, dealerId],
    enabled: !!wsId && !!dealerId,
    queryFn: async () => {
      const data = unwrap(
        await pagedSelect<Record<string, unknown>>({
          table: "vehicle_units",
          columns:
            "id, frame_number, colour_id, colour_name, model_name, model_variant, manufacturing_date, dispatch_date, vehicle_status",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "eq", column: "dealer_id", value: dealerId },
          ],
          orderBy: { column: "id", ascending: true },
          label: "stock-audit-units",
        }),
      );
      return data as unknown as UnitRow[];
    },
  });

  async function handleFile(f: File) {
    setFile(f);
    setParsing(true);
    try {
      const { rows: parsed } = await parseSupplierFile(f);
      setRows(parsed);
      if (parsed.length === 0) toast.error("No rows found in this file");
      else toast.success(`Read ${parsed.length} row(s)`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read this file");
    } finally {
      setParsing(false);
    }
  }

  const issues = useMemo<Issue[]>(() => {
    if (rows.length === 0 || !unitsQ.data) return [];
    const byFrame = new Map<string, UnitRow>();
    unitsQ.data.forEach((u) => { if (u.frame_number) byFrame.set(normKey(u.frame_number), u); });
    const seen = new Set<string>();
    const out: Issue[] = [];

    for (const r of rows) {
      const key = normKey(r.frame_number);
      if (!key) continue;
      seen.add(key);
      const u = byFrame.get(key);
      const model = [r.model_name, r.model_variant].filter(Boolean).join(" · ");
      if (!u) {
        out.push({ kind: "not-in-app", frame: r.frame_number, model, app: "—", file: r.colour_name || "—" });
        continue;
      }
      const fileColourId = resolveColour(r.colour_name);
      if (r.colour_name && (!same(u.colour_name, r.colour_name) || (fileColourId && u.colour_id !== fileColourId))) {
        out.push({
          kind: "colour", frame: r.frame_number, model,
          app: u.colour_name ?? "—", file: r.colour_name, unitId: u.id,
          patch: { colour_name: r.colour_name, ...(fileColourId ? { colour_id: fileColourId } : {}) },
        });
      }
      if (r.manufacturing_date && u.manufacturing_date !== r.manufacturing_date) {
        out.push({
          kind: "mfg", frame: r.frame_number, model,
          app: u.manufacturing_date ?? "—", file: r.manufacturing_date, unitId: u.id,
          patch: { manufacturing_date: r.manufacturing_date },
        });
      }
      if (r.dispatch_date && u.dispatch_date !== r.dispatch_date) {
        out.push({
          kind: "dispatch", frame: r.frame_number, model,
          app: u.dispatch_date ?? "—", file: r.dispatch_date, unitId: u.id,
          patch: { dispatch_date: r.dispatch_date },
        });
      }
    }

    // Units the app still holds as in stock but the file no longer lists.
    for (const u of unitsQ.data) {
      const key = normKey(u.frame_number ?? "");
      if (!key || seen.has(key) || isSold(u.vehicle_status)) continue;
      out.push({
        kind: "not-in-file",
        frame: u.frame_number ?? "—",
        model: [u.model_name, u.model_variant].filter(Boolean).join(" · "),
        app: u.vehicle_status ?? "—",
        file: "—",
        unitId: u.id,
      });
    }
    return out;
  }, [rows, unitsQ.data, resolveColour]);

  const counts = useMemo(() => {
    const c: Record<IssueKind, number> = { colour: 0, mfg: 0, dispatch: 0, "not-in-app": 0, "not-in-file": 0 };
    issues.forEach((i) => { c[i.kind] += 1; });
    return c;
  }, [issues]);

  const shown = kind === "all" ? issues : issues.filter((i) => i.kind === kind);
  const fixable = issues.filter((i) => i.patch && i.unitId);

  const applyMut = useMutation({
    mutationFn: async () => {
      if (!wsId) throw new Error("No workspace");
      // One update per unit, merging colour and date corrections together.
      const byUnit = new Map<string, Record<string, unknown>>();
      fixable.forEach((i) => {
        byUnit.set(i.unitId!, { ...(byUnit.get(i.unitId!) ?? {}), ...i.patch });
      });
      const nowIso = new Date().toISOString();
      const updates = Array.from(byUnit.entries()).map(([id, patch]) => ({
        id,
        patch: { ...patch, updated_at: nowIso },
      }));
      await batchUpdateVehicleUnits(updates, wsId);
      return updates.length;
    },
    onSuccess: (n) => {
      toast.success(`Corrected ${n} vehicle${n === 1 ? "" : "s"} from the file`);
      qc.invalidateQueries({ queryKey: ["stock-audit-units"] });
      qc.invalidateQueries({ queryKey: ["vehicle_units"] });
      qc.invalidateQueries({ queryKey: ["stocks"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not apply the corrections"),
  });

  function exportXlsx() {
    const ws = XLSX.utils.json_to_sheet(issues.map((i) => ({
      Issue: KIND_LABEL[i.kind],
      "Frame No": i.frame,
      Model: i.model,
      "In app": i.app,
      "In file": i.file,
    })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Stock audit");
    XLSX.writeFile(wb, `stock-audit-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <div>
      <PageHeader
        title="Stock File Audit"
        subtitle="Check a dealer's current-stock file against the app — colour, dates and missing vehicles"
      />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="glass rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Dealer *</label>
              <select
                className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                value={dealerId}
                onChange={(e) => setDealerId(e.target.value)}
              >
                <option value="">—</option>
                {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
              </select>
            </div>
            <label className="flex flex-col items-center justify-center gap-1 border-2 border-dashed border-glass-border rounded-lg p-4 cursor-pointer hover:bg-muted/30 transition">
              <FileSpreadsheet className="h-6 w-6 text-muted-foreground" />
              <div className="text-sm font-medium">{file ? file.name : "Choose the stock file (.csv / .xlsx)"}</div>
              <div className="text-xs text-muted-foreground">Nothing is changed until you apply</div>
              <input
                type="file"
                accept=".csv,.tsv,.txt,.xlsx,.xls"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
              />
            </label>
          </div>
          {parsing && <div className="text-sm text-muted-foreground">Reading file…</div>}
          {rows.length > 0 && !dealerId && (
            <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
              <AlertCircle className="h-3.5 w-3.5" /> Pick a dealer to compare against.
            </div>
          )}
          {unitsQ.isLoading && dealerId && <div className="text-sm text-muted-foreground">Loading stock…</div>}
        </div>

        {rows.length > 0 && dealerId && !unitsQ.isLoading && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              <Stat label="Rows in file" value={rows.length} active={kind === "all"} onClick={() => setKind("all")} />
              {(Object.keys(KIND_LABEL) as IssueKind[]).map((k) => (
                <Stat
                  key={k}
                  label={KIND_LABEL[k]}
                  value={counts[k]}
                  tone={counts[k] ? "warn" : "muted"}
                  active={kind === k}
                  onClick={() => setKind(k)}
                />
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={exportXlsx} disabled={issues.length === 0}>
                <Download className="h-4 w-4" /> Export to Excel
              </Button>
              <Button
                onClick={() => applyMut.mutate()}
                disabled={applyMut.isPending || fixable.length === 0}
                className="bg-gradient-primary text-white"
              >
                <Wand2 className="h-4 w-4" />
                {applyMut.isPending ? "Applying…" : `Apply ${fixable.length || ""} correction${fixable.length === 1 ? "" : "s"}`}
              </Button>
              {issues.length === 0 && (
                <span className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> The app matches this file exactly.
                </span>
              )}
            </div>

            {shown.length > 0 && (
              <div className="rounded-xl border border-glass-border bg-card overflow-hidden">
                <div className="overflow-x-auto scrollbar-thin">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/30 text-left">
                      <tr>
                        <th className="px-3 py-2 font-medium">Issue</th>
                        <th className="px-3 py-2 font-medium">Frame No</th>
                        <th className="px-3 py-2 font-medium">Model</th>
                        <th className="px-3 py-2 font-medium">In app</th>
                        <th className="px-3 py-2 font-medium">In file</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.slice(0, 500).map((i, idx) => (
                        <tr key={`${i.frame}-${i.kind}-${idx}`} className="border-t border-glass-border/60">
                          <td className="px-3 py-1.5">{KIND_LABEL[i.kind]}</td>
                          <td className="px-3 py-1.5 font-mono">{i.frame}</td>
                          <td className="px-3 py-1.5 text-muted-foreground">{i.model || "—"}</td>
                          <td className="px-3 py-1.5">{i.app}</td>
                          <td className="px-3 py-1.5 font-medium">{i.file}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {shown.length > 500 && (
                  <div className="px-3 py-2 text-xs text-muted-foreground border-t border-glass-border/60">
                    Showing the first 500 of {shown.length} — export to Excel for the full list.
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, tone, active, onClick }: {
  label: string; value: number; tone?: "warn" | "muted"; active?: boolean; onClick?: () => void;
}) {
  const toneClass = tone === "warn" ? "text-amber-600 dark:text-amber-400" : "text-foreground";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md bg-background p-2 border text-left transition ${active ? "border-primary" : "border-glass-border/60 hover:border-primary/50"}`}
    >
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`text-lg font-semibold ${toneClass}`}>{value.toLocaleString()}</div>
    </button>
  );
}
