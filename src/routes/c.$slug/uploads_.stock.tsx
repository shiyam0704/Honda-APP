import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SelectField } from "@/components/app/FormFields";
import {
  batchUpdateVehicleUnits,
  importSupplierVehicleUnitsRpc,
  listColours,
  listProducts,
  pagedSelect,
  unwrap,
} from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { parseSupplierFile, type SupplierRow } from "@/lib/supplier-import";
import { normKey, normName, isTransitRow, buildUnitRow } from "@/lib/stock-sync";
import { generateNumber } from "@/lib/purchases";
import { buildColourLookup } from "@/lib/product-match";
import { normalizeOperationalLocation, useOperationalLocations } from "@/lib/operational-locations";
import { isSold, isAllocated } from "@/lib/stock-fields";
import { isLiveRecord } from "@/lib/record-status";
import { writeWorkbook } from "@/components/app/ImportExportBar";
import { ReconGroup, type ReconColumn } from "@/components/uploads/ReconGroup";
import {
  reconcileStock, stockImportIdentifierIssues, STOCK_KIND_LABELS, type ReconUnit, type StockDiffKind, type StockDiffRow,
} from "@/lib/stock-recon";

export const Route = createFileRoute("/c/$slug/uploads_/stock")({
  head: () => ({
    meta: [
      { title: "Stock Reconciliation — Smart Work Plus" },
      { name: "description", content: "Compare an HMSI opening stock file with app stock and apply the differences you approve." },
      { property: "og:title", content: "Stock Reconciliation — Smart Work Plus" },
      { property: "og:description", content: "Compare an HMSI opening stock file with app stock and apply the differences you approve." },
    ],
  }),
  component: StockReconPage,
});

const ORDER: StockDiffKind[] = ["missing", "status", "branch", "spot", "colour", "mfg", "dispatch", "load", "extra", "committed"];

interface ProductRow {
  id: string;
  name: string;
  sku: string;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
}

function applyErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return "Could not apply the stock changes. Refresh the preview and try again.";
}

