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
  createSalesRowsBatch,
  pagedSelect,
  selectMany,
  unwrap,
  updateSalesRow,
} from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { formatDate } from "@/lib/format";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { readAllSheetRowsByHeader, writeWorkbook } from "@/components/app/ImportExportBar";
import { ReconGroup, type ReconColumn } from "@/components/uploads/ReconGroup";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  INSURANCE_ALIASES, INSURANCE_KIND_LABELS, parseInsuranceSheets, reconcileInsurance,
  type InsuranceDiffKind, type InsuranceDiffRow, type InsuranceFileRow, type ReconPolicy, type ReconSale,
} from "@/lib/insurance-recon";

export const Route = createFileRoute("/c/$slug/uploads_/insurance")({
  head: () => ({
    meta: [
      { title: "Insurance Reconciliation — Smart Work Plus" },
      { name: "description", content: "Compare an insurer's monthly policy report with app insurance records and apply the corrections you approve." },
      { property: "og:title", content: "Insurance Reconciliation — Smart Work Plus" },
      { property: "og:description", content: "Compare an insurer's monthly policy report with app insurance records and apply the corrections you approve." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InsuranceReconPage,
});

const ORDER: InsuranceDiffKind[] = ["missing", "outside", "policy", "date", "agency", "nomatch", "extra"];

interface InvoiceRow {
  id: string; number: string | null; status: string | null; invoice_date: string | null;
  customer_name: string | null; customer_id: string | null; customer_phone: string | null;
  dealer_id: string | null; location_id: string | null; vehicle_unit_id: string | null;
  booked_by_employee_id: string | null;
}

function InsuranceReconPage() {
  const qc = useQueryClient();
  const { currentWorkspace, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const canManage = hasPermission("sales.insurance.manage");
  const { dealers } = useLocations(wsId);

  const [dealerId, setDealerId] = useState("");
  const [rows, setRows] = useState<InsuranceFileRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);

  const unitsQ = useQuery({
    queryKey: ["ins-recon-units", wsId, dealerId],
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
          label: "ins-recon-units",
        }),
      ),
  });

  const invoicesQ = useQuery({
    queryKey: ["ins-recon-invoices", wsId, dealerId],
    enabled: !!wsId && !!dealerId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<InvoiceRow>({
          table: "sales_invoices",
          columns:
            "id, number, status, invoice_date, customer_name, customer_id, customer_phone, dealer_id, location_id, vehicle_unit_id, booked_by_employee_id",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "eq", column: "dealer_id", value: dealerId },
          ],
          orderBy: { column: "id", ascending: true },
          label: "ins-recon-invoices",
        }),
      ),
  });

  const customersQ = useQuery({
    queryKey: ["ins-recon-customers", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<{ id: string; mobile: string | null }>({
          table: "customers",
          columns: "id, mobile",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "ins-recon-customers",
        }),
      ),
  });

  const policiesQ = useQuery({
    queryKey: ["ins-recon-policies", wsId, dealerId],
    enabled: !!wsId && !!dealerId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<ReconPolicy>({
          table: "sales_insurances",
          columns: "id, invoice_id, policy_number, insurance_date, agency_name, status, customer_name",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "eq", column: "dealer_id", value: dealerId },
          ],
          orderBy: { column: "id", ascending: true },
          label: "ins-recon-policies",
        }),
      ),
  });

  const agenciesQ = useQuery({
    queryKey: ["ins-recon-agencies", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await selectMany<{ id: string; name: string }>({
          table: "insurance_agencies",
          columns: "id, name",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
        }),
      ),
  });

  const unitById = useMemo(() => new Map((unitsQ.data ?? []).map((u) => [u.id, u] as const)), [unitsQ.data]);
  const mobileById = useMemo(() => new Map((customersQ.data ?? []).map((c) => [c.id, c.mobile] as const)), [customersQ.data]);

  const sales = useMemo<ReconSale[]>(
    () => (invoicesQ.data ?? []).map((i) => {
      const u = i.vehicle_unit_id ? unitById.get(i.vehicle_unit_id) : undefined;
      return {
        id: i.id, number: i.number, status: i.status, invoice_date: i.invoice_date,
        customer_name: i.customer_name, customer_id: i.customer_id,
        phone: i.customer_phone || (i.customer_id ? mobileById.get(i.customer_id) ?? null : null),
        dealer_id: i.dealer_id, location_id: i.location_id, vehicle_unit_id: i.vehicle_unit_id,
        booked_by_employee_id: i.booked_by_employee_id,
        frame_number: u?.frame_number ?? null, engine_number: u?.engine_number ?? null,
      };
    }),
    [invoicesQ.data, unitById, mobileById],
  );

  const saleById = useMemo(() => new Map(sales.map((s) => [s.id, s] as const)), [sales]);

  const span = useMemo(() => {
    const dates = rows.map((r) => r.insurance_date).filter(Boolean).sort();
    return dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null;
  }, [rows]);

  const result = useMemo(() => {
    if (!dealerId || rows.length === 0 || !invoicesQ.isSuccess || !unitsQ.isSuccess || !policiesQ.isSuccess) return null;
    return reconcileInsurance(rows, sales, policiesQ.data ?? [], { span });
  }, [dealerId, rows, sales, policiesQ.data, span, invoicesQ.isSuccess, unitsQ.isSuccess, policiesQ.isSuccess]);

  const loadError = invoicesQ.error ?? unitsQ.error ?? policiesQ.error ?? customersQ.error;

  const grouped = useMemo(() => {
    const map = new Map<InsuranceDiffKind, InsuranceDiffRow[]>();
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
      const { sheets, sheetNames } = await readAllSheetRowsByHeader(f, [
        [...INSURANCE_ALIASES.policy],
        [...INSURANCE_ALIASES.chassis],
        [...INSURANCE_ALIASES.portal],
      ]);
      const { rows: parsed, used } = parseInsuranceSheets(sheets);
      if (parsed.length === 0) {
        throw new Error(`No policy rows found in ${f.name}. Sheets checked: ${sheetNames.join(", ") || "none"}.`);
      }
      setRows(parsed);
      setFileName(f.name);
      setSelected(new Set());
      toast.success(`${parsed.length} policies read from ${used.join(", ")}`);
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
  const pickedCreates = picked.filter((r) => r.create);
  const pickedUpdates = picked.filter((r) => r.patch && r.insuranceId);

  const applyM = useMutation({
    mutationFn: async () => {
      // Keep the agency list in step so the dropdown stays consistent.
      const known = new Set((agenciesQ.data ?? []).map((a) => a.name.trim().toLowerCase()));
      const newAgencies = Array.from(
        new Set(picked.map((r) => r.agency.trim()).filter((n) => n && !known.has(n.toLowerCase()))),
      );
      if (newAgencies.length) {
        await createSalesRowsBatch(
          "insurance_agencies",
          newAgencies.map((name) => ({ workspace_id: wsId, name, active: true })),
        );
      }

      for (const r of pickedUpdates) {
        unwrap(await updateSalesRow("sales_insurances", r.insuranceId!, r.patch!));
      }

      for (const r of pickedCreates) {
        const c = r.create!;
        const sale = saleById.get(c.invoiceId);
        if (!sale) continue;
        const unit = sale.vehicle_unit_id ? unitById.get(sale.vehicle_unit_id) : undefined;
        unwrap(
          await createSalesRow("sales_insurances", {
            workspace_id: wsId,
            invoice_id: sale.id,
            policy_number: c.policy_number,
            insurance_date: c.insurance_date,
            agency_name: c.agency_name,
            customer_name: sale.customer_name ?? r.customer,
            customer_id: sale.customer_id,
            dealer_id: sale.dealer_id,
            location_id: sale.location_id,
            vehicle_unit_id: sale.vehicle_unit_id,
            booked_by_employee_id: sale.booked_by_employee_id,
            chassis_no: unit?.frame_number ?? null,
            engine_no: unit?.engine_number ?? null,
            status: c.status,
          }),
        );
      }

      return { created: pickedCreates.length, updated: pickedUpdates.length };
    },
    onSuccess: ({ created, updated }) => {
      const parts: string[] = [];
      if (created) parts.push(`${created} polic${created === 1 ? "y" : "ies"} added`);
      if (updated) parts.push(`${updated} corrected`);
      toast.success(parts.join(" · ") || "Nothing to apply");
      setSelected(new Set());
      setConfirmOpen(false);
      qc.invalidateQueries({ queryKey: ["ins-recon-policies"] });
      qc.invalidateQueries({ queryKey: ["ins-recon-agencies"] });
      qc.invalidateQueries({ queryKey: ["sales_insurances"] });
      qc.invalidateQueries({ queryKey: ["retail-insurances"] });
      qc.invalidateQueries({ queryKey: ["insurance-invoices"] });
      qc.invalidateQueries({ queryKey: ["insurance-units"] });
      qc.invalidateQueries({ queryKey: ["invoice-insurances"] });
      qc.invalidateQueries({ queryKey: ["pipeline-stages"] });
      qc.invalidateQueries({ queryKey: ["flow-dash"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not apply the changes"),
  });

  function download() {
    if (!result) return;
    writeWorkbook(`insurance-reconciliation-${fileName || "report"}.xlsx`, [{
      name: "Differences",
      rows: result.rows.map((r) => ({
        Type: INSURANCE_KIND_LABELS[r.kind],
        Agency: r.agency,
        "Policy no.": r.policyNumber,
        "Frame #": r.frame,
        Customer: r.customer,
        "In file": r.fileValue,
        "In app": r.appValue,
        Note: r.note ?? "",
      })),
    }]);
  }

  const columns: ReconColumn<InsuranceDiffRow>[] = [
    { key: "agency", header: "Agency", cell: (r) => <span className="text-xs">{r.agency}</span> },
    { key: "policy", header: "Policy no.", cell: (r) => <span className="font-mono text-xs">{r.policyNumber}</span> },
    { key: "frame", header: "Frame #", cell: (r) => <span className="font-mono text-xs">{r.frame}</span> },
    { key: "cust", header: "Customer", cell: (r) => r.customer },
    { key: "file", header: "In file", cell: (r) => (/^\d{4}-\d{2}-\d{2}$/.test(r.fileValue) ? formatDate(r.fileValue) : r.fileValue) },
    { key: "app", header: "In app", cell: (r) => (/^\d{4}-\d{2}-\d{2}$/.test(r.appValue) ? formatDate(r.appValue) : r.appValue) },
  ];

  if (!canManage) {
    return (
      <div>
        <PageHeader title="Insurance Reconciliation" subtitle="Compare an insurer report with app policies" />
        <div className="p-4 sm:p-6">
          <EmptyState icon={FileSpreadsheet} title="No access" description="You don't have permission to reconcile insurance." />
        </div>
      </div>
    );
  }

  const selectedCount = selected.size;
  const loading = invoicesQ.isLoading || unitsQ.isLoading || policiesQ.isLoading || parsing;

  return (
    <div>
      <PageHeader title="Insurance Reconciliation" subtitle="Compare an insurer report with app policies" />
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
            <label className="text-sm font-medium">Insurance report</label>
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
            {result.fileCount} policies in file
            {span ? ` (${formatDate(span.from)} → ${formatDate(span.to)})` : ""} · {result.appCount} policies in app ·{" "}
            {result.matched} matched · {result.unchanged} already correct · {result.rows.length}{" "}
            difference{result.rows.length === 1 ? "" : "s"}
          </div>
        )}

        {loading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        )}

        {loadError && (
          <EmptyState
            icon={AlertCircle}
            title="Could not load app policies"
            description={loadError instanceof Error ? loadError.message : "Please try again."}
          />
        )}

        {result && result.rows.length === 0 && (
          <EmptyState icon={FileSpreadsheet} title="No differences" description="The insurer report matches app policies for this dealer." />
        )}

        {ORDER.map((kind) => (
          <ReconGroup
            key={kind}
            title={INSURANCE_KIND_LABELS[kind]}
            rows={grouped.get(kind) ?? []}
            columns={columns}
            selected={selected}
            onToggle={toggle}
            onToggleAll={toggleAll}
            tone={kind === "missing" || kind === "nomatch" ? "warning" : "default"}
          />
        ))}

        {!result && !parsing && (
          <EmptyState
            icon={FileSpreadsheet}
            title="Upload an insurance report"
            description="Pick a dealer, then upload the monthly insurer file. Every insurer sheet is read, with the sheet name used as the agency."
          />
        )}

        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Apply these insurance corrections?</AlertDialogTitle>
              <AlertDialogDescription>
                {pickedCreates.length > 0 && <>{pickedCreates.length} polic{pickedCreates.length === 1 ? "y" : "ies"} will be added to their sales. </>}
                {pickedUpdates.length > 0 && <>{pickedUpdates.length} existing polic{pickedUpdates.length === 1 ? "y" : "ies"} will be corrected. </>}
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
