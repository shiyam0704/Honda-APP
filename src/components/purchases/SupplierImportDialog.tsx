import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Upload, FileSpreadsheet, AlertCircle, CheckCircle2 } from "lucide-react";
import {
  importSupplierVehicleUnitsRpc,
  listColours,
  listEmployees,
  listProducts,
  pagedSelect,
  unwrap,
} from "@/services/database";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { generateNumber } from "@/lib/purchases";
import { parseSupplierFile, type SupplierRow } from "@/lib/supplier-import";
import { buildUnitRow, isTransitRow } from "@/lib/stock-sync";
import {
  buildColourLookup, buildProductLookup, describeUnmatchedProduct, PRODUCT_MATCH_SELECT,
  type CatalogColour, type CatalogProduct,
} from "@/lib/product-match";


/** Sentinel value for the branch selector meaning "no branch yet — unit is in transit". */
const TRANSIT_OPTION = "__in_transit__";

type ProductRow = CatalogProduct;

interface ImportResult {
  purchaseId: string;
  number: string;
  units: number;
  items: number;
  inTransit: number;
}

function importErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return "Import failed. Refresh the preview and try again.";
}

export function SupplierImportDialog({
  open, onOpenChange, workspaceId, defaultDealerId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  workspaceId: string | undefined;
  defaultDealerId?: string | null;
}) {
  const qc = useQueryClient();
  const { dealers, branchesByDealer } = useLocations(workspaceId);
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<SupplierRow[]>([]);
  const [dealerId, setDealerId] = useState<string>(defaultDealerId ?? "");
  const [branchId, setBranchId] = useState<string>("");
  // "In Transit" holds every imported unit without a branch until it is received.
  const forceTransit = branchId === TRANSIT_OPTION;
  const branchUuid = forceTransit ? "" : branchId;
  const [supplier, setSupplier] = useState<string>("HMSI");
  const [parsing, setParsing] = useState(false);

  const productsQ = useQuery({
    queryKey: ["supplier-import-products", workspaceId],
    enabled: !!workspaceId && open,
    queryFn: async () => {
      if (!workspaceId) return [] as ProductRow[];
      const data = unwrap(
        await listProducts(workspaceId, {
          activeOnly: true,
          columns: PRODUCT_MATCH_SELECT,
        }),
      );
      return data as unknown as ProductRow[];
    },
  });

  // Supplier codes change over time, so rows are matched on model + variant + colour.
  const resolveProduct = useMemo(
    () => buildProductLookup(productsQ.data ?? []),
    [productsQ.data],
  );

  const coloursQ = useQuery({
    queryKey: ["supplier-import-colours", workspaceId],
    enabled: !!workspaceId && open,
    queryFn: async () => {
      if (!workspaceId) return [] as CatalogColour[];
      return unwrap(await listColours<CatalogColour>(workspaceId, { columns: "id, name" }));
    },
  });

  // The colour written on each unit comes from the file, never from the product row.
  const resolveColour = useMemo(() => buildColourLookup(coloursQ.data ?? []), [coloursQ.data]);


  const employeesQ = useQuery({
    queryKey: ["supplier-import-employees", workspaceId],
    enabled: !!workspaceId && open,
    queryFn: async () => {
      if (!workspaceId) return [] as { id: string; name: string }[];
      const res = await listEmployees<{ id: string; name: string }>(workspaceId, {
        activeOnly: true,
        columns: "id, name",
      });
      return res.data ?? [];
    },
  });

  const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  const employeeMap = useMemo(() => {
    const m = new Map<string, string>();
    (employeesQ.data ?? []).forEach((e) => m.set(norm(e.name), e.id));
    return m;
  }, [employeesQ.data]);

  /** Branch/dealer lookup by name or code, so the file's LOCATION column maps to a real branch. */
  const locationMap = useMemo(() => {
    const m = new Map<string, string>();
    (branchesByDealer.get(dealerId) ?? []).forEach((b) => {
      m.set(norm(b.name), b.id);
      if (b.code) m.set(norm(b.code), b.id);
    });
    return m;
  }, [branchesByDealer, dealerId]);


  const existingUnitsQ = useQuery({
    queryKey: ["supplier-import-unit-identities", workspaceId, rows.length],
    enabled: !!workspaceId && rows.length > 0,
    queryFn: async () => {
      if (!workspaceId) return { engines: new Set<string>(), frames: new Set<string>() };
      const data = unwrap(
        await pagedSelect<{ engine_number: string | null; frame_number: string | null }>({
          table: "vehicle_units",
          columns: "engine_number, frame_number",
          filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
          label: "supplier-import-unit-identities",
        }),
      );
      return {
        engines: new Set<string>(data.map((r) => norm(r.engine_number ?? "")).filter(Boolean)),
        frames: new Set<string>(data.map((r) => norm(r.frame_number ?? "")).filter(Boolean)),
      };
    },
  });

  const preview = useMemo(() => {
    const existingEngines = existingUnitsQ.data?.engines ?? new Set<string>();
    const existingFrames = existingUnitsQ.data?.frames ?? new Set<string>();
    const unknownProducts = new Set<string>();
    const okRows: SupplierRow[] = [];
    const dupRows: SupplierRow[] = [];
    const dupInFileRows: SupplierRow[] = [];
    const noEngineRows: SupplierRow[] = [];
    const noProductRows: SupplierRow[] = [];
    const missingLinkRows: SupplierRow[] = [];
    const seenEngines = new Set<string>();
    const seenFrames = new Set<string>();
    let inTransit = 0;
    const unmatchedExecs = new Set<string>();
    const unmatchedLocations = new Set<string>();
    for (const r of rows) {
      const eng = norm(r.engine_number ?? "");
      const frame = norm(r.frame_number ?? "");
      if (!eng) { noEngineRows.push(r); continue; }
      if (!frame) { noEngineRows.push(r); continue; }
      if (existingEngines.has(eng) || existingFrames.has(frame)) { dupRows.push(r); continue; }
      if (seenEngines.has(eng) || seenFrames.has(frame)) { dupInFileRows.push(r); continue; }
      const prod = resolveProduct(r);
      if (!prod) { unknownProducts.add(describeUnmatchedProduct(r)); noProductRows.push(r); continue; }
      if (!prod.vehicle_model_id || !prod.vehicle_variant_id || !prod.colour_id) {
        missingLinkRows.push(r);
        continue;
      }
      seenEngines.add(eng);
      seenFrames.add(frame);
      okRows.push(r);
      const transit = isTransitRow(r, forceTransit);
      if (transit) inTransit += 1;
      if (r.exe_name && !employeeMap.has(norm(r.exe_name))) unmatchedExecs.add(r.exe_name);
      if (!transit && r.location_text && !locationMap.has(norm(r.location_text))) unmatchedLocations.add(r.location_text);
    }
    // Every row that will NOT be imported, named with its reason, so nothing is
    // dropped silently.
    const skipped: { frame: string; engine: string; model: string; reason: string }[] = [];
    const add = (list: SupplierRow[], reason: string) =>
      list.forEach((r) =>
        skipped.push({
          frame: r.frame_number || "—",
          engine: r.engine_number || "—",
          model: describeUnmatchedProduct(r),
          reason,
        }),
      );
    add(noProductRows, "No matching product (model / variant / colour) — add it in Products first");
    add(missingLinkRows, "Product is missing its model, variant or colour link");
    add(dupRows, "Frame or engine number already exists in the app");
    add(dupInFileRows, "Duplicate frame or engine number within this file");
    add(noEngineRows, "Row has no frame or engine number");
    return {
      okRows, dupRows, dupInFileRows, noEngineRows, noProductRows, missingLinkRows, unknownProducts,
      inTransit, unmatchedExecs, unmatchedLocations, skipped,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, existingUnitsQ.data, resolveProduct, employeeMap, locationMap, forceTransit]);

  const [ackSkipped, setAckSkipped] = useState(false);

  function downloadSkipped() {
    const ws = XLSX.utils.json_to_sheet(
      preview.skipped.map((s) => ({
        "Frame #": s.frame,
        "Engine No": s.engine,
        "Model / Variant / Colour": s.model,
        Reason: s.reason,
      })),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Not imported");
    XLSX.writeFile(wb, `not-imported-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }


  async function handleFile(f: File) {
    setFile(f);
    setAckSkipped(false);
    setParsing(true);
    try {
      const { rows: parsed } = await parseSupplierFile(f);
      setRows(parsed);
      if (parsed.length === 0) toast.error("No rows found in file");
      else toast.success(`Parsed ${parsed.length} row(s)`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to parse file");
    } finally {
      setParsing(false);
    }
  }

  const branches = dealerId ? branchesByDealer.get(dealerId) ?? [] : [];

  const importMut = useMutation({
    mutationFn: async () => {
      if (!workspaceId) throw new Error("No workspace");
      if (!dealerId) throw new Error("Select a dealer");
      if (preview.okRows.length === 0) throw new Error("No importable rows");

      const number = await generateNumber(workspaceId, dealerId, "purchase");

      // Aggregate purchase_items by product+colour+model+variant
      const key = (r: SupplierRow, p: ProductRow) => [p.id, p.vehicle_model_id ?? "", p.vehicle_variant_id ?? "", p.colour_id ?? ""].join("|");
      const agg = new Map<string, { product: ProductRow; qty: number }>();
      for (const r of preview.okRows) {
        const p = resolveProduct(r);
        if (!p) throw new Error(`Product missing for ${describeUnmatchedProduct(r)}`);
        const k = key(r, p);
        const cur = agg.get(k) ?? { product: p, qty: 0 };
        cur.qty += 1;
        agg.set(k, cur);
      }
      const itemRows = Array.from(agg.values()).map((v) => ({
        product_id: v.product.id,
        vehicle_model_id: v.product.vehicle_model_id,
        vehicle_variant_id: v.product.vehicle_variant_id,
        colour_id: v.product.colour_id,
        quantity: v.qty,
      }));
      // Build unit payloads; the database validates and writes the complete batch atomically.
      const unitRows = preview.okRows.map((r) => {
        const p = resolveProduct(r);
        if (!p) throw new Error(`Product missing for ${describeUnmatchedProduct(r)}`);
        const flagged = isTransitRow(r, forceTransit);
        const mappedLoc = r.location_text && !flagged ? locationMap.get(norm(r.location_text)) ?? null : null;
        const locationId = flagged ? null : mappedLoc ?? branchUuid ?? null;
        return buildUnitRow(r, {
          workspaceId,
          dealerId,
          purchaseId: null,
          product: p,
          // No branch means the unit has not physically arrived yet.
          transit: flagged || locationId == null,
          locationId,
          exeEmployeeId: r.exe_name ? employeeMap.get(norm(r.exe_name)) ?? null : null,
          colourId: resolveColour(r.colour_name),

        });
      });

      const data = unwrap(
        await importSupplierVehicleUnitsRpc({
          _workspace_id: workspaceId,
          _dealer_id: dealerId,
          _location_id: forceTransit ? null : branchUuid || null,
          _number: number,
          _supplier: supplier || "HMSI",
          _file_name: file?.name ?? "",
          _items: itemRows,
          _units: unitRows,
        }),
      );
      return data as ImportResult;
    },
    onSuccess: (res) => {
      const skipped = preview.dupRows.length + preview.dupInFileRows.length;
      const transit = res.inTransit ? ` · ${res.inTransit} in transit` : "";
      toast.success(`Created ${res.units} vehicle(s) in ${res.number}${transit}${skipped ? ` · Skipped ${skipped} duplicate(s)` : ""}`);
      qc.invalidateQueries({ queryKey: ["purchases"] });
      qc.invalidateQueries({ queryKey: ["vehicle_units"] });
      qc.invalidateQueries({ queryKey: ["stocks"] });
      qc.invalidateQueries({ queryKey: ["stock_ledger"] });
      qc.invalidateQueries({ queryKey: ["dashboard-counts", workspaceId] });
      onOpenChange(false);
      setFile(null);
      setRows([]);
    },
    onError: (e) => toast.error(importErrorMessage(e)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto scrollbar-thin">
        <DialogHeader>
          <DialogTitle>Import Supplier File</DialogTitle>
          <DialogDescription>
            Upload the supplier's dispatch file (tab-separated .csv or .xlsx). Each row becomes one vehicle unit; units without a branch remain In Transit until received.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Dealer *</label>
              <select
                className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                value={dealerId}
                onChange={(e) => { setDealerId(e.target.value); setBranchId(""); }}
                required
              >
                <option value="">—</option>
                {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Branch / Location</label>
              <select
                className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                disabled={!dealerId}
              >
                <option value="">—</option>
                <option value={TRANSIT_OPTION}>In Transit (receive later)</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{locationLabel(b)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-sm font-medium">Supplier</label>
              <input
                className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="HMSI"
              />
            </div>
          </div>

          <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-glass-border rounded-lg p-6 cursor-pointer hover:bg-muted/30 transition">
            <FileSpreadsheet className="h-8 w-8 text-muted-foreground" />
            <div className="text-sm font-medium">{file ? file.name : "Click to choose file (.csv / .xlsx)"}</div>
            <div className="text-xs text-muted-foreground">Supports UTF-16 CSV exported from supplier portal</div>
            <input
              type="file"
              accept=".csv,.tsv,.txt,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
          </label>

          {parsing && <div className="text-sm text-muted-foreground">Parsing…</div>}

          {rows.length > 0 && (
            <div className="rounded-lg border border-glass-border p-3 space-y-2 bg-muted/20">
              <div className="text-sm font-medium">Preview</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <Stat label="Rows in file" value={rows.length} />
                <Stat label="Importable" value={preview.okRows.length} tone="success" />
                <Stat label="Duplicate engines" value={preview.dupRows.length + preview.dupInFileRows.length} tone={(preview.dupRows.length + preview.dupInFileRows.length) ? "warn" : "muted"} />
                <Stat label="Products to add" value={preview.noProductRows.length + preview.missingLinkRows.length} tone={(preview.noProductRows.length + preview.missingLinkRows.length) ? "warn" : "muted"} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <Stat label="In transit" value={preview.inTransit} tone={preview.inTransit ? "warn" : "muted"} />
                <Stat label="Unmatched executives" value={preview.unmatchedExecs.size} tone={preview.unmatchedExecs.size ? "warn" : "muted"} />
                <Stat label="Unmatched locations" value={preview.unmatchedLocations.size} tone={preview.unmatchedLocations.size ? "warn" : "muted"} />
              </div>
              {preview.unmatchedExecs.size > 0 && (
                <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-medium">Executives not found in Employees (name kept as text):</div>
                    <div className="text-muted-foreground">
                      {Array.from(preview.unmatchedExecs).slice(0, 8).join(", ")}
                      {preview.unmatchedExecs.size > 8 ? ` +${preview.unmatchedExecs.size - 8} more` : ""}
                    </div>
                  </div>
                </div>
              )}
              {preview.unmatchedLocations.size > 0 && (
                <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-medium">Locations not matched to a branch (falls back to the selected branch):</div>
                    <div className="text-muted-foreground">
                      {Array.from(preview.unmatchedLocations).slice(0, 8).join(", ")}
                    </div>
                  </div>
                </div>
              )}

              {preview.unknownProducts.size > 0 && (
                <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-medium">No product for these model / variant / colour combinations — add them in Products first:</div>
                    <div className="text-muted-foreground">
                      {Array.from(preview.unknownProducts).slice(0, 8).join(", ")}
                      {preview.unknownProducts.size > 8 ? ` +${preview.unknownProducts.size - 8} more` : ""}
                    </div>
                  </div>
                </div>
              )}
              {preview.missingLinkRows.length > 0 && (
                <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-medium">Products missing model, variant or colour links:</div>
                    <div className="text-muted-foreground">
                      {preview.missingLinkRows.slice(0, 8).map((r) => r.product_name).join(", ")}
                    </div>
                  </div>
                </div>
              )}
              {preview.dupRows.length > 0 && (
                <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <div>
                    <div className="font-medium">Already imported earlier — skipped:</div>
                    <div className="text-muted-foreground">
                      Engine {preview.dupRows.slice(0, 5).map((r) => r.engine_number).join(", ")}{preview.dupRows.length > 5 ? ` +${preview.dupRows.length - 5} more` : ""}
                    </div>
                  </div>
                </div>
              )}
              {preview.dupInFileRows.length > 0 && (
                <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <div>Duplicate engine numbers within this file — skipped: {preview.dupInFileRows.slice(0, 5).map((r) => r.engine_number).join(", ")}{preview.dupInFileRows.length > 5 ? "…" : ""}</div>
                </div>
              )}
              {preview.noEngineRows.length > 0 && (
                <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <div>{preview.noEngineRows.length} row(s) have no engine number and cannot be imported.</div>
                </div>
              )}
              {preview.skipped.length > 0 && (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-2 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-medium text-amber-600 dark:text-amber-400">
                      {preview.skipped.length} row(s) will NOT be imported
                    </div>
                    <Button type="button" size="sm" variant="outline" onClick={downloadSkipped}>
                      Download list
                    </Button>
                  </div>
                  <div className="max-h-48 overflow-y-auto scrollbar-thin rounded border border-glass-border/60">
                    <table className="w-full text-[11px]">
                      <thead className="bg-muted/40 sticky top-0">
                        <tr>
                          <th className="text-left p-1.5 font-medium">Frame #</th>
                          <th className="text-left p-1.5 font-medium">Model / colour</th>
                          <th className="text-left p-1.5 font-medium">Reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.skipped.map((s) => (
                          <tr key={`${s.frame}-${s.reason}`} className="border-t border-glass-border/40">
                            <td className="p-1.5 font-mono">{s.frame}</td>
                            <td className="p-1.5 text-muted-foreground">{s.model}</td>
                            <td className="p-1.5 text-muted-foreground">{s.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <label className="flex items-start gap-2 text-xs">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={ackSkipped}
                      onChange={(e) => setAckSkipped(e.target.checked)}
                    />
                    <span>I have seen the list above and want to import without these rows.</span>
                  </label>
                </div>
              )}
              {preview.okRows.length > 0 && (
                <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Ready to import {preview.okRows.length} vehicle(s).
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} type="button">Cancel</Button>
          <Button
            onClick={() => importMut.mutate()}
            disabled={
              importMut.isPending ||
              preview.okRows.length === 0 ||
              !dealerId ||
              (preview.skipped.length > 0 && !ackSkipped)
            }
            className="bg-gradient-primary text-white"
          >
            <Upload className="h-4 w-4" />
            {importMut.isPending ? "Importing…" : `Import ${preview.okRows.length || ""} vehicle${preview.okRows.length === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "success" | "warn" | "muted" }) {
  const toneClass =
    tone === "success" ? "text-emerald-600 dark:text-emerald-400" :
    tone === "warn" ? "text-amber-600 dark:text-amber-400" :
    "text-foreground";
  return (
    <div className="rounded-md bg-background p-2 border border-glass-border/60">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`text-lg font-semibold ${toneClass}`}>{value.toLocaleString()}</div>
    </div>
  );
}
