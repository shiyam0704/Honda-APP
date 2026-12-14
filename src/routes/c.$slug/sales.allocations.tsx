import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ClipboardCheck, Plus, ArrowRightCircle, XCircle, ExternalLink, Repeat, Download } from "lucide-react";
import { listSalesRowsPaged, pagedSelect, unwrap } from "@/services/database";
import { AccessGuard } from "@/components/app/AccessGuard";
import { PageHeader } from "@/components/app/PageHeader";
import { DataTable } from "@/components/app/DataTable";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter, scopeRows, isOwnScope } from "@/lib/scope";
import { useWorkspaceFormat } from "@/lib/format";
import { useTableSort } from "@/hooks/use-table-sort";
import { newestFirst, cancelledLast } from "@/lib/list-order";
import { useLocations, locationLabel, shortLocationLabel } from "@/components/app/DealerBranchFields";
import { downloadAllocationsXlsx, type AllocationExportRow } from "@/lib/sales-xlsx";
import { AllocateUnitDialog } from "@/components/sales/AllocateUnitDialog";
import { ConvertAllocationToInvoiceDialog, type AllocationForInvoice } from "@/components/sales/ConvertAllocationToInvoiceDialog";
import { StageCountChip } from "@/components/sales/StageCountChip";
import { PIPELINE_QUERY_KEYS } from "@/lib/stage-rollback";
import { cancelStageRecord } from "@/lib/stage-cancel";
import { usePipelineStages } from "@/lib/pipeline-stage.query";
import { useVehicleCatalog } from "@/components/app/VehicleFields";
import { useSalesEmployees, filterSalesEmployees } from "@/components/app/SalesEmployeeField";

interface Allocation {
  id: string;
  workspace_id: string;
  number: string | null;
  allocation_date: string;
  booking_id: string | null;
  vehicle_unit_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  dealer_id: string | null;
  location_id: string | null;
  frame_number: string | null;
  engine_number: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  booked_by_employee_id: string | null;
  status: string;
  notes: string | null;
  customer_engagement: string | null;
}

const STATUS_TONE: Record<string, string> = {
  allocated: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  invoiced: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  cancelled: "bg-destructive/15 text-destructive",
};

export const Route = createFileRoute("/c/$slug/sales/allocations")({
  head: () => ({
    meta: [
      { title: "Allocation — Smart Work Plus" },
      { name: "description", content: "Allocate real vehicle units with frame and engine numbers to booked customers." },
      { property: "og:title", content: "Allocation — Smart Work Plus" },
      { property: "og:description", content: "Allocate real vehicle units with frame and engine numbers to booked customers." },
    ],
  }),
  component: AllocationsPage,
});

function AllocationsPage() {
  return (
    <AccessGuard require="sales.allocations.view">
      <Inner />
    </AccessGuard>
  );
}

