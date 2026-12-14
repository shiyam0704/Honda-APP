import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { executeQuery, pagedSelect, selectOne, unwrap } from "@/services/database";
import { ReceiptText, ClipboardCheck, ShieldCheck } from "lucide-react";
import { CrudPage } from "@/components/app/CrudPage";
import { TextField, SelectField, TextArea } from "@/components/app/FormFields";
import { useWorkspace } from "@/hooks/use-workspace";
import { BillingCustomerNotice, syncCustomerRecord } from "@/components/sales/BillingCustomerFields";
import { FinanceNameField } from "@/components/sales/FinanceSelects";
import { SalesEmployeeSelect, useSalesEmployees } from "@/components/app/SalesEmployeeField";
import { useWorkspaceFormat } from "@/lib/format";
import { DealerBranchSelect, useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isOwnScope, scopedFilter } from "@/lib/scope";
import { propagateInvoiceOwnership } from "@/lib/invoice-executive";
import { CancelStageButton } from "@/components/sales/CancelStageButton";
import { ConvertInvoiceToInsuranceDialog, type InvoiceForInsurance } from "@/components/sales/ConvertInvoiceToInsuranceDialog";
import { ConvertAllocationToInvoiceDialog, type AllocationForInvoice } from "@/components/sales/ConvertAllocationToInvoiceDialog";
import { SelectAllocationForInvoiceDialog } from "@/components/sales/SelectAllocationForInvoiceDialog";
import { StageCountChip } from "@/components/sales/StageCountChip";
import { guardInvoiceRemoval, rollbackInvoice } from "@/lib/stage-rollback";
import { usePipelineStages } from "@/lib/pipeline-stage.query";
import { DEFAULT_INVOICE_STATUS, INVOICE_STATUS_OPTIONS, isInvoiceDone, normalizeInvoiceStatus, closeUpstreamForInvoice } from "@/lib/invoice-status";
import { cancelStageRecord } from "@/lib/stage-cancel";
import { ymd } from "@/lib/dashboard";

interface Invoice {
  id: string; workspace_id: string; number: string | null; invoice_date: string;
  customer_name: string; customer_phone: string | null; customer_email: string | null;
  dealer_id: string | null; location_id: string | null; vehicle_unit_id: string | null;
  status: string; notes: string | null;
  customer_id: string | null;
  purchase_type: string | null; financier: string | null; hypothecation: string | null;
  reference_no: string | null; booklet_number: string | null;
  pdsa_given: boolean | null; riding_trainer_experienced: boolean | null;
  area_incharge: string | null; division_area: string | null; network_name: string | null;
  insurance_name: string | null; insurance_start_date: string | null; insurance_end_date: string | null;
  exe_name: string | null;
  booked_by_employee_id: string | null;
  credit_status: boolean | null;
  allocation_id: string | null;
}

const STATUS = INVOICE_STATUS_OPTIONS;

const PURCHASE_TYPES = [
  { value: "cash", label: "Cash" },
  { value: "finance", label: "Finance" },
];

const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

export const Route = createFileRoute("/c/$slug/sales/invoices")({
  head: () => ({ meta: [{ title: "Invoices — Smart Work Plus" }] }),
  component: InvoicesPage,
});

interface UnitLite {
  id: string;
  frame_number: string | null;
  engine_number: string | null;
  model_name: string | null;
  model_variant: string | null;
  colour_name: string | null;
}


