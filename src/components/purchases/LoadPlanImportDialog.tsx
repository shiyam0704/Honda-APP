import { retainedLoadPlanStart } from "@/lib/load-plan-progress";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Upload, FileSpreadsheet, AlertCircle, CheckCircle2 } from "lucide-react";
import {
  deleteLoadPlansByIds,
  listColours,
  listLoadPlans,
  listVehicleModels,
  listVehicleVariants,
  replaceLoadPlanItemsForPlans,
  syncLoadPlanHeaders,
  unwrap,
} from "@/services/database";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { useWorkspaceFormat } from "@/lib/format";
import {
  parseLoadPlanFile, buildNameLookup, type ParsedLoadPlan, type CatalogRef,
} from "@/lib/load-plan-import";
import { normalizeVehicleCategory } from "@/lib/vehicle-category";

/** Factory status text → the status the app stores on a load plan. */
function mapStatus(raw: string | null): string {
  const s = (raw ?? "").trim().toLowerCase();
  if (!s) return "planned";
  if (s.includes("receiv")) return "received";
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("dispatch") || s.includes("transit")) return "dispatched";
  return "planned";
}

interface SaveResult {
  created: number;
  updated: number;
  removed: number;
  lines: number;
  units: number;
  unmatched: number;
}

export function LoadPlanImportDialog({
  open, onOpenChange, workspaceId, defaultDealerId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  workspaceId: string | undefined;
  defaultDealerId?: string | null;
}) {
  const qc = useQueryClient();
  const { formatDate } = useWorkspaceFormat();
  const { dealers } = useLocations(workspaceId);
  const [file, setFile] = useState<File | null>(null);
  const [plans, setPlans] = useState<ParsedLoadPlan[]>([]);
  const [oldSkipped, setOldSkipped] = useState(0);
  const [dealerId, setDealerId] = useState<string>(defaultDealerId ?? "");
  const [parsing, setParsing] = useState(false);
  const [result, setResult] = useState<SaveResult | null>(null);
  const [replaceAll, setReplaceAll] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (defaultDealerId) setDealerId(defaultDealerId);
    else if (dealers.length === 1) setDealerId(dealers[0].id);
  }, [open, defaultDealerId, dealers]);

  const lockedDealer = dealers.length === 1;
  const dealer = dealers.find((d) => d.id === dealerId);
  const dealerCode = dealer ? locationLabel(dealer) : "";

  const existingQ = useQuery({
    queryKey: ["load-plan-existing", workspaceId, dealerId],
    enabled: !!workspaceId && !!dealerId && open,
    queryFn: async () =>
      unwrap(
        await listLoadPlans<{ number: string; status: string }>(workspaceId!, {
          columns: "number, status",
          filters: [{ op: "eq", column: "dealer_id", value: dealerId }],
        }),
      ),
  });
  const diff = useMemo(() => {
    const ex = existingQ.data ?? [];
    const exSet = new Set(ex.map((r) => r.number));
    const inFile = new Set(plans.map((p) => p.loadRef));
    const updating = plans.filter((p) => exSet.has(p.loadRef)).length;
    const removable = ex.filter((r) => !inFile.has(r.number) && r.status !== "received").length;
    return { newCount: plans.length - updating, updating, removable, existing: ex.length };
  }, [existingQ.data, plans]);

  const catalogQ = useQuery({
    queryKey: ["load-plan-catalog", workspaceId],
    enabled: !!workspaceId && open,
    queryFn: async () => {
      const [models, variants, colours] = await Promise.all([
        listVehicleModels<CatalogRef>(workspaceId!, { columns: "id, name" }),
        listVehicleVariants<CatalogRef & { vehicle_model_id: string | null }>(workspaceId!, {
          columns: "id, name, vehicle_model_id",
        }),
        listColours<CatalogRef>(workspaceId!, { columns: "id, name" }),
      ]);
      return {
        models: unwrap(models),
        variants: unwrap(variants),
        colours: unwrap(colours),
      };
    },
  });

  const lookups = useMemo(() => {
    const c = catalogQ.data;
    return {
      model: buildNameLookup(c?.models ?? []),
      variant: buildNameLookup(c?.variants ?? []),
      colour: buildNameLookup(c?.colours ?? []),
    };
  }, [catalogQ.data]);

  /** Every plan line with its resolved catalogue ids. */
  const resolved = useMemo(() => {
    return plans.map((p) => ({
      plan: p,
      lines: p.lines.map((l) => ({
        line: l,
        vehicle_model_id: lookups.model(l.modelName),
        vehicle_variant_id: lookups.variant(l.variantName),
        colour_id: lookups.colour(l.colourName),
      })),
    }));
  }, [plans, lookups]);

  const totals = useMemo(() => {
    let units = 0, lines = 0, unmatched = 0;
    for (const r of resolved) {
      for (const l of r.lines) {
        lines++;
        units += l.line.quantity;
        if (!l.vehicle_model_id || !l.colour_id) unmatched++;
      }
    }
    const dates = plans.map((p) => p.dispatchDate).filter((d): d is string => !!d).sort();
    return { units, lines, unmatched, from: dates[0] ?? null, to: dates[dates.length - 1] ?? null };
  }, [resolved, plans]);

  async function handleFile(f: File | null) {
    setFile(f);
    setPlans([]);
    setResult(null);
    if (!f) return;
    setParsing(true);
    try {
      const parsed = await parseLoadPlanFile(f);
      const current = parsed.plans.filter((p) => !!p.dispatchDate && p.dispatchDate >= retainedLoadPlanStart);
      setOldSkipped(parsed.plans.length - current.length);
      setPlans(current);
      if (current.length === 0) toast.error("No loads dispatched on or after 21 September 2026 found in the file.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read the file.");
      setFile(null);
    } finally {
      setParsing(false);
    }
  }

  const save = useMutation({
    mutationFn: async (): Promise<SaveResult> => {
      if (!workspaceId) throw new Error("No workspace.");
      if (!dealerId) throw new Error("Choose a dealer first.");
      if (resolved.length === 0) throw new Error("Nothing to upload.");

      // Each dealer owns its own plan: only this dealer's loads are matched,
      // updated or replaced. Other dealers' loads are never touched.
      const existing = unwrap(
        await listLoadPlans<{ id: string; number: string; status: string }>(workspaceId, {
          columns: "id, number, status",
          filters: [{ op: "eq", column: "dealer_id", value: dealerId }],
        }),
      );
      const existingByRef = new Map<string, string>(existing.map((r) => [r.number, r.id]));

      let created = 0, updated = 0, removed = 0, lineCount = 0, units = 0, unmatched = 0;

      if (replaceAll) {
        const inFile = new Set(resolved.map((r) => r.plan.loadRef));
        const stale = existing
          .filter((r) => !inFile.has(r.number) && r.status !== "received")
          .map((r) => r.id);
        if (stale.length > 0) {
          unwrap(await deleteLoadPlansByIds(workspaceId, stale));
        }
        removed = stale.length;
      }

      const planSpecs = resolved.map((r) => {
        const payload = {
          workspace_id: workspaceId,
          dealer_id: dealerId,
          number: r.plan.loadRef,
          planned_date: r.plan.dispatchDate ?? new Date().toISOString().slice(0, 10),
          status: mapStatus(r.plan.status),
          plan_group: r.plan.planGroup,
          source_file: file?.name ?? null,
        };
        const existingId = existingByRef.get(r.plan.loadRef);
        if (existingId) updated++;
        else created++;
        return { existingId, values: payload, patch: payload };
      });

      const planIds = await syncLoadPlanHeaders(planSpecs);

      const allItems: Record<string, unknown>[] = [];
      for (let i = 0; i < resolved.length; i++) {
        const planId = planIds[i];
        for (const l of resolved[i].lines) {
          if (!l.vehicle_model_id || !l.colour_id) unmatched++;
          lineCount++;
          units += l.line.quantity;
          allItems.push({
            load_plan_id: planId,
            workspace_id: workspaceId,
            vehicle_model_id: l.vehicle_model_id,
            vehicle_variant_id: l.vehicle_variant_id,
            colour_id: l.colour_id,
            quantity: l.line.quantity,
            option_code: normalizeVehicleCategory(l.line.option) || null,
            model_name: l.line.modelName || null,
            variant_name: l.line.variantName || null,
            colour_name: l.line.colourName || null,
          });
        }
      }

      unwrap(await replaceLoadPlanItemsForPlans(planIds, allItems));

      return { created, updated, removed, lines: lineCount, units, unmatched };
    },
    onSuccess: (r) => {
      setResult(r);
      qc.invalidateQueries({ queryKey: ["load_plans"] });
      qc.invalidateQueries({ queryKey: ["load-plan-progress"] });
      qc.invalidateQueries({ queryKey: ["load-plan-board"] });
      qc.invalidateQueries({ queryKey: ["future-stock"] });
      qc.invalidateQueries({ queryKey: ["load-plan-existing"] });
      toast.success(`${dealerCode}: ${r.created} new, ${r.updated} updated${r.removed ? `, ${r.removed} removed` : ""}.`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Upload failed."),
  });

  function close(v: boolean) {
    if (!v) {
      setFile(null);
      setPlans([]);
      setResult(null);
    }
    onOpenChange(v);
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Upload Load Plan</DialogTitle>
          <DialogDescription>
            Reads the factory plan sheet: load reference, dispatch date, model, variant, colour and quantity. Money columns are ignored.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Dealer</label>
            <select
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              value={dealerId}
              disabled={lockedDealer}
              onChange={(e) => { setDealerId(e.target.value); setReplaceAll(false); }}
            >
              <option value="">Choose a dealer…</option>
              {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Plan file</label>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary/10 file:px-3 file:py-2 file:text-sm file:text-primary"
            />
            {parsing && <p className="text-xs text-muted-foreground">Reading the file…</p>}
          </div>

          {plans.length > 0 && (
            <div className="rounded-xl border border-glass-border overflow-hidden">
              <div className="px-4 py-3 border-b border-glass-border bg-muted/40 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
                <span className="inline-flex items-center gap-2 font-medium">
                  <FileSpreadsheet className="h-4 w-4" /> {plans.length} loads
                </span>
                <span className="text-muted-foreground">{totals.units} units · {totals.lines} lines</span>
                {oldSkipped > 0 && <span className="text-muted-foreground">{oldSkipped} older or undated loads skipped (keeping 21 September 2026 onward)</span>}
                {totals.from && (
                  <span className="text-muted-foreground">
                    {formatDate(totals.from)} → {formatDate(totals.to ?? totals.from)}
                  </span>
                )}
              </div>
              {dealerId && (
                <div className="px-4 py-2 border-b border-glass-border text-sm space-y-2">
                  <div>
                    Uploading for <span className="font-semibold">{dealerCode}</span>
                    <span className="text-muted-foreground"> · {diff.newCount} new · {diff.updating} updating · {diff.existing} already saved for this dealer</span>
                  </div>
                  <label className="flex items-start gap-2 text-xs">
                    <input type="checkbox" className="mt-0.5" checked={replaceAll} onChange={(e) => setReplaceAll(e.target.checked)} />
                    <span>
                      Replace this dealer's plan — remove {diff.removable} {dealerCode} load{diff.removable === 1 ? "" : "s"} not in this file (received loads are kept). Other dealers are not touched.
                    </span>
                  </label>
                </div>
              )}

              {totals.unmatched > 0 && (
                <div className="px-4 py-2 text-xs flex items-start gap-2 text-amber-600 dark:text-amber-400 border-b border-glass-border">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  {totals.unmatched} line{totals.unmatched === 1 ? "" : "s"} did not match a bike in your catalogue. They will still be saved and shown by their file names, but will not count towards future stock.
                </div>
              )}

              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card">
                    <tr className="border-b border-glass-border text-left text-muted-foreground">
                      <th className="px-4 py-2 font-medium">Load</th>
                      <th className="px-4 py-2 font-medium">Dispatch</th>
                      <th className="px-4 py-2 font-medium">Plan</th>
                      <th className="px-4 py-2 font-medium text-right">Units</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resolved.map((r) => (
                      <tr key={r.plan.loadRef} className="border-b border-glass-border/50 last:border-0">
                        <td className="px-4 py-2 font-mono text-xs">{r.plan.loadRef}</td>
                        <td className="px-4 py-2">{r.plan.dispatchDate ? formatDate(r.plan.dispatchDate) : "—"}</td>
                        <td className="px-4 py-2 text-muted-foreground">{r.plan.planGroup ?? "—"}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{r.plan.totalQty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {result && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium">Saved</div>
                <div className="text-muted-foreground">
                  {dealerCode}: {result.created} new loads, {result.updated} updated{result.removed ? `, ${result.removed} removed` : ""} · {result.units} units across {result.lines} lines
                  {result.unmatched > 0 && ` · ${result.unmatched} lines not matched to the catalogue`}
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>Close</Button>
          <Button
            onClick={() => save.mutate()}
            disabled={!dealerId || plans.length === 0 || save.isPending || parsing}
          >
            <Upload className="h-4 w-4" /> {save.isPending ? "Saving…" : "Upload plan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
