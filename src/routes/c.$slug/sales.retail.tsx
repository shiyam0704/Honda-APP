import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { zodValidator, fallback } from "@/lib/zod-search";
import { z } from "zod";
import { BadgeCheck, Search as SearchIcon } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { AccessGuard } from "@/components/app/AccessGuard";
import { DataTable } from "@/components/app/DataTable";
import { Input } from "@/components/ui/input";
import { pagedSelect, unwrap } from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter, scopedEmployeeId } from "@/lib/scope";
import { useTableSort } from "@/hooks/use-table-sort";
import { newestFirst } from "@/lib/list-order";
import { shortLocationLabel, useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { useVehicleCatalog } from "@/components/app/VehicleFields";
import { isSold } from "@/lib/stock-fields";
import { salesBranchOf } from "@/lib/sales-branch";
import { normalizeRegistrationStatus } from "@/lib/registration-status";
import { NOT_LIVE_INVOICE_STATUSES } from "@/lib/record-status";

const searchSchema = z.object({
  q: fallback(z.string().optional(), undefined),
  category: fallback(z.string().optional(), undefined),
  colourGroup: fallback(z.string().optional(), undefined),
});

export const Route = createFileRoute("/c/$slug/sales/retail")({
  head: () => ({
    meta: [
      { title: "Retail Units — Smart Work Plus" },
      { name: "description", content: "Invoiced and retailed vehicle units with frame, engine, customer and branch details." },
      { property: "og:title", content: "Retail Units — Smart Work Plus" },
      { property: "og:description", content: "Invoiced and retailed vehicle units with frame, engine, customer and branch details." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: zodValidator(searchSchema),
  component: () => (
    <AccessGuard require="sales.retail.view">
      <RetailUnitsPage />
    </AccessGuard>
  ),
});

type RetailRow = {
  id: string;
  dealer_id: string | null;
  location_id: string | null;
  sold_location_id: string | null;
  exe_employee_id: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  frame_number: string | null;
  engine_number: string | null;
  model_name: string | null;
  model_variant: string | null;
  colour_name: string | null;
  vehicle_status: string | null;
  sub_status: string | null;
  customer_name: string | null;
  exe_name: string | null;
  sold_date: string | null;
  booking_date: string | null;
  archived_at: string | null;
};

type InvoiceLite = {
  id: string;
  number: string | null;
  invoice_date: string | null;
  vehicle_unit_id: string | null;
  dealer_id: string | null;
  location_id: string | null;
  booked_by_employee_id: string | null;
  exe_name: string | null;
};

type Stage = "none" | "invoiced" | "insured" | "registered";
type StageFilter = Stage | "all";

const STAGE_ORDER: Record<Stage, number> = { none: 0, invoiced: 1, insured: 2, registered: 3 };
const STAGE_LABEL: Record<Stage, string> = {
  none: "Not invoiced",
  invoiced: "Invoiced",
  insured: "Insured",
  registered: "Registered",
};
const STAGE_TONE: Record<Stage, string> = {
  none: "bg-muted text-muted-foreground",
  invoiced: "bg-primary/10 text-primary",
  insured: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  registered: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
};

function Select({ value, onChange, children }: { value: string; onChange: (v: string) => void; children: React.ReactNode }) {

  return (
    <select
      className="h-9 w-full rounded-md border border-input bg-background text-foreground px-2 text-sm"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {children}
    </select>
  );
}

function RetailUnitsPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const patch = (p: Record<string, string | undefined>) =>
    navigate({ search: (prev: Record<string, unknown>) => ({ ...prev, ...p }) });

  const { currentWorkspace, scope: userScope } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { byId, dealers, branchesByDealer } = useLocations(wsId);
  const { models, variants, colours, categories, colourGroups } = useVehicleCatalog(wsId);

  const [dealer, setDealer] = useState("");
  const [branch, setBranch] = useState("");
  const effScope = scopedFilter(userScope, dealer || undefined, branch || undefined);
  const effDealer = effScope.dealerId ?? "";
  const effBranch = effScope.branchId ?? "";
  const [model, setModel] = useState("");
  const [variant, setVariant] = useState("");
  const [colour, setColour] = useState("");
  const [stage, setStage] = useState<StageFilter>("all");
  const [exec, setExec] = useState("");


  const categoryId = search.category ?? "";
  const colourGroupId = search.colourGroup ?? "";
  const q = (search.q ?? "").trim().toLowerCase();

  const modelById = useMemo(() => new Map(models.map((m) => [m.id, m])), [models]);
  const colourById = useMemo(() => new Map(colours.map((c) => [c.id, c])), [colours]);

  const units = useQuery({
    queryKey: ["retail-units", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<RetailRow>({
          table: "vehicle_units",
          columns:
            "id, dealer_id, location_id, sold_location_id, exe_employee_id, vehicle_model_id, vehicle_variant_id, colour_id, frame_number, engine_number, model_name, model_variant, colour_name, vehicle_status, sub_status, customer_name, exe_name, sold_date, booking_date, archived_at",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "is", column: "archived_at", value: null },
          ],
          orderBy: { column: "id", ascending: true },
          label: "retail-units",
        }),
      ),
  });

  const invoices = useQuery({
    queryKey: ["retail-invoices", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<InvoiceLite>({
          table: "sales_invoices",
          columns: "id, number, invoice_date, vehicle_unit_id, dealer_id, location_id, booked_by_employee_id, exe_name",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "is", column: "archived_at", value: null },
            { op: "not", column: "status", notOp: "in", value: NOT_LIVE_INVOICE_STATUSES },
          ],
          orderBy: { column: "id", ascending: true },
          label: "retail-invoices",
        }),
      ),
  });

  const employees = useQuery({
    queryKey: ["retail-employees", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<{ id: string; name: string | null; location_id: string | null }>({
          table: "employees",
          columns: "id, name, location_id",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "retail-employees",
        }),
      ),
  });

  const empBranchById = useMemo(
    () => new Map((employees.data ?? []).map((e) => [e.id, e.location_id ?? null])),
    [employees.data],
  );

  const empNameById = useMemo(
    () => new Map((employees.data ?? []).map((e) => [e.id, (e.name ?? "").trim()])),
    [employees.data],
  );

  const registrations = useQuery({
    queryKey: ["retail-registrations", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<{ id: string; chassis_no: string | null; permanent_reg_no: string | null; status: string | null }>({
          table: "sales_registrations",
          columns: "id, chassis_no, permanent_reg_no, status",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "is", column: "archived_at", value: null },
          ],
          orderBy: { column: "id", ascending: true },
          label: "retail-registrations",
        }),
      ),
  });

  /** Permanent reg no by frame number — only for registrations marked Registered. */
  const regByFrame = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of registrations.data ?? []) {
      const frame = (r.chassis_no ?? "").trim().toUpperCase();
      if (!frame) continue;
      if (normalizeRegistrationStatus(r.status) !== "registered") continue;
      if (!m.has(frame)) m.set(frame, (r.permanent_reg_no ?? "").trim());
    }
    return m;
  }, [registrations.data]);

  const regNoOf = useMemo(
    () => (u: RetailRow) => regByFrame.get((u.frame_number ?? "").trim().toUpperCase()) ?? "",
    [regByFrame],
  );

  const isRegistered = useMemo(
    () => (u: RetailRow) => regByFrame.has((u.frame_number ?? "").trim().toUpperCase()),
    [regByFrame],
  );

  const invoiceByUnit = useMemo(() => {
    const m = new Map<string, InvoiceLite>();
    for (const inv of invoices.data ?? []) {
      if (inv.vehicle_unit_id && !m.has(inv.vehicle_unit_id)) m.set(inv.vehicle_unit_id, inv);
    }
    return m;
  }, [invoices.data]);

  /**
   * Executive of the sale: prefer the invoice's linked employee, then the invoice's
   * own text, then the unit's linked employee, and only last the imported unit text.
   */
  const execOf = useMemo(
    () => (u: RetailRow) => {
      const inv = invoiceByUnit.get(u.id);
      const fromInvoiceEmp = inv?.booked_by_employee_id ? empNameById.get(inv.booked_by_employee_id) : "";
      const fromUnitEmp = u.exe_employee_id ? empNameById.get(u.exe_employee_id) : "";
      return (
        fromInvoiceEmp ||
        (inv?.exe_name ?? "").trim() ||
        fromUnitEmp ||
        (u.exe_name ?? "").trim() ||
        ""
      );
    },
    [invoiceByUnit, empNameById],
  );


  const insurances = useQuery({
    queryKey: ["retail-insurances", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<{ id: string; invoice_id: string | null; vehicle_unit_id: string | null; chassis_no: string | null; status: string | null }>({
          table: "sales_insurances",
          columns: "id, invoice_id, vehicle_unit_id, chassis_no, status",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "retail-insurances",
        }),
      ),
  });

  /** Units / invoices / frames covered by a non-cancelled insurance record. */
  const insured = useMemo(() => {
    const units = new Set<string>();
    const invoiceIds = new Set<string>();
    const frames = new Set<string>();
    for (const r of insurances.data ?? []) {
      if ((r.status ?? "").trim().toLowerCase() === "cancelled") continue;
      if (r.vehicle_unit_id) units.add(r.vehicle_unit_id);
      if (r.invoice_id) invoiceIds.add(r.invoice_id);
      const frame = (r.chassis_no ?? "").trim().toUpperCase();
      if (frame) frames.add(frame);
    }
    return { units, invoiceIds, frames };
  }, [insurances.data]);

  const isInsured = useMemo(
    () => (u: RetailRow) => {
      if (insured.units.has(u.id)) return true;
      const inv = invoiceByUnit.get(u.id);
      if (inv && insured.invoiceIds.has(inv.id)) return true;
      const frame = (u.frame_number ?? "").trim().toUpperCase();
      return !!frame && insured.frames.has(frame);
    },
    [insured, invoiceByUnit],
  );

  // Stage type declared at module scope.
  const stageOf = useMemo(
    () =>
      (u: RetailRow): Stage => {
        if (isRegistered(u)) return "registered";
        if (isInsured(u)) return "insured";
        return invoiceByUnit.has(u.id) ? "invoiced" : "none";
      },
    [isRegistered, isInsured, invoiceByUnit],
  );


  /** Retail is credited to the invoicing dealer and the sales executive's branch. */
  const attribution = useMemo(() => {
    return (u: RetailRow) => {
      const inv = invoiceByUnit.get(u.id) ?? null;
      const dealerId = inv?.dealer_id ?? u.dealer_id;
      const salesBranch =
        salesBranchOf(inv, empBranchById, u.sold_location_id ?? u.location_id) ?? null;
      const date = inv?.invoice_date ?? u.sold_date ?? null;
      return { inv, dealerId, salesBranch, invoiceBranch: inv?.location_id ?? null, date };
    };
  }, [invoiceByUnit, empBranchById]);

  const sold = useMemo(
    () => (units.data ?? []).filter((u) => isSold(u.vehicle_status) || isSold(u.sub_status)),
    [units.data],
  );

  const ownEmployeeId = scopedEmployeeId(userScope);

  /** Stable key for the executive of a sale: employee id when known, else the name. */
  const execKeyOf = useMemo(
    () => (u: RetailRow) => {
      const inv = invoiceByUnit.get(u.id) ?? null;
      const id = inv?.booked_by_employee_id ?? u.exe_employee_id ?? null;
      if (id) return `id:${id}`;
      const name = execOf(u).trim().toLowerCase();
      return name ? `name:${name}` : "";
    },
    [invoiceByUnit, execOf],
  );

  /** All filters except the executive one — used to build the executive options. */
  const rowsPreExec = useMemo(() => {
    let arr = sold;
    if (ownEmployeeId) {
      arr = arr.filter((u) => {
        const inv = invoiceByUnit.get(u.id) ?? null;
        const owner = inv?.booked_by_employee_id ?? u.exe_employee_id ?? null;
        return owner === ownEmployeeId;
      });
    }
    if (effDealer) arr = arr.filter((u) => attribution(u).dealerId === effDealer);
    if (effBranch) arr = arr.filter((u) => attribution(u).salesBranch === effBranch);
    if (categoryId) arr = arr.filter((u) => (u.vehicle_model_id ? modelById.get(u.vehicle_model_id)?.category_id === categoryId : false));
    if (model) arr = arr.filter((u) => u.vehicle_model_id === model);
    if (variant) arr = arr.filter((u) => u.vehicle_variant_id === variant);
    if (colourGroupId) arr = arr.filter((u) => (u.colour_id ? colourById.get(u.colour_id)?.colour_group_id === colourGroupId : false));
    if (colour) arr = arr.filter((u) => u.colour_id === colour);
    if (q) {
      arr = arr.filter((u) =>
        [u.frame_number, u.engine_number, u.customer_name, u.model_name, u.model_variant, u.colour_name, execOf(u), regNoOf(u)]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(q),
      );
    }
    return arr.slice().sort((a, b) => {
      const da = attribution(a).date ?? "";
      const db = attribution(b).date ?? "";
      if (da !== db) return db.localeCompare(da);
      const na = invoiceByUnit.get(a.id)?.number ?? "";
      const nb = invoiceByUnit.get(b.id)?.number ?? "";
      return nb.localeCompare(na);
    });
  }, [sold, ownEmployeeId, invoiceByUnit, effDealer, effBranch, categoryId, model, variant, colourGroupId, colour, q, modelById, colourById, attribution, regNoOf, execOf]);

  const execOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of rowsPreExec) {
      const key = execKeyOf(u);
      if (!key) continue;
      if (!m.has(key)) m.set(key, execOf(u) || "—");
    }
    return [...m.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [rowsPreExec, execKeyOf, execOf]);

  const execValid = !exec || execOptions.some((o) => o.value === exec);
  const effExec = execValid ? exec : "";

  const rows = useMemo(
    () => (effExec ? rowsPreExec.filter((u) => execKeyOf(u) === effExec) : rowsPreExec),
    [rowsPreExec, effExec, execKeyOf],
  );

  const stageCounts = useMemo(() => {
    const c = { none: 0, invoiced: 0, insured: 0, registered: 0 } as Record<Stage, number>;
    for (const r of rows) c[stageOf(r)]++;
    return c;
  }, [rows, stageOf]);

  const totalInvoiced = stageCounts.invoiced + stageCounts.insured + stageCounts.registered;
  const insuranceDone = stageCounts.insured + stageCounts.registered;
  const insurancePending = totalInvoiced - insuranceDone;
  const registrationPending = totalInvoiced - stageCounts.registered;
  const pct = (n: number) => (totalInvoiced ? Math.round((n / totalInvoiced) * 100) : 0);

  const visibleRows = useMemo(
    () => (stage === "all" ? rows : rows.filter((r) => stageOf(r) === stage)),
    [rows, stage, stageOf],
  );

  const sorter = useTableSort<(typeof rows)[number]>({
    frame: (u) => u.frame_number,
    model: (u) => [u.model_name, u.model_variant, u.colour_name].filter(Boolean).join(" "),
    customer: (u) => u.customer_name,
    executive: (u) => execOf(u),
    invoice: (u) => invoiceByUnit.get(u.id)?.number ?? "",
    regno: (u) => regNoOf(u),
    stage: (u) => STAGE_ORDER[stageOf(u)],
    branch: (u) => shortLocationLabel(attribution(u).salesBranch ?? attribution(u).dealerId, byId),
  });


  const branchOptions = effDealer ? branchesByDealer.get(effDealer) ?? [] : [];
  const variantOptions = model ? variants.filter((v) => v.vehicle_model_id === model) : variants;
  const colourOptions = colourGroupId ? colours.filter((c) => c.colour_group_id === colourGroupId) : colours;
  const modelOptions = categoryId ? models.filter((m) => m.category_id === categoryId) : models;

  return (
    <div>
      <PageHeader
        title={<span className="flex items-center gap-2"><BadgeCheck className="h-5 w-5 text-primary" /> Retail Units</span>}
        subtitle="Units that left stock — invoiced & retailed vehicles with frame and engine details"
      />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Kpi label="Total invoiced" value={totalInvoiced} />
          <Kpi
            label="Insurance pending"
            value={insurancePending}
            hint={`${pct(insuranceDone)}% done of ${totalInvoiced} invoiced`}
            progress={pct(insuranceDone)}
            pending
          />
          <Kpi
            label="Registration pending"
            value={registrationPending}
            hint={`${pct(stageCounts.registered)}% done of ${totalInvoiced} invoiced`}
            progress={pct(stageCounts.registered)}
            pending
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <Select value={stage} onChange={(v) => setStage(v as StageFilter)}>
            <option value="all">All stages ({rows.length})</option>
            <option value="invoiced">{STAGE_LABEL.invoiced} ({stageCounts.invoiced})</option>
            <option value="insured">{STAGE_LABEL.insured} ({stageCounts.insured})</option>
            <option value="registered">{STAGE_LABEL.registered} ({stageCounts.registered})</option>
            {stageCounts.none > 0 && <option value="none">{STAGE_LABEL.none} ({stageCounts.none})</option>}
          </Select>
          <Select value={effDealer} onChange={(v) => { setDealer(v); setBranch(""); setExec(""); }}>
            <option value="">All dealers</option>
            {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
          </Select>
          <Select value={effBranch} onChange={(v) => { setBranch(v); setExec(""); }}>
            <option value="">All branches</option>
            {branchOptions.map((b) => <option key={b.id} value={b.id}>{locationLabel(b)}</option>)}
          </Select>
          <Select value={effExec} onChange={setExec}>
            <option value="">All executives</option>
            {execOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          <Select value={categoryId} onChange={(v) => { patch({ category: v || undefined }); setModel(""); setVariant(""); }}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Select value={model} onChange={(v) => { setModel(v); setVariant(""); }}>
            <option value="">All models</option>
            {modelOptions.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
          <Select value={variant} onChange={setVariant}>
            <option value="">All variants</option>
            {variantOptions.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </Select>
          <Select value={colourGroupId} onChange={(v) => { patch({ colourGroup: v || undefined }); setColour(""); }}>
            <option value="">All colour groups</option>
            {colourGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </Select>
          <Select value={colour} onChange={setColour}>
            <option value="">All colours</option>
            {colourOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <div className="relative">
            <SearchIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              className="h-9 pl-8"
              placeholder="Frame, engine, customer…"
              value={search.q ?? ""}
              onChange={(e) => patch({ q: e.target.value || undefined })}
            />
          </div>
        </div>

        {units.isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : visibleRows.length === 0 ? (
          <div className="text-sm text-muted-foreground">No retail units for this selection.</div>
        ) : (
          <DataTable
            columns={[
              { label: "Frame / Engine", sortKey: "frame" },
              { label: "Model / Variant / Colour", sortKey: "model" },
              { label: "Customer", sortKey: "customer" },
              { label: "Executive", sortKey: "executive" },
              { label: "Invoice", sortKey: "invoice" },
              { label: "Reg No", sortKey: "regno" },
              { label: "Stage", sortKey: "stage" },
              { label: "Dealer / Sales branch", sortKey: "branch" },
            ]}
            sort={sorter.sort}
            onSortChange={sorter.toggleSort}
          >
            {sorter.sortRows(newestFirst(visibleRows)).map((u) => {

              const inv = invoiceByUnit.get(u.id);
              return (
                <tr key={u.id} className="border-b border-glass-border/60 last:border-0 hover:bg-muted/30">
                  <td className="px-4 py-2.5 text-xs font-mono">
                    <Link to="/c/$slug/stocks/units/$unitId" params={{ slug, unitId: u.id }} className="hover:underline">
                      <div>{u.frame_number ?? "—"}</div>
                      <div className="text-muted-foreground">{u.engine_number ?? "—"}</div>
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-sm">
                    <div className="font-medium">{u.model_name ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">
                      {[u.model_variant, u.colour_name].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-sm">{u.customer_name ?? "—"}</td>
                  <td className="px-4 py-2.5 text-sm text-muted-foreground">{execOf(u) || "—"}</td>
                  <td className="px-4 py-2.5 text-xs">
                    <div>{inv?.number ?? "—"}</div>
                    <div className="text-muted-foreground">{inv?.invoice_date ?? ""}</div>
                  </td>
                  <td className="px-4 py-2.5 text-xs font-mono">{regNoOf(u) || "—"}</td>
                  <td className="px-4 py-2.5 text-xs">
                    <span className={`rounded-full px-2 py-0.5 font-medium ${STAGE_TONE[stageOf(u)]}`}>
                      {STAGE_LABEL[stageOf(u)]}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-xs">
                    <div>{shortLocationLabel(attribution(u).salesBranch ?? attribution(u).dealerId, byId)}</div>
                    {attribution(u).invoiceBranch && attribution(u).invoiceBranch !== attribution(u).salesBranch && (
                      <div className="text-[11px] text-muted-foreground">
                        Invoiced at {shortLocationLabel(attribution(u).invoiceBranch, byId)}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </DataTable>
        )}
      </div>
    </div>
  );
}

function Kpi({ label, value, hint, progress, pending }: { label: string; value: number; hint?: string; progress?: number; pending?: boolean }) {
  return (
    <div className="glass rounded-2xl p-4 shadow-card">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-semibold ${pending && value > 0 ? "text-amber-600 dark:text-amber-400" : ""}`}>{value}</div>
      {hint && <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div>}
      {progress != null && (
        <div className="mt-2 h-1.5 w-full rounded-full bg-muted overflow-hidden">
          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </div>
      )}
    </div>
  );
}

