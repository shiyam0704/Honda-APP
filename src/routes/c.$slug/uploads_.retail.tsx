import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertCircle, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/app/FormFields";
import {
  createSalesRow,
  executeQuery,
  pagedSelect,
  selectMany,
  unwrap,
  updateSalesRow,
  updateVehicleUnit,
} from "@/services/database";
import { isLiveRecord, isRetailedInvoice } from "@/lib/record-status";
import { isSold } from "@/lib/stock-fields";
import { useWorkspace } from "@/hooks/use-workspace";
import { formatDate } from "@/lib/format";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { readSheetRowsByHeader, writeWorkbook } from "@/components/app/ImportExportBar";
import { ReconGroup, type ReconColumn } from "@/components/uploads/ReconGroup";
import { closeUpstreamForInvoice } from "@/lib/invoice-status";
import { cancelStageRecord } from "@/lib/stage-cancel";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ALIASES, parseRetailRows, reconcileRetail, RETAIL_KIND_LABELS,
  type ReconInvoice, type RetailDiffKind, type RetailDiffRow, type RetailFileRow,
} from "@/lib/retail-recon";

export const Route = createFileRoute("/c/$slug/uploads_/retail")({
  head: () => ({
    meta: [
      { title: "Retail Reconciliation — Smart Work Plus" },
      { name: "description", content: "Compare a monthly retail report with app invoices and apply the corrections you approve." },
      { property: "og:title", content: "Retail Reconciliation — Smart Work Plus" },
      { property: "og:description", content: "Compare a monthly retail report with app invoices and apply the corrections you approve." },
    ],
  }),
  component: RetailReconPage,
});

const ORDER: RetailDiffKind[] = ["date", "number", "missing", "extra", "cancelled"];

interface InvoiceRow {
  id: string;
  number: string | null;
  invoice_date: string | null;
  status: string | null;
  customer_name: string | null;
  vehicle_unit_id: string | null;
}