function InvoicesPage() {
  const { slug } = Route.useParams();
  const { currentWorkspace, hasPermission, scope: userScope } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { formatDate } = useWorkspaceFormat();
  const { dealers, branchesByDealer } = useLocations(wsId);
  const [convertInsuranceRow, setConvertInsuranceRow] = useState<Invoice | null>(null);
  const [pickAllocation, setPickAllocation] = useState(false);
  const [allocationForInvoice, setAllocationForInvoice] = useState<AllocationForInvoice | null>(null);
  const canManageInsurance = hasPermission("sales.insurance.manage");
  const [showMoved, setShowMoved] = useState(false);
  const pipeline = usePipelineStages(wsId);

  const showExecutiveColumn = !isOwnScope(userScope);
  const { data: salesEmps = [] } = useSalesEmployees(wsId);
  const empById = useMemo(() => new Map(salesEmps.map((e) => [e.id, e])), [salesEmps]);

  const [q, setQ] = useState("");
  const [dealer, setDealer] = useState("");
  const [branch, setBranch] = useState("");
  const [exec, setExec] = useState("");
  const effScope = scopedFilter(userScope, dealer || undefined, branch || undefined);
  const effDealer = effScope.dealerId ?? "";
  const effBranch = effScope.branchId ?? "";
  const branchOptions = effDealer ? (branchesByDealer.get(effDealer) ?? []) : [];
  const execOptions = useMemo(
    () => salesEmps.filter((e) => (effBranch ? e.location_id === effBranch : effDealer ? e.dealer_id === effDealer : true)),
    [salesEmps, effDealer, effBranch],
  );

  const unitsQ = useQuery({
    enabled: !!wsId,
    queryKey: ["invoice-units", wsId],
    queryFn: async () => {
      const data = unwrap(
        await pagedSelect<UnitLite>({
          table: "vehicle_units",
          columns: "id, frame_number, engine_number, model_name, model_variant, colour_name",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "invoice-units",
        }),
      );
      return new Map(data.map((u) => [u.id, u] as const));
    },
  });
  const unitById = unitsQ.data;

  const unitOf = (r: Invoice) => (r.vehicle_unit_id ? unitById?.get(r.vehicle_unit_id) : undefined);
  const frameOf = (r: Invoice) => unitOf(r)?.frame_number ?? "";
  const engineOf = (r: Invoice) => unitOf(r)?.engine_number ?? "";
  const vehicleOf = (r: Invoice) => {
    const u = unitOf(r);
    return [u?.model_name, u?.model_variant, u?.colour_name].filter(Boolean).join(" · ") || "—";
  };
  const execOf = (r: Invoice) =>
    (r.booked_by_employee_id ? empById.get(r.booked_by_employee_id)?.name : null) ?? r.exe_name ?? "—";

  const insurancesQ = useQuery({
    enabled: !!wsId,
    queryKey: ["invoice-insurances", wsId],
    queryFn: async () =>
      unwrap(
        await pagedSelect<{ id: string; invoice_id: string; status: string }>({
          table: "sales_insurances",
          columns: "id, invoice_id, status",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "neq", column: "status", value: "cancelled" },
          ],
          orderBy: { column: "id", ascending: true },
          label: "invoice-insurances",
        }),
      ),
  });
  const insuranceByInvoiceId = useMemo(() => {
    const map = new Map<string, { id: string; status: string }>();
    for (const i of insurancesQ.data ?? []) map.set(i.invoice_id, i);
    return map;
  }, [insurancesQ.data]);

  const invoiceForInsurance: InvoiceForInsurance | null = convertInsuranceRow && wsId
    ? {
        id: convertInsuranceRow.id,
        workspace_id: wsId,
        number: convertInsuranceRow.number,
        customer_name: convertInsuranceRow.customer_name,
        customer_id: convertInsuranceRow.customer_id,
        dealer_id: convertInsuranceRow.dealer_id,
        location_id: convertInsuranceRow.location_id,
        vehicle_unit_id: convertInsuranceRow.vehicle_unit_id,
        booked_by_employee_id: convertInsuranceRow.booked_by_employee_id,
        notes: convertInsuranceRow.notes,
        insurance_name: convertInsuranceRow.insurance_name,
        insurance_start_date: convertInsuranceRow.insurance_start_date,
        insurance_end_date: convertInsuranceRow.insurance_end_date,
      }
    : null;

  return (
    <>
      <CrudPage<Invoice>
        title="Invoices"
        subtitle="Sale invoices — created from an allocated vehicle unit"
        icon={ReceiptText}
        table="sales_invoices"
        viewPerm="sales.invoices.view"
        managePerm="sales.invoices.manage"
        adminOnlyDelete
        hideCreateButton
        headerActions={
          <>
            {hasPermission("sales.invoices.manage") && (
              <Button size="sm" className="bg-gradient-primary text-white" onClick={() => setPickAllocation(true)}>
                <ReceiptText className="h-4 w-4" /> New invoice
              </Button>
            )}
            <Button asChild size="sm" variant="outline">
              <Link to="/c/$slug/sales/allocations" params={{ slug }}>
                <ClipboardCheck className="h-4 w-4" /> From allocation
              </Link>
            </Button>
          </>
        }
        columns={[
          { header: "Date", cell: (r) => <span className="text-xs">{formatDate(r.invoice_date)}</span>, sortValue: (r) => r.invoice_date },
          { header: "Number", cell: (r) => <span className="font-mono text-xs">{r.number ?? r.id.slice(0, 8)}</span>, sortValue: (r) => r.number ?? "" },
          { header: "Vehicle", cell: (r) => <span className="text-xs">{vehicleOf(r)}</span>, sortValue: (r) => vehicleOf(r) },
          {
            header: "Frame / Engine no.",
            cell: (r) => (
              <div className="text-xs font-mono">
                <div>{frameOf(r) || "—"}</div>
                <div className="text-muted-foreground">{engineOf(r)}</div>
              </div>
            ),
            sortValue: (r) => frameOf(r),
          },
          { header: "Payment", cell: (r) => <span className="text-xs capitalize">{r.purchase_type ?? "—"}{r.financier ? ` · ${r.financier}` : ""}{r.purchase_type === "finance" && r.credit_status !== null ? ` · Credit: ${r.credit_status ? "Yes" : "No"}` : ""}</span>, sortValue: (r) => r.purchase_type ?? "" },
          { header: "Customer", cell: (r) => <div><div className="font-medium">{r.customer_name}</div>{pipeline.movedLabel(r.id) && <div className="text-[10px] uppercase tracking-wide text-muted-foreground">→ {pipeline.movedLabel(r.id)}</div>}</div>, sortValue: (r) => r.customer_name },

          ...(showExecutiveColumn
            ? [{
                header: "Executive",
                cell: (r: Invoice) => <span className="text-xs">{execOf(r)}</span>,
                sortValue: (r: Invoice) => execOf(r),
              }]
            : []),
          { header: "Status", cell: (r) => <span className="text-xs uppercase">{normalizeInvoiceStatus(r.status)}</span>, sortValue: (r) => normalizeInvoiceStatus(r.status) },
          {
            header: "Convert",
            cell: (r) => {
              if (!isInvoiceDone(r.status)) {
                return <span className="text-xs text-muted-foreground">—</span>;
              }
              if (insuranceByInvoiceId.has(r.id)) {
                return <span className="text-xs text-muted-foreground">Insured</span>;
              }
              return canManageInsurance ? (
                <Button size="sm" variant="outline" onClick={() => setConvertInsuranceRow(r)}>
                  <ShieldCheck className="h-4 w-4" /> Insurance
                </Button>
              ) : <span className="text-xs text-muted-foreground">—</span>;
            },
          },
          {
            header: "Cancel",
            cell: (r) =>
              hasPermission("sales.invoices.manage") ? (
                <CancelStageButton stage="invoice" row={r as unknown as { id: string; status?: string | null }} />
              ) : <span className="text-xs text-muted-foreground">—</span>,
          },

        ]}
        summary={(rows) => <StageCountChip rows={rows} pipeline={pipeline} stage="invoice" />}
        onBeforeDelete={(r) => guardInvoiceRemoval(r as unknown as { id: string })}
        onAfterDelete={(r) => rollbackInvoice(r as unknown as { id: string })}
        transformRows={(rows) => {
          const term = q.trim().toLowerCase();
          return rows.filter((r) => {
            if (!showMoved && !pipeline.isCurrent(r.id)) return false;
            if (effDealer && r.dealer_id !== effDealer) return false;
            if (effBranch && r.location_id !== effBranch) return false;
            if (exec && r.booked_by_employee_id !== exec) return false;
            if (!term) return true;
            return [r.customer_name, r.customer_phone, r.number, frameOf(r), engineOf(r)]
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(term));
          });
        }}
        toolbar={
          <div className="space-y-2 pb-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <Input placeholder="Search customer / number / frame / engine" value={q} onChange={(e) => setQ(e.target.value)} />
              <select
                value={effDealer}
                onChange={(e) => { setDealer(e.target.value); setBranch(""); setExec(""); }}
                className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
              >
                <option value="">All Dealers</option>
                {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
              </select>
              <select
                value={effBranch}
                onChange={(e) => { setBranch(e.target.value); setExec(""); }}
                className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
              >
                <option value="">All Branches</option>
                {branchOptions.map((b) => <option key={b.id} value={b.id}>{locationLabel(b)}</option>)}
              </select>
              <select
                value={exec}
                onChange={(e) => setExec(e.target.value)}
                className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
              >
                <option value="">All Executives</option>
                {execOptions.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={showMoved} onChange={(e) => setShowMoved(e.target.checked)} />
              Show moved on (already registered)
            </label>
          </div>
        }
        formInitial={(r) => ({
          number: r?.number ?? "",
          invoice_date: r?.invoice_date ?? ymd(new Date()),
          customer_name: r?.customer_name ?? "",
          customer_phone: r?.customer_phone ?? "",
          dealer_id: r?.dealer_id ?? "", location_id: r?.location_id ?? "",
          status: r ? normalizeInvoiceStatus(r.status) : DEFAULT_INVOICE_STATUS, notes: r?.notes ?? "",
          customer_id: r?.customer_id ?? "",
          sync_customer: "",
          booked_by_employee_id: r?.booked_by_employee_id ?? "",
          purchase_type: r?.purchase_type ?? "cash",
          financier: r?.financier ?? "",
          hypothecation: r?.hypothecation ?? "",
          credit_status: r?.credit_status === null || r?.credit_status === undefined ? "" : (r.credit_status ? "yes" : "no"),
        })}
        transformPayload={(s) => {
          const out: Record<string, unknown> = { ...s };
          delete out.sync_customer;
          for (const k of ["customer_id", "booked_by_employee_id", "dealer_id", "location_id"]) {
            if (!out[k]) out[k] = null;
          }
          if (out.purchase_type !== "finance") {
            out.financier = null;
            out.hypothecation = null;
            out.credit_status = null;
          } else {
            out.financier = (out.financier as string)?.trim() || null;
            out.hypothecation = (out.hypothecation as string)?.trim() || null;
            out.credit_status = out.credit_status === "yes" ? true : out.credit_status === "no" ? false : null;
          }
          return out;
        }}
        onAfterSave={async (s, editing, createdId) => {
          // A freshly created invoice has no "editing" row, so read back the
          // saved invoice to learn which bike it sold.
          let unitId = (editing?.vehicle_unit_id as string | null) ?? null;
          const invoiceId = editing?.id ?? createdId ?? null;
          if (!unitId && createdId) {
            const res = await selectOne<{ vehicle_unit_id: string | null }>({
              table: "sales_invoices",
              columns: "vehicle_unit_id",
              filters: [{ op: "eq", column: "id", value: createdId }],
            });
            unitId = res.data?.vehicle_unit_id ?? null;
          }
          if (editing?.id) {
            // Insurance, registration and the unit follow the invoice's executive/branch.
            unwrap(
              await executeQuery((db) =>
                propagateInvoiceOwnership(db as unknown as never, {
                  invoiceId: editing.id,
                  employeeId: (s.booked_by_employee_id as string) || null,
                  dealerId: (s.dealer_id as string) || null,
                  branchId: (s.location_id as string) || null,
                  unitId,
                }),
              ),
            );
          }
          if (s.sync_customer && s.customer_id) {
            await syncCustomerRecord(null, {
              workspaceId: wsId!,
              customerId: s.customer_id as string,
              name: s.customer_name as string,
              phone: s.customer_phone as string,
            });
          }
          if (normalizeInvoiceStatus(s.status as string) !== "cancelled") {
            // An active invoice takes its bike out of stock and closes the
            // allocation, booking and lead behind it — on create as well as edit.
            unwrap(
              await executeQuery((db) =>
                closeUpstreamForInvoice(db, {
                  workspaceId: wsId!,
                  unitId,
                  invoiceId,
                  invoiceDate: (s.invoice_date as string) ?? null,
                }),
              ),
            );
            return;
          }

          if (!editing || normalizeInvoiceStatus(editing.status) === "cancelled") return;
          // Full cancel: insurance, registration, allocation and booking go too,
          // and the unit returns to free stock.
          await cancelStageRecord("invoice", { id: editing.id as string, status: null });
        }}
        renderForm={(s, set) => (
          <>
            <TextField label="Invoice number" value={s.number} onChange={(v) => set({ number: v })} />
            <TextField label="Invoice date (sale date on document)" type="date" value={s.invoice_date} onChange={(v) => set({ invoice_date: v })} required />
            <BillingCustomerNotice
              workspaceId={wsId}
              customerId={s.customer_id as string}
              onCustomerIdChange={(v) => set({ customer_id: v })}
              name={s.customer_name as string}
              phone={s.customer_phone as string}
              syncRecord={!!s.sync_customer}
              onSyncRecordChange={(v) => set({ sync_customer: v ? "1" : "" })}
            />
            <TextField label="Billing name" value={s.customer_name} onChange={(v) => set({ customer_name: v })} required />
            <TextField label="Billing phone" value={s.customer_phone} onChange={(v) => set({ customer_phone: v })} />
            <DealerBranchSelect workspaceId={wsId} dealerId={(s.dealer_id as string) || null} branchId={(s.location_id as string) || null} onChange={(v) => set(v)} />
            <SalesEmployeeSelect
              label="Sales executive"
              workspaceId={wsId}
              dealerId={(s.dealer_id as string) || null}
              branchId={(s.location_id as string) || null}
              value={s.booked_by_employee_id as string}
              onChange={(v) => set({ booked_by_employee_id: v })}
            />
            <SelectField label="Status" value={s.status} onChange={(v) => set({ status: v })} options={STATUS} allowEmpty={false} />
            <SelectField
              label="Purchase type"
              value={s.purchase_type as string}
              onChange={(v) => set(v === "finance" ? { purchase_type: v } : { purchase_type: v, financier: "", hypothecation: "", credit_status: "" })}
              options={PURCHASE_TYPES}
              allowEmpty={false}
            />
            {s.purchase_type === "finance" && (
              <>
                <FinanceNameField label="Financier" table="financiers" workspaceId={wsId} value={(s.financier as string) ?? ""} onChange={(v) => set({ financier: v })} />
                <FinanceNameField label="Hypothecation" table="hypothecations" workspaceId={wsId} value={(s.hypothecation as string) ?? ""} onChange={(v) => set({ hypothecation: v })} />

                <SelectField label="Credit status" value={s.credit_status as string} onChange={(v) => set({ credit_status: v })} options={YES_NO} allowEmpty={false} />
              </>
            )}
            <TextArea label="Notes" value={s.notes} onChange={(v) => set({ notes: v })} />
          </>
        )}
      />
      <ConvertInvoiceToInsuranceDialog
        open={!!convertInsuranceRow}
        onOpenChange={(v) => { if (!v) setConvertInsuranceRow(null); }}
        invoice={invoiceForInsurance}
      />
      <SelectAllocationForInvoiceDialog
        open={pickAllocation}
        onOpenChange={setPickAllocation}
        workspaceId={wsId}
        scope={userScope}
        onPick={(a) => setAllocationForInvoice(a)}
      />
      <ConvertAllocationToInvoiceDialog
        open={!!allocationForInvoice}
        onOpenChange={(v) => { if (!v) setAllocationForInvoice(null); }}
        allocation={allocationForInvoice}
      />
    </>
  );
}
