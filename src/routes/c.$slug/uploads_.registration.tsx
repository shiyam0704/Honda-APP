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
  unwrap,
  updateSalesRow,
} from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { formatDate } from "@/lib/format";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { readAllSheetRowsByHeader, writeWorkbook } from "@/components/app/ImportExportBar";
import { ReconGroup, type ReconColumn } from "@/components/uploads/ReconGroup";
import { capRegistrationStatus, insuredInvoiceIds } from "@/lib/registration-insurance";
import { normalizeRegistrationStatus } from "@/lib/registration-status";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  REG_ALIASES, REG_KIND_LABELS, parseRegistrationRows, reconcileRegistrations,
  type RegDiffKind, type RegDiffRow, type RegistrationFileRow, type RegRecord, type RegSale,
} from "@/lib/registration-recon";

export const Route = createFileRoute("/c/$slug/uploads_/registration")({
  head: () => ({
    meta: [
      { title: "Registration Reconciliation — Smart Work Plus" },
      { name: "description", content: "Compare the RTO report with app registration records and apply the corrections you approve." },
      { property: "og:title", content: "Registration Reconciliation — Smart Work Plus" },
      { property: "og:description", content: "Compare the RTO report with app registration records and apply the corrections you approve." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RegistrationReconPage,
});

const ORDER: RegDiffKind[] = ["missing", "pending", "nowreg", "regno", "date", "rto", "nomatch", "extra"];

interface InvoiceRow {
  id: string; number: string | null; status: string | null; invoice_date: string | null;
  customer_name: string | null; customer_id: string | null;
  dealer_id: string | null; location_id: string | null; vehicle_unit_id: string | null;
  booked_by_employee_id: string | null;
}

const isYmd = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

function RegistrationReconPage() {
  const qc = useQueryClient();
  const { currentWorkspace, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const canManage = hasPermission("sales.registrations.manage");
  const { dealers } = useLocations(wsId);

  const [dealerId, setDealerId] = useState("");
  const [rows, setRows] = useState<RegistrationFileRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);

  const unitsQ = useQuery({
    queryKey: ["reg-recon-units", wsId, dealerId],
    enabled: !!wsId && !!dealerId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<{ id: string; frame_number: string | null; engine_number: string | null }>({
          table: "vehicle_units",
          columns: "id, frame_number, engine_number",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "eq", column: "dealer_id", value: dealerId },
          ],
          orderBy: { column: "id", ascending: true },
          label: "reg-recon-units",
        }),
      ),
  });

  const invoicesQ = useQuery({
    queryKey: ["reg-recon-invoices", wsId, dealerId],
    enabled: !!wsId && !!dealerId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<InvoiceRow>({
          table: "sales_invoices",
          columns:
            "id, number, status, invoice_date, customer_name, customer_id, dealer_id, location_id, vehicle_unit_id, booked_by_employee_id",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "eq", column: "dealer_id", value: dealerId },
          ],
          orderBy: { column: "id", ascending: true },
          label: "reg-recon-invoices",
        }),
      ),
  });

  const regsQ = useQuery({
    queryKey: ["reg-recon-regs", wsId, dealerId],
    enabled: !!wsId && !!dealerId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<RegRecord>({
          table: "sales_registrations",
          columns:
            "id, invoice_id, vehicle_unit_id, permanent_reg_no, registration_date, rto_office, status, customer_name, chassis_no",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "eq", column: "dealer_id", value: dealerId },
          ],
          orderBy: { column: "id", ascending: true },
          label: "reg-recon-regs",
        }),
      ),
  });

  const unitById = useMemo(() => new Map((unitsQ.data ?? []).map((u) => [u.id, u] as const)), [unitsQ.data]);
  const invById = useMemo(() => new Map((invoicesQ.data ?? []).map((i) => [i.id, i] as const)), [invoicesQ.data]);

  const sales = useMemo<RegSale[]>(() => (invoicesQ.data ?? []).map((i) => ({
    id: i.id, number: i.number, status: i.status, invoice_date: i.invoice_date, customer_name: i.customer_name,
    frame_number: i.vehicle_unit_id ? unitById.get(i.vehicle_unit_id)?.frame_number ?? null : null,
  })), [invoicesQ.data, unitById]);

  const span = useMemo(() => {
    const d = rows.map((r) => r.registration_date).filter(Boolean).sort();
    return d.length ? { from: d[0], to: d[d.length - 1] } : null;
  }, [rows]);

  const result = useMemo(() => {
    if (!dealerId || !rows.length || !invoicesQ.isSuccess || !unitsQ.isSuccess || !regsQ.isSuccess) return null;
    return reconcileRegistrations(rows, sales, regsQ.data ?? [], { span });
  }, [dealerId, rows, sales, regsQ.data, span, invoicesQ.isSuccess, unitsQ.isSuccess, regsQ.isSuccess]);

  const loadError = invoicesQ.error ?? unitsQ.error ?? regsQ.error;

  const grouped = useMemo(() => {
    const m = new Map<RegDiffKind, RegDiffRow[]>();
    (result?.rows ?? []).forEach((r) => m.set(r.kind, [...(m.get(r.kind) ?? []), r]));
    return m;
  }, [result]);

  const toggle = (key: string) => setSelected((p) => { const n = new Set(p); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const toggleAll = (keys: string[], on: boolean) => setSelected((p) => { const n = new Set(p); keys.forEach((k) => (on ? n.add(k) : n.delete(k))); return n; });

  async function onFile(f: File | null) {
    if (!f) return;
    setParsing(true);
    try {
      const { sheets, sheetNames } = await readAllSheetRowsByHeader(f, [[...REG_ALIASES.frame]]);
      const parsed = sheets.flatMap((s) => parseRegistrationRows(s.rows));
      if (!parsed.length) throw new Error(`No registration rows found in ${f.name}. Sheets checked: ${sheetNames.join(", ") || "none"}.`);
      setRows(parsed);
      setFileName(f.name);
      setSelected(new Set());
      toast.success(`${parsed.length} bikes read from ${f.name}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read the file");
    } finally {
      setParsing(false);
    }
  }

  const picked = useMemo(() => (result?.rows ?? []).filter((r) => r.applyable && selected.has(r.key)), [result, selected]);
  const pickedCreates = picked.filter((r) => r.create);
  const pickedUpdates = picked.filter((r) => r.patch && r.registrationId);

  const applyM = useMutation({
    mutationFn: async () => {
      const touched = [
        ...pickedCreates.map((r) => invById.get(r.create!.invoiceId)).filter(Boolean),
      ] as Array<{ id: string; vehicle_unit_id: string | null }>;
      const insured = unwrap(
        await executeQuery((db) =>
          insuredInvoiceIds(
            db,
            wsId!,
            touched.map((i) => ({
              id: i.id,
              vehicle_unit_id: i.vehicle_unit_id,
              frame: i.vehicle_unit_id ? unitById.get(i.vehicle_unit_id)?.frame_number ?? null : null,
            })),
          ),
        ),
      );
      let keptApplied = 0;
      for (const r of pickedUpdates) {
        const patch = { ...r.patch! } as Record<string, unknown>;
        if (typeof patch.status === "string" && r.invoiceId) {
          const inv = invById.get(r.invoiceId);
          const ok = inv
            ? unwrap(
                await executeQuery((db) =>
                  insuredInvoiceIds(db, wsId!, [
                    {
                      id: inv.id,
                      vehicle_unit_id: inv.vehicle_unit_id,
                      frame: inv.vehicle_unit_id ? unitById.get(inv.vehicle_unit_id)?.frame_number ?? null : null,
                    },
                  ]),
                ),
              ).has(inv.id)
            : true;
          const capped = capRegistrationStatus(patch.status, ok);
          if (capped !== patch.status) { patch.status = capped; keptApplied++; }
        }
        unwrap(await updateSalesRow("sales_registrations", r.registrationId!, patch));
      }
      for (const r of pickedCreates) {
        const c = r.create!;
        const inv = invById.get(c.invoiceId);
        if (!inv) continue;
        const unit = inv.vehicle_unit_id ? unitById.get(inv.vehicle_unit_id) : undefined;
        unwrap(
          await createSalesRow("sales_registrations", {
            workspace_id: wsId,
            invoice_id: inv.id,
            customer_name: inv.customer_name ?? r.customer,
            customer_id: inv.customer_id,
            dealer_id: inv.dealer_id,
            location_id: inv.location_id,
            vehicle_unit_id: inv.vehicle_unit_id,
            booked_by_employee_id: inv.booked_by_employee_id,
            chassis_no: unit?.frame_number ?? null,
            engine_no: unit?.engine_number ?? null,
            registration_date: c.registration_date,
            permanent_reg_no: c.permanent_reg_no,
            rto_office: c.rto_office,
            status: (() => { const capped = capRegistrationStatus(c.status, insured.has(inv.id)); if (capped !== normalizeRegistrationStatus(c.status)) keptApplied++; return capped; })(),
          }),
        );
      }
      return { created: pickedCreates.length, updated: pickedUpdates.length, keptApplied };
    },
    onSuccess: ({ created, updated, keptApplied }) => {
      if (keptApplied) toast.warning(`${keptApplied} vehicle${keptApplied === 1 ? "" : "s"}: insurance data pending — registration kept as "Applied", not completed. Upload insurance to complete.`, { duration: 10000 });
      const parts: string[] = [];
      if (created) parts.push(`${created} registration${created === 1 ? "" : "s"} added`);
      if (updated) parts.push(`${updated} corrected`);
      toast.success(parts.join(" · ") || "Nothing to apply");
      setSelected(new Set());
      setConfirmOpen(false);
      for (const k of ["reg-recon-regs", "sales_registrations", "retail-registrations", "registration-invoices", "registration-units", "pipeline-stages", "flow-dash"]) {
        qc.invalidateQueries({ queryKey: [k] });
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not apply the changes"),
  });

  function download() {
    if (!result) return;
    writeWorkbook(`registration-reconciliation-${fileName || "report"}.xlsx`, [{
      name: "Differences",
      rows: result.rows.map((r) => ({
        Type: REG_KIND_LABELS[r.kind], "Frame #": r.frame, "Invoice no.": r.invoiceNumber,
        Customer: r.customer, "In file": r.fileValue, "In app": r.appValue, Note: r.note ?? "",
      })),
    }]);
  }

  const columns: ReconColumn<RegDiffRow>[] = [
    { key: "frame", header: "Frame #", cell: (r) => <span className="font-mono text-xs">{r.frame}</span> },
    { key: "inv", header: "Invoice no.", cell: (r) => <span className="font-mono text-xs">{r.invoiceNumber}</span> },
    { key: "cust", header: "Customer", cell: (r) => r.customer },
    { key: "file", header: "In file", cell: (r) => (isYmd(r.fileValue) ? formatDate(r.fileValue) : r.fileValue) },
    { key: "app", header: "In app", cell: (r) => (isYmd(r.appValue) ? formatDate(r.appValue) : r.appValue) },
  ];

  if (!canManage) {
    return (
      <div>
        <PageHeader title="Registration Reconciliation" subtitle="Compare the RTO report with app registrations" />
        <div className="p-4 sm:p-6">
          <EmptyState icon={FileSpreadsheet} title="No access" description="You don't have permission to reconcile registrations." />
        </div>
      </div>
    );
  }

  const selectedCount = selected.size;
  const loading = invoicesQ.isLoading || unitsQ.isLoading || regsQ.isLoading || parsing;

  return (
    <div>
      <PageHeader title="Registration Reconciliation" subtitle="Compare the RTO report with app registrations" />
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
            <label className="text-sm font-medium">RTO report</label>
            <Input type="file" accept=".xlsx,.xls,.csv" disabled={!dealerId || parsing} onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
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
            {result.fileCount} bikes in file{span ? ` (${formatDate(span.from)} → ${formatDate(span.to)})` : ""} · {result.appCount} registrations in app ·{" "}
            {result.matched} matched · {result.unchanged} already correct · {result.rows.length} difference{result.rows.length === 1 ? "" : "s"}
          </div>
        )}

        {loading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        )}

        {loadError && (
          <EmptyState icon={AlertCircle} title="Could not load app registrations" description={loadError instanceof Error ? loadError.message : "Please try again."} />
        )}

        {result && result.rows.length === 0 && (
          <EmptyState icon={FileSpreadsheet} title="No differences" description="The RTO report matches app registrations for this dealer." />
        )}

        {ORDER.map((kind) => (
          <ReconGroup
            key={kind}
            title={REG_KIND_LABELS[kind]}
            rows={grouped.get(kind) ?? []}
            columns={columns}
            selected={selected}
            onToggle={toggle}
            onToggleAll={toggleAll}
            tone={kind === "missing" || kind === "nomatch" ? "warning" : "default"}
          />
        ))}

        {!result && !parsing && (
          <EmptyState icon={FileSpreadsheet} title="Upload an RTO report" description="Pick a dealer, then upload the RTO report. Bikes are matched by frame number, then invoice number." />
        )}

        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Apply these registration corrections?</AlertDialogTitle>
              <AlertDialogDescription>
                {pickedCreates.length > 0 && <>{pickedCreates.length} registration{pickedCreates.length === 1 ? "" : "s"} will be added. </>}
                {pickedUpdates.length > 0 && <>{pickedUpdates.length} existing registration{pickedUpdates.length === 1 ? "" : "s"} will be corrected. </>}
                Nothing is cancelled and nothing else changes.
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
