import { ymd } from "@/lib/dashboard";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RefreshCw, FileSpreadsheet, AlertCircle, CheckCircle2 } from "lucide-react";
import {
  batchUpdateVehicleUnits,
  createPurchaseDoc,
  createVehicleUnitsBatch,
  getAuthUser,
  insertMany,
  listColours,
  listEmployees,
  listProducts,
  pagedSelect,
  unwrap,
  updatePurchaseDoc,
} from "@/services/database";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { generateNumber } from "@/lib/purchases";
import { parseSupplierFile, type SupplierRow } from "@/lib/supplier-import";
import {
  buildUnitRow, diffStockFile, isTransitRow, normName, type ExistingUnit,
} from "@/lib/stock-sync";
import {
  buildColourLookup, buildProductLookup, PRODUCT_MATCH_SELECT,
  type CatalogColour, type CatalogProduct,
} from "@/lib/product-match";


const TRANSIT_OPTION = "__in_transit__";

type ProductRow = CatalogProduct;

export function StockSyncDialog({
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
  const [parsing, setParsing] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  const forceTransit = branchId === TRANSIT_OPTION;
  const branchUuid = forceTransit || !branchId ? null : branchId;
  const branches = dealerId ? branchesByDealer.get(dealerId) ?? [] : [];

  const productsQ = useQuery({
    queryKey: ["stock-sync-products", workspaceId],
    enabled: !!workspaceId && open,
    queryFn: async () => {
      const data = unwrap(
        await listProducts(workspaceId!, {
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
    queryKey: ["stock-sync-colours", workspaceId],
    enabled: !!workspaceId && open,
    queryFn: async () => unwrap(await listColours<CatalogColour>(workspaceId!, { columns: "id, name" })),
  });

  // The colour written on each unit comes from the file, never from the product row.
  const resolveColour = useMemo(() => buildColourLookup(coloursQ.data ?? []), [coloursQ.data]);


  const employeesQ = useQuery({
    queryKey: ["stock-sync-employees", workspaceId],
    enabled: !!workspaceId && open,
    queryFn: async () => {
      const res = await listEmployees<{ id: string; name: string }>(workspaceId!, {
        activeOnly: true,
        columns: "id, name",
      });
      return res.data ?? [];
    },
  });

  const employeeMap = useMemo(() => {
    const m = new Map<string, string>();
    (employeesQ.data ?? []).forEach((e) => m.set(normName(e.name), e.id));
    return m;
  }, [employeesQ.data]);

  const locationMap = useMemo(() => {
    const m = new Map<string, string>();
    (branchesByDealer.get(dealerId) ?? []).forEach((b) => {
      m.set(normName(b.name), b.id);
      if (b.code) m.set(normName(b.code), b.id);
    });
    return m;
  }, [branchesByDealer, dealerId]);

  const locationNames = useMemo(() => {
    const m = new Map<string, string>();
    dealers.forEach((d) => {
      m.set(d.id, d.name);
      (branchesByDealer.get(d.id) ?? []).forEach((b) => m.set(b.id, b.name));
    });
    return m;
  }, [dealers, branchesByDealer]);

  const existingQ = useQuery({
    queryKey: ["stock-sync-units", workspaceId, dealerId],
    enabled: !!workspaceId && !!dealerId && open,
    queryFn: async () => {
      const data = unwrap(
        await pagedSelect<Record<string, unknown>>({
          table: "vehicle_units",
          columns:
            "id, frame_number, engine_number, location_id, dealer_id, vehicle_status, booking_date, booking_status, exe_name, exe_employee_id, customer_name, sub_status, sold_date, mrn_date, dispatch_date, manufacturing_date, hmsi_load_ref, received_date, fitting_status, physical_status",
          filters: [
            { op: "eq", column: "workspace_id", value: workspaceId! },
            { op: "eq", column: "dealer_id", value: dealerId },
          ],
          orderBy: { column: "id", ascending: true },
          label: "stock-sync-units",
        }),
      );
      return data as unknown as ExistingUnit[];
    },
  });

  const diff = useMemo(() => {
    if (rows.length === 0) return null;
    return diffStockFile(rows, existingQ.data ?? [], {
      forceTransit,
      branchUuid,
      locationNames,
      resolveProduct,
      resolveLocation: (text) => locationMap.get(normName(text)) ?? null,
      resolveEmployee: (name) => employeeMap.get(normName(name)) ?? null,
    });
  }, [rows, existingQ.data, forceTransit, branchUuid, locationNames, resolveProduct, locationMap, employeeMap]);

  async function handleFile(f: File) {
    setFile(f);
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

  const applyMut = useMutation({
    mutationFn: async () => {
      if (!workspaceId) throw new Error("No workspace");
      if (!dealerId) throw new Error("Select a dealer");
      if (!diff) throw new Error("Nothing to sync");
      if (diff.created.length === 0 && diff.updated.length === 0) throw new Error("No changes to apply");

      let purchaseId: string | null = null;
      let number: string | null = null;

      if (diff.created.length > 0) {
        number = await generateNumber(workspaceId, dealerId, "purchase");
        const user = (await getAuthUser()).data;
        const dateIso = ymd(new Date());

        const pIns = unwrap(
          await createPurchaseDoc("purchases", {
            workspace_id: workspaceId,
            dealer_id: dealerId,
            location_id: branchUuid,
            number,
            reference: number,
            supplier: "HMSI",
            date: dateIso,
            status: "draft",
            notes: `Stock sync from file: ${file?.name ?? ""}`,
            created_by: user?.id,
          }),
        );
        if (!pIns?.id) throw new Error("Failed to create purchase");
        purchaseId = pIns.id;

        // Aggregate purchase items per product so stock posting stays correct.
        const agg = new Map<string, { product: ProductRow; qty: number }>();
        for (const r of diff.created) {
          const p = resolveProduct(r)!;
          const cur = agg.get(p.id) ?? { product: p, qty: 0 };
          cur.qty += 1;
          agg.set(p.id, cur);
        }
        const itemRows = Array.from(agg.values()).map((v) => ({
          purchase_id: purchaseId,
          workspace_id: workspaceId,
          product_id: v.product.id,
          vehicle_model_id: v.product.vehicle_model_id,
          vehicle_variant_id: v.product.vehicle_variant_id,
          colour_id: v.product.colour_id,
          quantity: v.qty,
        }));
        if (itemRows.length > 0) {
          unwrap(await insertMany({ table: "purchase_items", rows: itemRows }));
        }

        const unitRows = diff.created.map((r) => {
          const flagged = isTransitRow(r, forceTransit);
          const mappedLoc = !flagged && r.location_text ? locationMap.get(normName(r.location_text)) ?? null : null;
          const locationId = flagged ? null : mappedLoc ?? branchUuid;
          return buildUnitRow(r, {
            workspaceId,
            dealerId,
            purchaseId,
            product: resolveProduct(r)!,
            // Without a branch the unit is still on the road.
            transit: flagged || locationId == null,
            locationId,
            exeEmployeeId: r.exe_name ? employeeMap.get(normName(r.exe_name)) ?? null : null,
            colourId: resolveColour(r.colour_name),

          });
        });

        unwrap(await createVehicleUnitsBatch(unitRows, 200));

        unwrap(
          await updatePurchaseDoc("purchases", purchaseId, {
            status: "received",
            received_at: new Date().toISOString(),
          }),
        );
      }

      if (diff.updated.length > 0) {
        const nowIso = new Date().toISOString();
        await batchUpdateVehicleUnits(
          diff.updated.map((u) => ({
            id: u.unit.id,
            patch: { ...u.patch, updated_at: nowIso },
          })),
          workspaceId,
        );
      }

      return { created: diff.created.length, updated: diff.updated.length, number };
    },
    onSuccess: (res) => {
      toast.success(
        `Sync applied — ${res.created} new unit(s)${res.number ? ` in ${res.number}` : ""}, ${res.updated} updated`,
      );
      qc.invalidateQueries({ queryKey: ["purchases"] });
      qc.invalidateQueries({ queryKey: ["vehicle_units"] });
      qc.invalidateQueries({ queryKey: ["stocks"] });
      qc.invalidateQueries({ queryKey: ["stock_ledger"] });
      qc.invalidateQueries({ queryKey: ["stock-sync-units"] });
      qc.invalidateQueries({ queryKey: ["dashboard-counts", workspaceId] });
      onOpenChange(false);
      setFile(null);
      setRows([]);
      setExpanded(null);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Sync failed"),
  });

  const toggle = (k: string) => setExpanded((cur) => (cur === k ? null : k));
  const applicable = (diff?.created.length ?? 0) + (diff?.updated.length ?? 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto scrollbar-thin">
        <DialogHeader>
          <DialogTitle>Sync Stock File</DialogTitle>
          <DialogDescription>
            Upload today's opening-stock file. Units are matched by frame number — new frames are added,
            existing ones are updated where the file differs. Nothing is written until you apply.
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
              >
                <option value="">—</option>
                {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Fallback branch (when LOCATION doesn't match)</label>
              <select
                className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                disabled={!dealerId}
              >
                <option value="">— no branch: keep In Transit —</option>
                <option value={TRANSIT_OPTION}>Force everything In Transit</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{locationLabel(b)}</option>)}
              </select>
            </div>
          </div>

          <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-glass-border rounded-lg p-6 cursor-pointer hover:bg-muted/30 transition">
            <FileSpreadsheet className="h-8 w-8 text-muted-foreground" />
            <div className="text-sm font-medium">{file ? file.name : "Click to choose file (.csv / .xlsx)"}</div>
            <div className="text-xs text-muted-foreground">Opening-stock export — frame number is the key</div>
            <input
              type="file"
              accept=".csv,.tsv,.txt,.xlsx,.xls"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
            />
          </label>

          {parsing && <div className="text-sm text-muted-foreground">Parsing…</div>}
          {rows.length > 0 && !dealerId && (
            <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
              <AlertCircle className="h-3.5 w-3.5" /> Select a dealer to compare against existing stock.
            </div>
          )}

          {diff && dealerId && (
            <div className="rounded-lg border border-glass-border p-3 space-y-3 bg-muted/20">
              <div className="text-sm font-medium">Change review</div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <Stat label="Rows in file" value={rows.length} />
                <Stat label="New units" value={diff.created.length} tone={diff.created.length ? "success" : "muted"} onClick={() => toggle("created")} />
                <Stat label="Changed" value={diff.updated.length} tone={diff.updated.length ? "success" : "muted"} onClick={() => toggle("updated")} />
                <Stat label="Unchanged" value={diff.unchanged} />
                <Stat label="Problem rows" value={diff.problems.length} tone={diff.problems.length ? "warn" : "muted"} onClick={() => toggle("problems")} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <Stat label="In transit" value={diff.inTransit} tone={diff.inTransit ? "warn" : "muted"} />
                <Stat label="In app, not in file" value={diff.missing.length} tone="muted" onClick={() => toggle("missing")} />
              </div>

              {expanded === "created" && (
                <List title="New units to add">
                  {diff.created.slice(0, 200).map((r) => (
                    <li key={r.frame_number}>{r.frame_number} · {r.model_name || r.product_name} · {r.colour_name}</li>
                  ))}
                </List>
              )}
              {expanded === "updated" && (
                <List title="Units to update">
                  {diff.updated.slice(0, 200).map((u) => (
                    <li key={u.unit.id}>
                      <span className="font-medium text-foreground">{u.unit.frame_number}</span>
                      {u.changes.map((c) => (
                        <span key={c.field} className="block pl-3">{c.field}: {c.from} → {c.to}</span>
                      ))}
                    </li>
                  ))}
                </List>
              )}
              {expanded === "problems" && (
                <List title="Rows that cannot be applied">
                  {diff.problems.slice(0, 200).map((p, i) => (
                    <li key={`${p.row.frame_number}-${i}`}>{p.row.frame_number || "(no frame)"} — {p.reason}</li>
                  ))}
                </List>
              )}
              {expanded === "missing" && (
                <List title="In the app but not in this file (information only — nothing is removed)">
                  {diff.missing.slice(0, 200).map((u) => (
                    <li key={u.id}>{u.frame_number} · {u.vehicle_status ?? "—"}</li>
                  ))}
                </List>
              )}

              {applicable > 0 ? (
                <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {diff.created.length} new and {diff.updated.length} changed unit(s) ready to apply.
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">Nothing to apply — the app already matches this file.</div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} type="button">Cancel</Button>
          <Button
            onClick={() => applyMut.mutate()}
            disabled={applyMut.isPending || applicable === 0 || !dealerId}
            className="bg-gradient-primary text-white"
          >
            <RefreshCw className="h-4 w-4" />
            {applyMut.isPending ? "Applying…" : `Apply ${applicable || ""} change${applicable === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function List({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-glass-border/60 bg-background p-2">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1">{title}</div>
      <ul className="text-xs text-muted-foreground space-y-1 max-h-56 overflow-y-auto scrollbar-thin">{children}</ul>
    </div>
  );
}

function Stat({ label, value, tone, onClick }: { label: string; value: number; tone?: "success" | "warn" | "muted"; onClick?: () => void }) {
  const toneClass =
    tone === "success" ? "text-emerald-600 dark:text-emerald-400" :
    tone === "warn" ? "text-amber-600 dark:text-amber-400" :
    "text-foreground";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick || value === 0}
      className="rounded-md bg-background p-2 border border-glass-border/60 text-left disabled:cursor-default enabled:hover:border-primary/50 transition"
    >
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`text-lg font-semibold ${toneClass}`}>{value.toLocaleString()}</div>
    </button>
  );
}
