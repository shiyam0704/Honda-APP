import { useMemo, useState } from "react";
import { FileBadge } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pagedSelect, unwrap, updateSalesRow } from "@/services/database";
import { invalidateModuleCache } from "@/lib/smart-cache";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { CrudPage } from "@/components/app/CrudPage";
import { TextField, SelectField, TextArea } from "@/components/app/FormFields";
import { useWorkspace } from "@/hooks/use-workspace";
import { CustomerSelect } from "@/components/sales/CustomerField";
import { useWorkspaceFormat } from "@/lib/format";
import { DealerBranchSelect, shortLocationLabel, useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { useSalesEmployees, filterSalesEmployees } from "@/components/app/SalesEmployeeField";
import { isOwnScope, scopedFilter } from "@/lib/scope";
import { toast } from "sonner";
import type { ReactNode } from "react";
import { DEFAULT_REGISTRATION_STATUS, REGISTRATION_STATUS_HINT, REGISTRATION_STATUS_OPTIONS, normalizeRegistrationStatus } from "@/lib/registration-status";
import { ymd } from "@/lib/dashboard";
import { CancelStageButton } from "@/components/sales/CancelStageButton";
import { Badge } from "@/components/ui/badge";
import { INSURANCE_PENDING_MESSAGE, capRegistrationStatus } from "@/lib/registration-insurance";

interface Registration {
  id: string; number: string | null; registration_date: string;
  customer_name: string; customer_id: string | null;
  dealer_id: string | null; location_id: string | null;
  invoice_id: string | null; vehicle_unit_id: string | null;
  booked_by_employee_id: string | null;
  chassis_no: string | null; engine_no: string | null;
  permanent_reg_no: string | null;
  rto_office: string | null; status: string; notes: string | null;
}

interface InvoiceLite { id: string; number: string | null; invoice_date: string }
interface UnitLite { id: string; frame_number: string; engine_number: string | null }

const STATUS = REGISTRATION_STATUS_OPTIONS;

export function RegistrationsList({
  title = "Registrations",
  subtitle = "RTO / vehicle registration",
  toolbar,
}: {
  title?: string;
  subtitle?: string;
  toolbar?: ReactNode;
}) {
  const { currentWorkspace, scope: userScope, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { formatDate } = useWorkspaceFormat();
  const { byId, dealers, branchesByDealer } = useLocations(wsId);
  const [showCompleted, setShowCompleted] = useState(false);
  const queryClient = useQueryClient();
  const canManage = hasPermission("sales.registrations.manage");

  const showExecutiveColumn = !isOwnScope(userScope);
  const { data: salesEmps = [] } = useSalesEmployees(wsId);
  const empById = useMemo(() => new Map(salesEmps.map((e) => [e.id, e])), [salesEmps]);
  const [q, setQ] = useState("");
  const [dealer, setDealer] = useState("");
  const [branch, setBranch] = useState("");
  const [exec, setExec] = useState("");
  const [insFilter, setInsFilter] = useState<"" | "pending" | "insured">("");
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
    queryKey: ["registration-invoices", wsId],
    queryFn: async () =>
      unwrap(
        await pagedSelect<InvoiceLite>({
          table: "sales_invoices",
          columns: "id, number, invoice_date",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "invoice_date", ascending: false },
          label: "registration-invoices",
        }),
      ),
  });
  const invoiceById = useMemo(
    () => new Map((invoicesQ.data ?? []).map((i) => [i.id, i] as const)),
    [invoicesQ.data],
  );

  const unitsQ = useQuery({
    enabled: !!wsId,
    queryKey: ["registration-units", wsId],
    queryFn: async () => {
      const data = unwrap(
        await pagedSelect<UnitLite>({
          table: "vehicle_units",
          columns: "id, frame_number, engine_number",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "registration-units",
        }),
      );
      return new Map(data.map((u) => [u.id, u] as const));
    },
  });
  const unitById = unitsQ.data;

  const insuranceQ = useQuery({
    enabled: !!wsId,
    queryKey: ["registration-insurances", wsId],
    queryFn: async () => {
      const data = unwrap(
        await pagedSelect<{ invoice_id: string | null; vehicle_unit_id: string | null; chassis_no: string | null }>({
          table: "sales_insurances",
          columns: "id, invoice_id, vehicle_unit_id, chassis_no",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "not", column: "status", notOp: "in", value: "(cancelled,canceled,void,voided,draft)" },
          ],
          orderBy: { column: "id", ascending: true },
          label: "registration-insurances",
        }),
      );
      return {
        inv: new Set(data.map((d) => d.invoice_id).filter(Boolean) as string[]),
        unit: new Set(data.map((d) => d.vehicle_unit_id).filter(Boolean) as string[]),
        frame: new Set(data.map((d) => (d.chassis_no ?? "").trim().toUpperCase()).filter(Boolean)),
      };
    },
  });

  const invoiceOf = (r: Registration) => (r.invoice_id ? invoiceById.get(r.invoice_id) : undefined);
  const frameOf = (r: Registration) =>
    r.chassis_no?.trim() || (r.vehicle_unit_id ? unitById?.get(r.vehicle_unit_id)?.frame_number : "") || "";
  const engineOf = (r: Registration) =>
    r.engine_no?.trim() || (r.vehicle_unit_id ? unitById?.get(r.vehicle_unit_id)?.engine_number : "") || "";
  const execOf = (r: Registration) =>
    r.booked_by_employee_id ? empById.get(r.booked_by_employee_id)?.name ?? "—" : "—";

  const isInsurancePending = (r: Registration): boolean => {
    const ins = insuranceQ.data;
    if (!ins || normalizeRegistrationStatus(r.status) === "cancelled") return false;
    if (r.invoice_id && ins.inv.has(r.invoice_id)) return false;
    if (r.vehicle_unit_id && ins.unit.has(r.vehicle_unit_id)) return false;
    const f = frameOf(r).trim().toUpperCase();
    return !(f && ins.frame.has(f));
  };

  const changeStatus = async (r: Registration, value: string) => {
    if (isInsurancePending(r) && capRegistrationStatus(value, false) !== value) {
      toast.error(INSURANCE_PENDING_MESSAGE);
      return;
    }
    const res = await updateSalesRow("sales_registrations", r.id, { status: value });
    if (!res.ok) { toast.error(res.error?.message ?? "Failed to update status"); return; }
    toast.success("Status updated");
    queryClient.invalidateQueries({ queryKey: ["sales_registrations", wsId] });
    void invalidateModuleCache(queryClient, ["registrations", "invoices", "bookings", "allocations"], wsId);
  };

  return (
    <CrudPage<Registration>
      title={title}
      subtitle={subtitle}
      icon={FileBadge}
      table="sales_registrations"
      viewPerm="sales.registrations.view"
      managePerm="sales.registrations.manage"
      transformRows={(rows) => {
        const term = q.trim().toLowerCase();
        return rows.filter((r) => {
          if (insFilter === "pending" && !isInsurancePending(r)) return false;
          if (insFilter === "insured" && isInsurancePending(r)) return false;
          // The insurance-pending view shows every status so already-registered vehicles surface too.
          if (insFilter !== "pending" && !showCompleted && normalizeRegistrationStatus(r.status) === "registered") return false;
          if (effDealer && r.dealer_id !== effDealer) return false;
          if (effBranch && r.location_id !== effBranch) return false;
          if (exec && r.booked_by_employee_id !== exec) return false;
          if (!term) return true;
          return [r.customer_name, r.permanent_reg_no, r.number, invoiceOf(r)?.number, frameOf(r), engineOf(r)]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(term));
        });
      }}
      toolbar={
        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <Input placeholder="Search customer / reg no / invoice / frame" value={q} onChange={(e) => setQ(e.target.value)} />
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
          <div className="flex flex-wrap items-center gap-3">
            {toolbar}
            <select
              value={insFilter}
              onChange={(e) => setInsFilter(e.target.value as "" | "pending" | "insured")}
              className="h-9 rounded-md border border-input bg-background text-foreground px-3 text-sm"
              aria-label="Insurance filter"
            >
              <option value="">All insurance</option>
              <option value="pending">Insurance pending</option>
              <option value="insured">Insured</option>
            </select>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Switch checked={showCompleted} onCheckedChange={setShowCompleted} />
              Show completed (Registered)
            </label>
          </div>
        </div>
      }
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
        { header: "Customer Name", cell: (r) => <span className="font-medium">{r.customer_name}</span>, sortValue: (r) => r.customer_name },
        { header: "Reg Date", cell: (r) => <span className="text-xs">{formatDate(r.registration_date)}</span>, sortValue: (r) => r.registration_date },
        { header: "Reg No", cell: (r) => <span className="text-xs font-mono">{r.permanent_reg_no ?? "—"}</span>, sortValue: (r) => r.permanent_reg_no ?? "" },
        ...(showExecutiveColumn
          ? [{
              header: "Executive",
              cell: (r: Registration) => <span className="text-xs">{execOf(r)}</span>,
              sortValue: (r: Registration) => execOf(r),
            }]
          : []),
        {
          header: "Status",
          cell: (r) => (
            <div className="flex flex-col items-start gap-1">
            {canManage ? (
              <select
                value={normalizeRegistrationStatus(r.status)}
                onChange={(e) => changeStatus(r, e.target.value)}
                className="h-8 rounded-md border border-input bg-background text-foreground px-2 text-xs"
              >
                {STATUS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            ) : (
              <span className="text-xs">{STATUS.find((s) => s.value === normalizeRegistrationStatus(r.status))?.label}</span>
            )}
            {isInsurancePending(r) && (
              <Badge variant="destructive" className="text-[10px] px-1.5 py-0" title={INSURANCE_PENDING_MESSAGE}>Insurance pending</Badge>
            )}
            </div>
          ),
          sortValue: (r) => r.status,
        },
        {
          header: "Cancel",
          cell: (r) =>
            canManage ? (
              <CancelStageButton stage="registration" row={{ id: r.id, status: r.status, invoice_id: r.invoice_id }} />
            ) : <span className="text-xs text-muted-foreground">—</span>,
        },
      ]}
      formInitial={(r) => ({
        number: r?.number ?? "",
        registration_date: r?.registration_date ?? ymd(new Date()),
        customer_name: r?.customer_name ?? "",
        customer_id: r?.customer_id ?? "",
        dealer_id: r?.dealer_id ?? "", location_id: r?.location_id ?? "",
        chassis_no: r?.chassis_no ?? "", engine_no: r?.engine_no ?? "",
        permanent_reg_no: r?.permanent_reg_no ?? "",
        rto_office: r?.rto_office ?? "", status: normalizeRegistrationStatus(r?.status) || DEFAULT_REGISTRATION_STATUS, notes: r?.notes ?? "",
      })}
      transformPayload={(s) => ({ ...s, customer_id: (s.customer_id as string) || null })}
      renderForm={(s, set) => (
        <>
          <TextField label="Reference number" value={s.number} onChange={(v) => set({ number: v })} />
          <TextField label="Date" type="date" value={s.registration_date} onChange={(v) => set({ registration_date: v })} required />
          <TextField label="Customer name" value={s.customer_name} onChange={(v) => set({ customer_name: v })} required />
          <CustomerSelect workspaceId={wsId} value={s.customer_id as string} onChange={(v) => set({ customer_id: v })} />
          <DealerBranchSelect workspaceId={wsId} dealerId={(s.dealer_id as string) || null} branchId={(s.location_id as string) || null} onChange={(v) => set(v)} />
          <TextField label="Frame number" value={s.chassis_no} onChange={(v) => set({ chassis_no: v })} />
          <TextField label="Engine number" value={s.engine_no} onChange={(v) => set({ engine_no: v })} />
          <TextField label="Permanent reg no" value={s.permanent_reg_no} onChange={(v) => set({ permanent_reg_no: v })} />
          <TextField label="RTO office" value={s.rto_office} onChange={(v) => set({ rto_office: v })} />
          <SelectField label="Status" value={s.status} onChange={(v) => set({ status: v })} options={STATUS} allowEmpty={false} />
          <p className="text-xs text-muted-foreground">{REGISTRATION_STATUS_HINT}</p>
          <TextArea label="Notes" value={s.notes} onChange={(v) => set({ notes: v })} />
        </>
      )}
    />
  );
}
