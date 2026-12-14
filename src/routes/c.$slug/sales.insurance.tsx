import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { pagedSelect, unwrap } from "@/services/database";
import { ShieldCheck, ArrowRightCircle } from "lucide-react";
import { CrudPage } from "@/components/app/CrudPage";
import { TextField, SelectField } from "@/components/app/FormFields";
import { useWorkspace } from "@/hooks/use-workspace";
import { CustomerSelect } from "@/components/sales/CustomerField";
import { useWorkspaceFormat } from "@/lib/format";
import { DealerBranchSelect, useLocations, shortLocationLabel, locationLabel } from "@/components/app/DealerBranchFields";
import { Input } from "@/components/ui/input";
import { isOwnScope, scopedFilter } from "@/lib/scope";
import { useSalesEmployees, filterSalesEmployees } from "@/components/app/SalesEmployeeField";
import { CancelStageButton } from "@/components/sales/CancelStageButton";
import { StageCountChip } from "@/components/sales/StageCountChip";
import { guardInsuranceRemoval, rollbackInsurance } from "@/lib/stage-rollback";
import { usePipelineStages } from "@/lib/pipeline-stage.query";
import { Button } from "@/components/ui/button";
import { ConvertInvoiceToRegistrationDialog, type InvoiceForRegistration } from "@/components/sales/ConvertInvoiceToRegistrationDialog";
import { ymd } from "@/lib/dashboard";

interface Insurance {
  id: string; workspace_id: string; number: string | null; policy_number: string | null;
  insurance_date: string; cover_start_date: string | null; cover_end_date: string | null;
  agency_name: string | null; agent_name: string | null; agent_phone: string | null;
  premium_amount: number | null; policy_type: string | null;
  invoice_id: string | null; vehicle_unit_id: string | null; customer_id: string | null;
  customer_name: string; customer_phone?: string | null; dealer_id: string | null; location_id: string | null;
  chassis_no: string | null; engine_no: string | null;
  booked_by_employee_id: string | null;
  status: string; notes: string | null;
}


const STATUS = [
  { value: "applied", label: "Applied" },
  { value: "active", label: "Active" },
  { value: "cancelled", label: "Cancelled" },
];