function Inner() {
  const { slug } = Route.useParams();
  const { currentWorkspace, hasPermission, scope: userScope } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();
  const { formatDate } = useWorkspaceFormat();
  const { dealers, branchesByDealer, byId: locById } = useLocations(wsId);
  const showExecutiveColumn = !isOwnScope(userScope);
  const { models, variants, colours } = useVehicleCatalog(wsId);
  const { data: salesEmps = [] } = useSalesEmployees(wsId);
  const modelById = useMemo(() => new Map(models.map((m) => [m.id, m])), [models]);
  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const colourById = useMemo(() => new Map(colours.map((c) => [c.id, c])), [colours]);
  const empById = useMemo(() => new Map(salesEmps.map((e) => [e.id, e])), [salesEmps]);

  const vehicleParts = (r: Allocation) => {
    const variant = r.vehicle_variant_id ? variantById.get(r.vehicle_variant_id) : undefined;
    const model =
      (r.vehicle_model_id ? modelById.get(r.vehicle_model_id) : undefined) ??
      (variant ? modelById.get(variant.vehicle_model_id) : undefined);
    const colour = r.colour_id ? colourById.get(r.colour_id) : undefined;
    return {
      model: model?.name ?? "",
      detail: [variant?.name, colour?.name].filter(Boolean).join(" \u00b7 "),
    };
  };
  const vehicleOf = (r: Allocation) => {
    const { model, detail } = vehicleParts(r);
    return [model, detail].filter(Boolean).join(" \u00b7 ") || "\u2014";
  };

  // Fallback: older allocations were created without the executive — read it off the booking.
  const bookingExecQ = useQuery({
    enabled: !!wsId,
    queryKey: ["booking-exec-map", wsId],
    queryFn: async () =>
      unwrap(
        await pagedSelect<{ id: string; booked_by_employee_id: string | null }>({
          table: "sales_bookings",
          columns: "id, booked_by_employee_id",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "booking-exec-map",
        }),
      ),
  });
  const bookingExecById = useMemo(
    () => new Map((bookingExecQ.data ?? []).map((b) => [b.id, b.booked_by_employee_id])),
    [bookingExecQ.data],
  );
  const execOf = (r: Allocation) => {
    const empId = r.booked_by_employee_id ?? (r.booking_id ? bookingExecById.get(r.booking_id) ?? null : null);
    return (empId ? empById.get(empId)?.name : null) ?? "\u2014";
  };

  const canManage = hasPermission("sales.allocations.manage");
  const canInvoice = hasPermission("sales.invoices.manage");

  const [allocOpen, setAllocOpen] = useState(false);
  const [invoiceRow, setInvoiceRow] = useState<Allocation | null>(null);
  const [changeRow, setChangeRow] = useState<Allocation | null>(null);
  const [q, setQ] = useState("");
  const [dealer, setDealer] = useState("");
  const [branch, setBranch] = useState("");
  const effScope = scopedFilter(userScope, dealer || undefined, branch || undefined);
  const effDealer = effScope.dealerId ?? "";
  const effBranch = effScope.branchId ?? "";
  const [status, setStatus] = useState("");
  const [exec, setExec] = useState("");
  const [showMoved, setShowMoved] = useState(false);
  const pipeline = usePipelineStages(wsId);

  // NOTE: the API caps a response at 1000 rows — page through with listSalesRowsPaged.
  const rows = useQuery({
    enabled: !!wsId,
    queryKey: ["sales_allocations", wsId],
    queryFn: async () =>
      unwrap(
        await listSalesRowsPaged<Allocation>("sales_allocations", wsId!, {
          orderBy: [
            { column: "allocation_date", ascending: false },
            { column: "created_at", ascending: false },
            { column: "id", ascending: true },
          ],
          label: "sales_allocations",
        }),
      ),
  });


  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const scoped = scopeRows((rows.data ?? []) as unknown as Record<string, unknown>[], userScope) as unknown as Allocation[];
    return scoped.filter((r) => {
      if (!showMoved && !pipeline.isCurrent(r.id)) return false;
      if (effDealer && r.dealer_id !== effDealer) return false;
      if (effBranch && r.location_id !== effBranch) return false;
      if (status && r.status !== status) return false;
      if (exec && (r.booked_by_employee_id ?? (r.booking_id ? bookingExecById.get(r.booking_id) ?? null : null)) !== exec) return false;
      if (!term) return true;
      return [r.customer_name, r.customer_phone, r.frame_number, r.engine_number, r.number]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  }, [rows.data, userScope, q, effDealer, effBranch, status, exec, showMoved, pipeline, bookingExecById]);

  const sorter = useTableSort<Allocation>({
    date: (r) => r.allocation_date,
    customer: (r) => r.customer_name,
    vehicle: (r) => vehicleOf(r),
    frame: (r) => r.frame_number,
    engine: (r) => r.engine_number,
    executive: (r) => execOf(r),
    status: (r) => r.status,
  });

  const release = useMutation({
    mutationFn: async ({ row }: { row: Allocation }) => {
      // One shared path: cancel the allocation + its booking and free the unit.
      await cancelStageRecord("allocation", {
        id: row.id,
        status: row.status,
        vehicle_unit_id: row.vehicle_unit_id,
        booking_id: row.booking_id,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sales_allocations"] });
      qc.invalidateQueries({ queryKey: ["allocations-active"] });
      for (const key of PIPELINE_QUERY_KEYS) qc.invalidateQueries({ queryKey: key });
      toast.success("Unit released back to stock — the booking is open again");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const invoiceTarget: AllocationForInvoice | null = invoiceRow
    ? {
        id: invoiceRow.id,
        workspace_id: invoiceRow.workspace_id,
        number: invoiceRow.number,
        booking_id: invoiceRow.booking_id,
        vehicle_unit_id: invoiceRow.vehicle_unit_id,
        booked_by_employee_id: invoiceRow.booked_by_employee_id ?? null,
        customer_name: invoiceRow.customer_name,
        customer_phone: invoiceRow.customer_phone,
        dealer_id: invoiceRow.dealer_id,
        location_id: invoiceRow.location_id,
        frame_number: invoiceRow.frame_number,
        engine_number: invoiceRow.engine_number,
        notes: invoiceRow.notes,
      }
    : null;

  const branchOptions = effDealer ? (branchesByDealer.get(effDealer) ?? []) : [];
  const execOptions = filterSalesEmployees(salesEmps, effDealer || undefined, effBranch || undefined);

  // Exactly what the table shows, in the same order — used for the Excel download.
  const visible = cancelledLast(sorter.sortRows(newestFirst(filtered)));
  const downloadRows = () => {
    const rowsOut: AllocationExportRow[] = visible.map((r) => {
      const variant = r.vehicle_variant_id ? variantById.get(r.vehicle_variant_id) : undefined;
      const model =
        (r.vehicle_model_id ? modelById.get(r.vehicle_model_id) : undefined) ??
        (variant ? modelById.get(variant.vehicle_model_id) : undefined);
      const colour = r.colour_id ? colourById.get(r.colour_id) : undefined;
      return {
        "Allocation date": formatDate(r.allocation_date) ?? "",
        "Allocation no.": r.number ?? "",
        Customer: r.customer_name ?? "",
        Mobile: r.customer_phone ?? "",
        Model: model?.name ?? "",
        Variant: variant?.name ?? "",
        Colour: colour?.name ?? "",
        "Frame no.": r.frame_number ?? "",
        "Engine no.": r.engine_number ?? "",
        Executive: execOf(r) === "\u2014" ? "" : execOf(r),
        Dealer: r.dealer_id ? shortLocationLabel(r.dealer_id, locById, "") : "",
        Branch: r.location_id ? shortLocationLabel(r.location_id, locById, "") : "",
        Status: r.status ?? "",
        "Customer engagement": r.customer_engagement === "fixed" ? "Fixed" : r.customer_engagement === "open" ? "Open" : "",
      };
    });
    downloadAllocationsXlsx(rowsOut);
  };


  return (
    <div>
      <PageHeader
        title={<span className="flex items-center gap-2"><ClipboardCheck className="h-5 w-5 text-primary" /> Allocation</span>}
        subtitle="Assign a real vehicle unit (frame & engine) to a booked customer"
        actions={canManage ? (
          <Button size="sm" className="bg-gradient-primary text-white" onClick={() => setAllocOpen(true)}>
            <Plus className="h-4 w-4" /> New allocation
          </Button>
        ) : undefined}
      />

      <div className="p-4 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          <Input placeholder="Search customer / frame / engine" value={q} onChange={(e) => setQ(e.target.value)} />
          <select
            value={effDealer}
            onChange={(e) => { setDealer(e.target.value); setBranch(""); }}
            className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
          >
            <option value="">All Dealers</option>
            {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
          </select>
          <select
            value={effBranch}
            onChange={(e) => setBranch(e.target.value)}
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
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
          >
            <option value="">All Status</option>
            <option value="allocated">Allocated</option>
            <option value="invoiced">Invoiced</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={showMoved} onChange={(e) => setShowMoved(e.target.checked)} />
          Show moved on (already invoiced / registered)
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <StageCountChip rows={filtered} pipeline={pipeline} stage="allocation" />
          <Button size="sm" variant="outline" onClick={downloadRows} disabled={filtered.length === 0}>
            <Download className="h-4 w-4" /> Download
          </Button>
        </div>

        {rows.isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="No allocations yet"
            description="Allocate a vehicle unit to a confirmed booking to start the invoice flow."
          />
        ) : (
          <DataTable
            columns={[
              { label: "Date", sortKey: "date" },
              { label: "Vehicle", sortKey: "vehicle" },
              { label: "Frame / Engine no.", sortKey: "frame" },
              { label: "Customer", sortKey: "customer" },
              ...(showExecutiveColumn ? [{ label: "Executive", sortKey: "executive" }] : []),
              { label: "Status", sortKey: "status" },
              { label: "Actions" },
            ]}
            sort={sorter.sort}
            onSortChange={sorter.toggleSort}
          >
            {visible.map((r) => (
              <tr key={r.id} className="border-b border-glass-border/60 last:border-0">
                <td className="px-4 py-3 text-xs">{formatDate(r.allocation_date)}</td>
                <td className="px-4 py-3 text-xs">
                  <div>{vehicleParts(r).model || "—"}</div>
                  {vehicleParts(r).detail ? (
                    <div className="text-muted-foreground">{vehicleParts(r).detail}</div>
                  ) : null}
                  <div className="mt-1 text-[10px] font-medium uppercase text-muted-foreground">
                    {r.customer_engagement === "fixed" ? "Fixed" : r.customer_engagement === "open" ? "Open" : "—"}
                  </div>
                </td>
                <td className="px-4 py-3 font-mono text-xs">
                  <div>{r.frame_number ?? "—"}</div>
                  <div className="text-muted-foreground">{r.engine_number ?? ""}</div>
                </td>

                <td className="px-4 py-3">
                  <div className="font-medium">{r.customer_name}</div>
                  {r.customer_phone ? (
                    <a href={`tel:${r.customer_phone}`} className="text-xs text-muted-foreground hover:text-primary hover:underline">
                      {r.customer_phone}
                    </a>
                  ) : null}
                </td>
                {showExecutiveColumn && <td className="px-4 py-3 text-xs">{execOf(r)}</td>}
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_TONE[r.status] ?? "bg-muted text-muted-foreground"}`}>
                    {r.status}
                  </span>
                </td>

                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.vehicle_unit_id && (
                      <Button asChild size="sm" variant="ghost">
                        <Link to="/c/$slug/stocks/units/$unitId" params={{ slug, unitId: r.vehicle_unit_id }}>
                          <ExternalLink className="h-4 w-4" /> Unit
                        </Link>
                      </Button>
                    )}
                    {canInvoice && r.status === "allocated" && (
                      <Button size="sm" variant="outline" onClick={() => setInvoiceRow(r)}>
                        <ArrowRightCircle className="h-4 w-4" /> Invoice
                      </Button>
                    )}
                    {canManage && r.status === "allocated" && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => setChangeRow(r)}>
                          <Repeat className="h-4 w-4" /> Change unit
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => release.mutate({ row: r })}>
                          <XCircle className="h-4 w-4" /> Cancel
                        </Button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </div>

      <AllocateUnitDialog open={allocOpen} onOpenChange={setAllocOpen} workspaceId={wsId} />
      <AllocateUnitDialog
        open={!!changeRow}
        onOpenChange={(v) => { if (!v) setChangeRow(null); }}
        workspaceId={wsId}
        allocation={changeRow}
      />
      <ConvertAllocationToInvoiceDialog
        open={!!invoiceRow}
        onOpenChange={(v) => { if (!v) setInvoiceRow(null); }}
        allocation={invoiceTarget}
      />
    </div>
  );
}