function StockReconPage() {
  const qc = useQueryClient();
  const { currentWorkspace, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const canManage = hasPermission("purchases.data.manage") || hasPermission("purchases.transit.upload");
  const { dealers, all, byId } = useLocations(wsId, { unscoped: false });

  const [dealerId, setDealerId] = useState("");
  const [rows, setRows] = useState<SupplierRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);

  const unitsQ = useQuery({
    queryKey: ["stock-recon-units", wsId, dealerId],
    enabled: !!wsId && !!dealerId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<ReconUnit>({
          table: "vehicle_units",
          columns:
            "id, frame_number, engine_number, model_name, model_variant, colour_name, colour_id, manufacturing_date, dispatch_date, location_id, inventory_location, vehicle_status, physical_status, received_date, hmsi_load_ref",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "eq", column: "dealer_id", value: dealerId },
          ],
          orderBy: { column: "id", ascending: true },
          label: "stock-recon-units",
        }),
      ),
  });

  const committedQ = useQuery({
    queryKey: ["stock-recon-committed", wsId, dealerId],
    enabled: !!wsId && !!dealerId,
    queryFn: async () => {
      const [alloc, inv] = await Promise.all([
        pagedSelect<{ vehicle_unit_id: string | null; status: string | null }>({
          table: "sales_allocations",
          columns: "id, vehicle_unit_id, status",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "stock-recon-allocations",
        }),
        pagedSelect<{ vehicle_unit_id: string | null; status: string | null }>({
          table: "sales_invoices",
          columns: "id, vehicle_unit_id, status",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "stock-recon-invoices",
        }),
      ]);
      const allocated = new Set<string>();
      const invoiced = new Set<string>();
      (alloc.data ?? []).forEach((a) => { if (a.vehicle_unit_id && isLiveRecord(a.status)) allocated.add(a.vehicle_unit_id); });
      (inv.data ?? []).forEach((i) => { if (i.vehicle_unit_id && isLiveRecord(i.status)) invoiced.add(i.vehicle_unit_id); });
      return { allocated, invoiced };
    },
  });

  const branches = useMemo(
    () => all.filter((l) => l.kind === "branch" && l.parent_id === dealerId),
    [all, dealerId],
  );

  const coloursQ = useQuery({
    queryKey: ["stock-recon-colours", wsId],
    enabled: !!wsId,
    queryFn: async () => unwrap(await listColours<{ id: string; name: string }>(wsId!, { columns: "id, name" })),
  });

  const resolveColour = useMemo(
    () => buildColourLookup(coloursQ.data ?? []),
    [coloursQ.data],
  );

  const productsQ = useQuery({
    queryKey: ["stock-recon-products", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await listProducts<ProductRow>(wsId!, {
          activeOnly: true,
          columns: "id, name, sku, vehicle_model_id, vehicle_variant_id, colour_id",
        }),
      ),
  });


  const productMap = useMemo(() => {
    const m = new Map<string, ProductRow>();
    (productsQ.data ?? []).forEach((p) => {
      if (p.sku) m.set(p.sku.trim().toLowerCase(), p);
      if (p.name) m.set(p.name.trim().toLowerCase(), p);
    });
    return m;
  }, [productsQ.data]);

  const branchByName = useMemo(() => {
    const byName = new Map<string, string>();
    branches.forEach((b) => {
      byName.set(normName(b.name), b.id);
      if (b.code) byName.set(normName(b.code), b.id);
    });
    return byName;
  }, [branches]);

  const opLocsQ = useOperationalLocations(wsId);

  /** Managed spot names, matched loosely ("TESTDRIVE" = "Test Drive", "DAMAGE" = "PDI Damage"). */
  const spotByName = useMemo(() => {
    const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const m = new Map<string, string>();
    (opLocsQ.data ?? []).forEach((s) => {
      if (!s.active) return;
      const canonical = normalizeOperationalLocation(s.name);
      if (!canonical) return;
      m.set(squash(s.name), canonical);
      m.set(squash(s.name.replace(/^pdi\s+/i, "")), canonical);
    });
    return m;
  }, [opLocsQ.data]);

  const resolveSpot = (text: string) =>
    spotByName.get(text.toLowerCase().replace(/[^a-z0-9]/g, "")) ?? normalizeOperationalLocation(text);

  const findProduct = (r: SupplierRow) =>
    productMap.get((r.product_name || "").trim().toLowerCase()) ?? null;

  const identifierIssues = useMemo(
    () => stockImportIdentifierIssues(rows, unitsQ.data ?? []),
    [rows, unitsQ.data],
  );

  const result = useMemo(() => {
    const committed = committedQ.data;
    if (!dealerId || rows.length === 0) return null;
    return reconcileStock(rows, unitsQ.data ?? [], {
      resolveLocation: (text) => branchByName.get(normName(text)) ?? null,
      locationLabel: (id) => {
        const l = id ? byId.get(id) : null;
        return l ? locationLabel(l) : "—";
      },
      committedReason: (u) => {
        if (isSold(u.vehicle_status)) return "Sold";
        if (committed?.invoiced.has(u.id)) return "Invoiced";
        if (committed?.allocated.has(u.id) || isAllocated(u.vehicle_status)) return "Allocated to a customer";
        return null;
      },
      resolveColour: (name) => resolveColour(name),
      resolveSpot: (text) => resolveSpot(text),
      hasLiveInvoice: (u) => !!committed?.invoiced.has(u.id),
      createBlockedReason: (r) => {
        if (!r.frame_number?.trim()) return "No frame number in the file";
        const identifierIssue = identifierIssues.get(normKey(r.frame_number));
        if (identifierIssue) return identifierIssue;
        const p = productMap.get((r.product_name || "").trim().toLowerCase());
        if (!p) return `Product "${r.product_name || "—"}" is not in the app yet`;
        if (!p.vehicle_model_id || !p.vehicle_variant_id || !p.colour_id) {
          return "Product is missing its model / variant / colour link";
        }
        if (!isTransitRow(r, false) && r.location_text && !branchByName.has(normName(r.location_text))) {
          return `Branch "${r.location_text}" not matched`;
        }
        return null;
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dealerId, rows, branchByName, spotByName, unitsQ.data, committedQ.data, byId, productMap, identifierIssues, resolveColour]);


  const grouped = useMemo(() => {
    const map = new Map<StockDiffKind, StockDiffRow[]>();
    (result?.rows ?? []).forEach((r) => {
      const arr = map.get(r.kind) ?? [];
      arr.push(r);
      map.set(r.kind, arr);
    });
    return map;
  }, [result]);

  const toggle = (key: string) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const toggleAll = (keys: string[], on: boolean) => setSelected((prev) => {
    const next = new Set(prev);
    keys.forEach((k) => (on ? next.add(k) : next.delete(k)));
    return next;
  });

  async function onFile(f: File | null) {
    if (!f) return;
    setParsing(true);
    try {
      const parsed = await parseSupplierFile(f);
      setRows(parsed.rows);
      setFileName(f.name);
      setSelected(new Set());
      toast.success(`${parsed.rows.length} rows read from ${f.name}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read the file");
    } finally {
      setParsing(false);
    }
  }

  const picked = useMemo(
    () => (result?.rows ?? []).filter((r) => r.applyable && selected.has(r.key)),
    [result, selected],
  );
  const pickedUpdates = picked.filter((r) => r.patch && r.unitId);
  const pickedCreates = picked.filter((r) => r.create);

  const applyM = useMutation({
    mutationFn: async () => {
      if (pickedUpdates.length > 0) {
        await batchUpdateVehicleUnits(
          pickedUpdates.map((r) => ({ id: r.unitId!, patch: r.patch! })),
        );
      }

      let created = 0;
      if (pickedCreates.length && wsId && dealerId) {
        const fileRows = pickedCreates.flatMap((r) => r.create ? [r.create] : []);
        const number = await generateNumber(wsId, dealerId, "purchase");

        const agg = new Map<string, { product: ProductRow; qty: number }>();
        for (const fr of fileRows) {
          const p = findProduct(fr);
          if (!p) throw new Error(`Product link missing for ${fr.frame_number}`);
          const k = [p.id, p.vehicle_model_id ?? "", p.vehicle_variant_id ?? "", p.colour_id ?? ""].join("|");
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

        const unitRows = fileRows.map((fr) => {
          const p = findProduct(fr);
          if (!p) throw new Error(`Product link missing for ${fr.frame_number}`);
          const transit = isTransitRow(fr, false);
          const locationId = transit
            ? null
            : (fr.location_text ? branchByName.get(normName(fr.location_text)) ?? null : null);
          return buildUnitRow(fr, {
            workspaceId: wsId,
            dealerId,
            purchaseId: null,
            product: p,
            transit: transit || locationId == null,
            locationId,
            exeEmployeeId: null,
          });
        });

        unwrap(
          await importSupplierVehicleUnitsRpc({
            _workspace_id: wsId,
            _dealer_id: dealerId,
            _location_id: null,
            _number: number,
            _supplier: "HMSI",
            _file_name: fileName || "stock reconciliation",
            _items: itemRows,
            _units: unitRows,
          }),
        );
        created = unitRows.length;
      }

      return { updated: pickedUpdates.length, created };
    },
    onSuccess: ({ updated, created }) => {
      const parts: string[] = [];
      if (created) parts.push(`${created} unit${created === 1 ? "" : "s"} added`);
      if (updated) parts.push(`${updated} unit${updated === 1 ? "" : "s"} updated`);
      toast.success(parts.join(" · ") || "Nothing to apply");
      setSelected(new Set());
      setConfirmOpen(false);
      qc.invalidateQueries({ queryKey: ["stock-recon-units"] });
      qc.invalidateQueries({ queryKey: ["vehicle_units-stock"] });
      qc.invalidateQueries({ queryKey: ["vehicle_units"] });
      qc.invalidateQueries({ queryKey: ["stocks"] });
      qc.invalidateQueries({ queryKey: ["flow-dash"] });
    },
    onError: (e) => toast.error(applyErrorMessage(e)),
  });

  function download() {
    if (!result) return;
    writeWorkbook(`stock-reconciliation-${fileName || "report"}.xlsx`, [{
      name: "Differences",
      rows: result.rows.map((r) => ({
        Type: STOCK_KIND_LABELS[r.kind],
        "Frame #": r.frame,
        Model: r.model,
        "In file": r.fileValue,
        "In app": r.appValue,
        Note: r.note ?? "",
      })),
    }]);
  }

  const columns: ReconColumn<StockDiffRow>[] = [
    { key: "frame", header: "Frame #", cell: (r) => <span className="font-mono text-xs">{r.frame}</span> },
    { key: "model", header: "Model", cell: (r) => r.model },
    { key: "file", header: "In file", cell: (r) => r.fileValue },
    { key: "app", header: "In app", cell: (r) => r.appValue },
  ];

  if (!canManage) {
    return (
      <div>
        <PageHeader title="Stock Reconciliation" subtitle="Compare an HMSI stock file with app stock" />
        <div className="p-4 sm:p-6">
          <EmptyState icon={FileSpreadsheet} title="No access" description="You don't have permission to reconcile stock." />
        </div>
      </div>
    );
  }

  const selectedCount = selected.size;

  return (
    <div>
      <PageHeader title="Stock Reconciliation" subtitle="Compare an HMSI stock file with app stock" />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="glass rounded-2xl shadow-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
          <SelectField
            label="Dealer"
            value={dealerId}
            onChange={(v) => { setDealerId(v); setSelected(new Set()); }}
            options={dealers.map((d) => ({ value: d.id, label: locationLabel(d) }))}
            allowEmpty
          />
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Opening stock file</label>
            <Input
              type="file"
              accept=".xlsx,.xls,.csv,.txt"
              disabled={!dealerId || parsing}
              onChange={(e) => onFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={download} disabled={!result}>
              <Download className="h-4 w-4 mr-1" /> Report
            </Button>
            <Button onClick={() => setConfirmOpen(true)} disabled={selectedCount === 0 || applyM.isPending}>
              {applyM.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Upload className="h-4 w-4 mr-1" />}
              Apply {selectedCount > 0 ? `(${selectedCount})` : ""}
            </Button>
          </div>
        </div>

        {result && (
          <div className="text-sm text-muted-foreground">
            {result.fileCount} frames in file · {result.appCount} units in app · {result.matched} matched ·{" "}
            {result.unchanged} already correct · {result.rows.length} difference{result.rows.length === 1 ? "" : "s"}
          </div>
        )}

        {(unitsQ.isLoading || parsing) && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        )}

        {result && result.rows.length === 0 && (
          <EmptyState icon={FileSpreadsheet} title="No differences" description="The file matches app stock for this dealer." />
        )}

        {ORDER.map((kind) => (
          <ReconGroup
            key={kind}
            title={STOCK_KIND_LABELS[kind]}
            rows={grouped.get(kind) ?? []}
            columns={columns}
            selected={selected}
            onToggle={toggle}
            onToggleAll={toggleAll}
            tone={kind === "extra" ? "warning" : "default"}
          />
        ))}

        {!result && !parsing && (
          <EmptyState
            icon={FileSpreadsheet}
            title="Upload a stock file"
            description="Pick a dealer, then upload the HMSI opening stock export to see branch, status and missing-frame differences."
          />
        )}

        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Apply these stock corrections?</AlertDialogTitle>
              <AlertDialogDescription>
                {pickedCreates.length > 0 && <>{pickedCreates.length} bike{pickedCreates.length === 1 ? "" : "s"} will be added to stock. </>}
                {pickedUpdates.length > 0 && <>{pickedUpdates.length} bike{pickedUpdates.length === 1 ? "" : "s"} will be corrected. </>}
                Nothing else changes.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={applyM.isPending}>Back</AlertDialogCancel>
              <AlertDialogAction onClick={(e) => { e.preventDefault(); applyM.mutate(); }} disabled={applyM.isPending}>
                {applyM.isPending ? "Applying…" : "Apply"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