export const Route = createFileRoute("/c/$slug/sales/insurance")({
  head: () => ({
    meta: [
      { title: "Insurance — Smart Work Plus" },
      { name: "description", content: "Track vehicle insurance policies between invoicing and RTO registration." },
      { property: "og:title", content: "Insurance — Smart Work Plus" },
      { property: "og:description", content: "Policy numbers, agencies and cover dates for every invoiced vehicle." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InsurancePage,
});

interface InvoiceLite {
  id: string; number: string | null; customer_name: string; customer_id: string | null;
  dealer_id: string | null; location_id: string | null; vehicle_unit_id: string | null;
  invoice_date: string; insurance_name: string | null;
  insurance_start_date: string | null; insurance_end_date: string | null;
}

function InsurancePage() {
  const { currentWorkspace, hasPermission, scope: userScope } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { formatDate } = useWorkspaceFormat();
  const { byId, dealers, branchesByDealer } = useLocations(wsId);
  const [showMoved, setShowMoved] = useState(false);
  const pipeline = usePipelineStages(wsId);
  const canManageReg = hasPermission("sales.registrations.manage");
  const [convertRow, setConvertRow] = useState<Insurance | null>(null);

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
    () => filterSalesEmployees(salesEmps, effDealer || null, effBranch || null),
    [salesEmps, effDealer, effBranch],
  );


  const invoicesQ = useQuery({
    enabled: !!wsId,
    queryKey: ["insurance-invoices", wsId],
    queryFn: async () =>
      unwrap(
        await pagedSelect<InvoiceLite>({
          table: "sales_invoices",
          columns:
            "id, number, customer_name, customer_id, dealer_id, location_id, vehicle_unit_id, invoice_date, insurance_name, insurance_start_date, insurance_end_date",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "invoice_date", ascending: false },
          label: "insurance-invoices",
        }),
      ),
  });

  const unitsQ = useQuery({
    enabled: !!wsId,
    queryKey: ["insurance-units", wsId],
    queryFn: async () => {
      const data = unwrap(
        await pagedSelect<{ id: string; frame_number: string; engine_number: string | null }>({
          table: "vehicle_units",
          columns: "id, frame_number, engine_number",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "insurance-units",
        }),
      );
      return new Map(data.map((u) => [u.id, u] as const));
    },
  });
  const unitById = unitsQ.data;

  const invoiceById = useMemo(
    () => new Map((invoicesQ.data ?? []).map((i) => [i.id, i] as const)),
    [invoicesQ.data],
  );
  const invoiceOf = (r: Insurance) => (r.invoice_id ? invoiceById.get(r.invoice_id) : undefined);
  const frameOf = (r: Insurance) =>
    r.chassis_no?.trim() || (r.vehicle_unit_id ? unitById?.get(r.vehicle_unit_id)?.frame_number : "") || "";
  const engineOf = (r: Insurance) =>
    r.engine_no?.trim() || (r.vehicle_unit_id ? unitById?.get(r.vehicle_unit_id)?.engine_number : "") || "";
  const execOf = (r: Insurance) => (r.booked_by_employee_id ? empById.get(r.booked_by_employee_id)?.name ?? "—" : "—");


  const invoiceOptions = useMemo(
    () => (invoicesQ.data ?? []).map((i) => ({
      value: i.id,
      label: `${i.number ?? i.id.slice(0, 8)} · ${i.customer_name}`,
    })),
    [invoicesQ.data],
  );

  const invoiceForReg: InvoiceForRegistration | null = convertRow && wsId
    ? {
        id: convertRow.invoice_id ?? convertRow.id,
        workspace_id: wsId,
        number: convertRow.number,
        customer_name: convertRow.customer_name,
        dealer_id: convertRow.dealer_id,
        location_id: convertRow.location_id,
        vehicle_unit_id: convertRow.vehicle_unit_id,
        booked_by_employee_id: convertRow.booked_by_employee_id,
        notes: convertRow.notes,
        chassis_no: convertRow.chassis_no,
        engine_no: convertRow.engine_no,
      }
    : null;

  return (
    <>
    <CrudPage<Insurance>
      title="Insurance"
      subtitle="Policies issued after invoicing and before RTO registration"
      icon={ShieldCheck}
      table="sales_insurances"
      viewPerm="sales.insurance.view"
      managePerm="sales.insurance.manage"
      columns={[
        { header: "Invoice Date", cell: (r) => <span className="text-xs">{invoiceOf(r)?.invoice_date ? formatDate(invoiceOf(r)!.invoice_date) : "—"}</span>, sortValue: (r) => invoiceOf(r)?.invoice_date ?? "" },
        { header: "Invoice No.", cell: (r) => <span className="font-mono text-xs">{invoiceOf(r)?.number ?? "—"}</span>, sortValue: (r) => invoiceOf(r)?.number ?? "" },
        {
          header: "Vehicle Frame / Engine no.",
          cell: (r) => (
            <div className="text-xs font-mono">
              <div>{frameOf(r) || "—"}</div>
              <div className="text-muted-foreground">{engineOf(r)}</div>
            </div>
          ),
          sortValue: (r) => frameOf(r),
        },
        { header: "Branch Code", cell: (r) => <span className="text-xs">{shortLocationLabel(r.location_id ?? r.dealer_id, byId, "—")}</span>, sortValue: (r) => shortLocationLabel(r.location_id ?? r.dealer_id, byId, "") },
        {
          header: "Customer Name",
          cell: (r) => (
            <div>
              <div className="font-medium">{r.customer_name}</div>
              {pipeline.movedLabel(r.id) && (
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">→ {pipeline.movedLabel(r.id)}</div>
              )}
            </div>
          ),
          sortValue: (r) => r.customer_name,
        },
        { header: "Policy Date", cell: (r) => <span className="text-xs">{formatDate(r.insurance_date)}</span>, sortValue: (r) => r.insurance_date },
        { header: "Policy No.", cell: (r) => <span className="font-mono text-xs">{r.policy_number ?? r.number ?? r.id.slice(0, 8)}</span>, sortValue: (r) => r.policy_number ?? r.number ?? "" },
        { header: "Agency", cell: (r) => <span className="text-xs">{r.agency_name ?? "—"}</span>, sortValue: (r) => r.agency_name ?? "" },
        ...(showExecutiveColumn
          ? [{
              header: "Executive",
              cell: (r: Insurance) => <span className="text-xs">{execOf(r)}</span>,
              sortValue: (r: Insurance) => execOf(r),
            }]
          : []),
        { header: "Status", cell: (r) => <span className="text-xs uppercase">{r.status}</span>, sortValue: (r) => r.status },
        {
          header: "Cancel",
          cell: (r) =>
            hasPermission("sales.insurance.manage") ? (
              <CancelStageButton stage="insurance" row={{ id: r.id, status: r.status, invoice_id: r.invoice_id }} />
            ) : <span className="text-xs text-muted-foreground">—</span>,
        },
        {
          header: "Convert",
          cell: (r) => {
            if (!canManageReg || !pipeline.isCurrent(r.id)) {
              return <span className="text-xs text-muted-foreground">—</span>;
            }
            return (
              <Button size="sm" variant="outline" onClick={() => setConvertRow(r)}>
                <ArrowRightCircle className="h-4 w-4" /> Register
              </Button>
            );
          },
        },
      ]}
      transformRows={(rows) => {
        const term = q.trim().toLowerCase();
        return rows.filter((r) => {
          if (!showMoved && !pipeline.isCurrent(r.id)) return false;
          if (effDealer && r.dealer_id !== effDealer) return false;
          if (effBranch && r.location_id !== effBranch) return false;
          if (exec && r.booked_by_employee_id !== exec) return false;
          if (!term) return true;
          return [r.customer_name, r.policy_number, r.number, invoiceOf(r)?.number, frameOf(r), engineOf(r)]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(term));
        });
      }}
      summary={(rows) => <StageCountChip rows={rows} pipeline={pipeline} stage="insurance" />}
      onBeforeDelete={(r) => guardInsuranceRemoval(r as unknown as { id: string; invoice_id?: string | null })}
      onAfterDelete={(r) => rollbackInsurance(r as unknown as { id: string; invoice_id?: string | null })}
      toolbar={
        <div className="space-y-2 pb-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <Input placeholder="Search customer / policy / invoice / frame" value={q} onChange={(e) => setQ(e.target.value)} />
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
            {showExecutiveColumn && (
              <select
                value={exec}
                onChange={(e) => setExec(e.target.value)}
                className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
              >
                <option value="">All Executives</option>
                {execOptions.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            )}
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={showMoved} onChange={(e) => setShowMoved(e.target.checked)} />
            Show moved on (already registered)
          </label>
        </div>
      }

      formInitial={(r) => ({
        invoice_id: r?.invoice_id ?? "",
        policy_number: r?.policy_number ?? "",
        insurance_date: r?.insurance_date ?? ymd(new Date()),
        agency_name: r?.agency_name ?? "",
        customer_name: r?.customer_name ?? "",
        customer_id: r?.customer_id ?? "",
        dealer_id: r?.dealer_id ?? "",
        location_id: r?.location_id ?? "",
        vehicle_unit_id: r?.vehicle_unit_id ?? "",
        chassis_no: r?.chassis_no ?? "",
        engine_no: r?.engine_no ?? "",
        status: r?.status ?? "applied",
      })}
      transformPayload={(s) => {
        const out: Record<string, unknown> = { ...s };
        for (const k of ["invoice_id", "customer_id", "vehicle_unit_id", "dealer_id", "location_id"]) {
          if (!out[k]) out[k] = null;
        }
        // Applied = papers submitted, no policy yet. Once a policy number exists it becomes Active.
        if (out.status === "applied" && String(out.policy_number ?? "").trim()) {
          out.status = "active";
        }
        return out;
      }}
      renderForm={(s, set) => (
        <>
          <SelectField
            label="From invoice"
            value={s.invoice_id}
            options={invoiceOptions}
            onChange={(v) => {
              const inv = (invoicesQ.data ?? []).find((i) => i.id === v);
              if (!inv) { set({ invoice_id: v }); return; }
              const unit = inv.vehicle_unit_id ? unitById?.get(inv.vehicle_unit_id) : undefined;
              set({
                invoice_id: v,
                customer_name: inv.customer_name,
                customer_id: inv.customer_id ?? "",
                dealer_id: inv.dealer_id ?? "",
                location_id: inv.location_id ?? "",
                vehicle_unit_id: inv.vehicle_unit_id ?? "",
                chassis_no: unit?.frame_number ?? "",
                engine_no: unit?.engine_number ?? "",
                agency_name: inv.insurance_name ?? (s.agency_name as string),
              });
            }}
          />
          <TextField label="Policy number" value={s.policy_number} onChange={(v) => set({ policy_number: v })} required />
          <TextField label="Insurance date" type="date" value={s.insurance_date} onChange={(v) => set({ insurance_date: v })} required />
          <TextField label="Customer name" value={s.customer_name} onChange={(v) => set({ customer_name: v })} required />
          <CustomerSelect workspaceId={wsId} value={s.customer_id as string} onChange={(v) => set({ customer_id: v })} />
          <DealerBranchSelect workspaceId={wsId} dealerId={(s.dealer_id as string) || null} branchId={(s.location_id as string) || null} onChange={(v) => set(v)} />
          <div className="space-y-1">
            <SelectField label="Status" value={s.status} onChange={(v) => set({ status: v })} options={STATUS} allowEmpty={false} />
            <p className="text-[11px] text-muted-foreground">
              Applied = papers submitted to the agency · Active = policy issued · Cancelled = policy cancelled
            </p>
          </div>
        </>
      )}
    />
    <ConvertInvoiceToRegistrationDialog
      open={!!convertRow}
      onOpenChange={(v) => { if (!v) setConvertRow(null); }}
      invoice={invoiceForReg}
    />
    </>
  );
}