function RetailReconPage() {
  const qc = useQueryClient();
  const { currentWorkspace, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const canManage = hasPermission("sales.invoices.manage");
  const { dealers } = useLocations(wsId);

  const [dealerId, setDealerId] = useState("");
  const [rows, setRows] = useState<RetailFileRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);

  const unitsQ = useQuery({
    queryKey: ["retail-recon-units", wsId, dealerId],
    enabled: !!wsId && !!dealerId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<{ id: string; frame_number: string | null; location_id: string | null; vehicle_status: string | null }>({
          table: "vehicle_units",
          columns: "id, frame_number, location_id, vehicle_status",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "eq", column: "dealer_id", value: dealerId },
          ],
          orderBy: { column: "id", ascending: true },
          label: "retail-recon-units",
        }),
      ),
  });

  const unitByFrame = useMemo(() => {
    const m = new Map<string, { id: string; frame_number: string; location_id: string | null; vehicle_status: string | null }>();
    for (const u of unitsQ.data ?? []) {
      if (u.frame_number) m.set(u.frame_number.trim().toUpperCase(), { id: u.id, frame_number: u.frame_number, location_id: u.location_id, vehicle_status: u.vehicle_status });
    }
    return m;
  }, [unitsQ.data]);

  const unitById = useMemo(() => {
    const m = new Map<string, { frame_number: string; location_id: string | null; vehicle_status: string | null }>();
    for (const u of unitsQ.data ?? []) {
      if (u.frame_number) m.set(u.id, { frame_number: u.frame_number, location_id: u.location_id, vehicle_status: u.vehicle_status });
    }
    return m;
  }, [unitsQ.data]);

  const invoicesQ = useQuery({
    queryKey: ["retail-recon-invoices", wsId, dealerId],
    enabled: !!wsId && !!dealerId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<InvoiceRow>({
          table: "sales_invoices",
          columns: "id, number, invoice_date, status, customer_name, vehicle_unit_id",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "eq", column: "dealer_id", value: dealerId },
          ],
          orderBy: { column: "id", ascending: true },
          label: "retail-recon-invoices",
        }),
      ),
  });

  /** Insurance and registration happen after the sale — they never un-invoice a bike. */
  const stagesQ = useQuery({
    queryKey: ["retail-recon-stages", wsId, dealerId],
    enabled: !!wsId && !!dealerId,
    queryFn: async () => {
      const [ins, reg] = await Promise.all([
        selectMany<{ invoice_id: string | null; status: string | null }>({
          table: "sales_insurances",
          columns: "invoice_id, status",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
        }),
        selectMany<{ invoice_id: string | null; status: string | null }>({
          table: "sales_registrations",
          columns: "invoice_id, status",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
        }),
      ]);
      const insRows = unwrap(ins);
      const regRows = unwrap(reg);
      const pick = (rows: { invoice_id: string | null; status: string | null }[]) => {
        const set = new Set<string>();
        rows.forEach((r) => { if (r.invoice_id && isLiveRecord(r.status)) set.add(r.invoice_id); });
        return set;
      };
      return { insurance: pick(insRows), registration: pick(regRows) };
    },
  });

  /** What the file actually gave us — shown so a misread file is obvious at once. */
  const span = useMemo(() => {
    const dates = rows.map((r) => r.invoice_date).filter(Boolean).sort();
    return dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null;
  }, [rows]);

  /** Matching is by frame / invoice number only — dates never decide what is compared. */
  const appInvoices = useMemo<ReconInvoice[]>(
    () =>
      (invoicesQ.data ?? []).map((i) => ({
        id: i.id, number: i.number, invoice_date: i.invoice_date, status: i.status,
        customer_name: i.customer_name, vehicle_unit_id: i.vehicle_unit_id,
        frame_number: i.vehicle_unit_id ? unitById.get(i.vehicle_unit_id)?.frame_number ?? null : null,
        hasInsurance: stagesQ.data?.insurance.has(i.id) ?? false,
        hasRegistration: stagesQ.data?.registration.has(i.id) ?? false,
      })),
    [invoicesQ.data, stagesQ.data, unitById],
  );

  /** Units that already left stock through a live invoice must never get a second one. */
  const invoicedUnitIds = useMemo(() => {
    const set = new Set<string>();
    for (const i of invoicesQ.data ?? []) {
      if (i.vehicle_unit_id && isRetailedInvoice(i.status)) set.add(i.vehicle_unit_id);
    }
    return set;
  }, [invoicesQ.data]);

  const result = useMemo(() => {
    if (!dealerId || rows.length === 0 || !invoicesQ.isSuccess || !unitsQ.isSuccess || !stagesQ.isSuccess) return null;
    return reconcileRetail(rows, appInvoices, {
      span,
      resolveUnit: (frame) => unitByFrame.get((frame ?? "").trim().toUpperCase())?.id ?? null,
      blockCreateReason: (frame) => {
        const u = unitByFrame.get((frame ?? "").trim().toUpperCase());
        if (!u) return null;
        if (invoicedUnitIds.has(u.id)) return "This bike already has a live invoice — check the invoice number instead";
        if (isSold(u.vehicle_status)) return "This bike is already marked sold — check its existing sale first";
        return null;
      },
    });
  }, [dealerId, rows, appInvoices, unitByFrame, invoicedUnitIds, span, invoicesQ.isSuccess, unitsQ.isSuccess, stagesQ.isSuccess]);

  const loadError = invoicesQ.error ?? unitsQ.error ?? stagesQ.error;

  const grouped = useMemo(() => {
    const map = new Map<RetailDiffKind, RetailDiffRow[]>();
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
      const { rows: raw, sheetName, sheetNames } = await readSheetRowsByHeader(f, [
        ALIASES.frame_number,
        ALIASES.invoice_number,
      ]);
      if (!sheetName) {
        throw new Error(
          `No retail data found in ${f.name}. Sheets checked: ${sheetNames.join(", ") || "none"}. The file needs a Frame # or Invoice # column.`,
        );
      }
      const parsed = parseRetailRows(raw);
      setRows(parsed);
      setFileName(f.name);
      setSelected(new Set());
      toast.success(`${parsed.length} retail rows read from ${f.name} (sheet ${sheetName})`);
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
  const pickedUpdates = picked.filter((r) => r.patch && r.invoiceId);
  const pickedCreates = picked.filter((r) => r.create);
  const pickedCancels = picked.filter((r) => r.cancel && r.invoiceId);
  const cancelsWithStages = pickedCancels.filter((r) => (r.stages?.length ?? 0) > 0).length;

  const applyM = useMutation({
    mutationFn: async () => {
      for (const r of pickedUpdates) {
        unwrap(await updateSalesRow("sales_invoices", r.invoiceId!, r.patch!));
        // Invoice date is the sale date — keep the linked unit in step.
        const invoiceDate = (r.patch as { invoice_date?: string }).invoice_date;
        if (invoiceDate && r.unitId) {
          await updateVehicleUnit(r.unitId, { sold_date: invoiceDate });
        }
      }

      for (const r of pickedCreates) {
        const c = r.create!;
        const locationId = unitByFrame.get((r.frame ?? "").trim().toUpperCase())?.location_id ?? null;
        const data = unwrap(
          await createSalesRow<{ id: string }>(
            "sales_invoices",
            {
              workspace_id: wsId,
              dealer_id: dealerId,
              location_id: locationId,
              number: c.number || null,
              invoice_date: c.invoice_date,
              customer_name: c.customer_name || "—",
              vehicle_unit_id: c.unitId,
              status: "invoiced",
            },
            "id",
          ),
        );
        unwrap(
          await executeQuery((db) =>
            closeUpstreamForInvoice(db, {
              workspaceId: wsId!,
              unitId: c.unitId,
              invoiceId: data!.id,
              invoiceDate: c.invoice_date,
            }),
          ),
        );
      }

      for (const r of pickedCancels) {
        await cancelStageRecord("invoice", { id: r.invoiceId!, status: null });
      }

      return { updated: pickedUpdates.length, created: pickedCreates.length, cancelled: pickedCancels.length };
    },
    onSuccess: ({ updated, created, cancelled }) => {
      const parts: string[] = [];
      if (created) parts.push(`${created} sale${created === 1 ? "" : "s"} added`);
      if (updated) parts.push(`${updated} corrected`);
      if (cancelled) parts.push(`${cancelled} cancelled`);
      toast.success(parts.join(" · ") || "Nothing to apply");
      setSelected(new Set());
      setConfirmOpen(false);
      qc.invalidateQueries({ queryKey: ["retail-recon-invoices"] });
      qc.invalidateQueries({ queryKey: ["retail-recon-units"] });
      qc.invalidateQueries({ queryKey: ["sales_invoices"] });
      qc.invalidateQueries({ queryKey: ["vehicle_units"] });
      qc.invalidateQueries({ queryKey: ["flow-dash"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not apply the changes"),
  });

  function download() {
    if (!result) return;
    writeWorkbook(`retail-reconciliation-${fileName || "report"}.xlsx`, [{
      name: "Differences",
      rows: result.rows.map((r) => ({
        Type: RETAIL_KIND_LABELS[r.kind],
        "Invoice #": r.invoiceNumber,
        "Frame #": r.frame,
        Customer: r.customer,
        "In file": r.fileValue,
        "In app": r.appValue,
        "After sale": (r.stages ?? []).join(" + "),
        Note: r.note ?? "",
      })),
    }]);
  }

  const columns: ReconColumn<RetailDiffRow>[] = [
    { key: "inv", header: "Invoice #", cell: (r) => <span className="font-mono text-xs">{r.invoiceNumber}</span> },
    { key: "frame", header: "Frame #", cell: (r) => <span className="font-mono text-xs">{r.frame}</span> },
    { key: "cust", header: "Customer", cell: (r) => r.customer },
    { key: "file", header: "In file", cell: (r) => (/^\d{4}-\d{2}-\d{2}$/.test(r.fileValue) ? formatDate(r.fileValue) : r.fileValue) },
    { key: "app", header: "In app", cell: (r) => (/^\d{4}-\d{2}-\d{2}$/.test(r.appValue) ? formatDate(r.appValue) : r.appValue) },
    {
      key: "stages",
      header: "After sale",
      cell: (r) => (r.stages?.length ? <span className="text-xs">{r.stages.join(" + ")}</span> : <span className="text-xs text-muted-foreground">—</span>),
    },
  ];

  if (!canManage) {
    return (
      <div>
        <PageHeader title="Retail Reconciliation" subtitle="Compare a retail report with app invoices" />
        <div className="p-4 sm:p-6">
          <EmptyState icon={FileSpreadsheet} title="No access" description="You don't have permission to reconcile retails." />
        </div>
      </div>
    );
  }

  const selectedCount = selected.size;

  return (
    <div>
      <PageHeader title="Retail Reconciliation" subtitle="Compare a retail report with app invoices" />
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
            <label className="text-sm font-medium">Retail report</label>
            <Input
              type="file"
              accept=".xlsx,.xls,.csv"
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
            {result.fileCount} rows in file
            {span ? ` (${formatDate(span.from)} → ${formatDate(span.to)})` : ""} · {result.appCount} live invoices in app ·{" "}
            {result.matched} matched · {result.unchanged} already correct · {result.rows.length}{" "}
            difference{result.rows.length === 1 ? "" : "s"}
          </div>
        )}

        {(invoicesQ.isLoading || unitsQ.isLoading || stagesQ.isLoading || parsing) && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        )}

        {loadError && (
          <EmptyState
            icon={AlertCircle}
            title="Could not load app sales"
            description={loadError instanceof Error ? loadError.message : "Please try again."}
          />
        )}

        {result && result.rows.length === 0 && (
          <EmptyState icon={FileSpreadsheet} title="No differences" description="The retail report matches app invoices for this dealer." />
        )}

        {ORDER.map((kind) => (
          <ReconGroup
            key={kind}
            title={RETAIL_KIND_LABELS[kind]}
            rows={grouped.get(kind) ?? []}
            columns={columns}
            selected={selected}
            onToggle={toggle}
            onToggleAll={toggleAll}
            tone={kind === "missing" || kind === "extra" ? "warning" : "default"}
          />
        ))}

        {!result && !parsing && (
          <EmptyState
            icon={FileSpreadsheet}
            title="Upload a retail report"
            description="Pick a dealer, then upload the monthly retail export to see missing invoices, date and number differences."
          />
        )}

        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Apply these sales corrections?</AlertDialogTitle>
              <AlertDialogDescription>
                {pickedCreates.length > 0 && <>{pickedCreates.length} sale{pickedCreates.length === 1 ? "" : "s"} will be added and the bikes marked sold. </>}
                {pickedUpdates.length > 0 && <>{pickedUpdates.length} sale{pickedUpdates.length === 1 ? "" : "s"} will be corrected. </>}
                {pickedCancels.length > 0 && <>{pickedCancels.length} sale{pickedCancels.length === 1 ? "" : "s"} not in the file will be cancelled and their bikes released. </>}
                {cancelsWithStages > 0 && <><strong>{cancelsWithStages}</strong> of them already have insurance or registration, which will be cancelled too. </>}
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
