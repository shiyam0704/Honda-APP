import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { locationLabel } from "@/components/app/DealerBranchFields";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { zodValidator, fallback } from "@/lib/zod-search";
import { z } from "zod";
import { CalendarCheck, ArrowRightCircle, ClipboardCheck, Download } from "lucide-react";
import { useLocations, shortLocationLabel } from "@/components/app/DealerBranchFields";
import { downloadBookingsXlsx, type BookingExportRow } from "@/lib/sales-xlsx";
import { CrudPage } from "@/components/app/CrudPage";
import { SelectField } from "@/components/app/FormFields";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/hooks/use-workspace";
import { useWorkspaceFormat } from "@/lib/format";
import { listSalesRowsPaged, pagedSelect, unwrap, updateSalesRow } from "@/services/database";
import { Button } from "@/components/ui/button";
import { AllocateUnitDialog, type BookingLite } from "@/components/sales/AllocateUnitDialog";
import { ConvertAllocationToInvoiceDialog, type AllocationForInvoice } from "@/components/sales/ConvertAllocationToInvoiceDialog";
import { useVehicleCatalog } from "@/components/app/VehicleFields";
import { useSalesEmployees, filterSalesEmployees } from "@/components/app/SalesEmployeeField";
import { isOwnScope, scopedFilter } from "@/lib/scope";
import { useLeadLocations, LeadFilterSelect } from "@/components/sales/lead-filters";
import { isLiveBooking } from "@/lib/booking-counts";
import { CancelStageButton } from "@/components/sales/CancelStageButton";
import { guardBookingRemoval, rollbackBooking } from "@/lib/stage-rollback";
import { usePipelineStages } from "@/lib/pipeline-stage.query";

import {
  BookingFormFields,
  bookingFormInitial,
  bookingPayload,
  BOOKING_QUERY_KEYS,
  bookingStatusOptions,
} from "@/components/sales/BookingForm";

interface Booking {
  id: string; workspace_id: string; number: string | null; booking_date: string;
  expected_delivery_date?: string | null;
  customer_name: string; customer_id?: string | null; customer_phone: string | null; customer_email: string | null;
  dealer_id: string | null; location_id: string | null; vehicle_unit_id: string | null;
  vehicle_variant_id?: string | null; colour_id?: string | null;
  status: string; notes: string | null; booked_by: string | null;
  booked_by_employee_id?: string | null; lead_id?: string | null;
}

interface AllocationRow {
  id: string; workspace_id: string; number: string | null; booking_id: string | null;
  vehicle_unit_id: string | null; customer_name: string; customer_phone: string | null;
  dealer_id: string | null; location_id: string | null;
  frame_number: string | null; engine_number: string | null; booked_by_employee_id: string | null; status: string; notes: string | null;
}

const STATUS = [
  { value: "draft", label: "Draft" },
  { value: "confirmed", label: "Confirmed" },
  { value: "cancelled", label: "Cancelled" },
];

const searchSchema = z.object({
  search: fallback(z.string(), "").default(""),
  status: fallback(z.string(), "all").default("all"),
  allocation: fallback(z.string(), "all").default("all"),
  dealer: fallback(z.string().optional(), undefined),
  branch: fallback(z.string().optional(), undefined),
  exec: fallback(z.string().optional(), undefined),
});

export const Route = createFileRoute("/c/$slug/sales/bookings")({
  validateSearch: zodValidator(searchSchema),
  head: () => ({ meta: [{ title: "Bookings — Smart Work Plus" }] }),
  component: BookingsPage,
});

function BookingsPage() {
  const { currentWorkspace, hasPermission, scope: userScope } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();
  const { formatDate } = useWorkspaceFormat();
  const [allocateRow, setAllocateRow] = useState<Booking | null>(null);
  const [invoiceAlloc, setInvoiceAlloc] = useState<AllocationRow | null>(null);
  const canManageInvoices = hasPermission("sales.invoices.manage");
  const canAllocate = hasPermission("sales.allocations.manage");
  const canManageBookings = hasPermission("sales.bookings.manage");

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      unwrap(await updateSalesRow("sales_bookings", id, { status }));
    },
    onSuccess: () => {
      for (const key of BOOKING_QUERY_KEYS) qc.invalidateQueries({ queryKey: key });
      toast.success("Booking status updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const showExecutiveColumn = !isOwnScope(userScope);
  // Executives may only create Draft bookings — Confirm / Cancel is a manager action.
  const draftOnly = isOwnScope(userScope);
  const { models, variants, colours } = useVehicleCatalog(wsId);
  const { data: salesEmps = [] } = useSalesEmployees(wsId);
  const modelById = useMemo(() => new Map(models.map((m) => [m.id, m])), [models]);
  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const colourById = useMemo(() => new Map(colours.map((c) => [c.id, c])), [colours]);
  const empById = useMemo(() => new Map(salesEmps.map((e) => [e.id, e])), [salesEmps]);

  const vehicleOf = (r: Booking) => {
    const variant = r.vehicle_variant_id ? variantById.get(r.vehicle_variant_id) : undefined;
    const model = variant ? modelById.get(variant.vehicle_model_id) : undefined;
    const colour = r.colour_id ? colourById.get(r.colour_id) : undefined;
    return [model?.name, variant?.name, colour?.name].filter(Boolean).join(" · ") || "—";
  };
  const execOf = (r: Booking) =>
    (r.booked_by_employee_id ? empById.get(r.booked_by_employee_id)?.name : null) ?? r.booked_by ?? "—";


  const pipeline = usePipelineStages(wsId);
  const [showMoved, setShowMoved] = useState(false);

  const sp = Route.useSearch();
  const { search, status: statusFilter, allocation: allocFilter } = sp;
  const navigate = useNavigate({ from: Route.fullPath });
  const setSearch = (patch: Record<string, unknown>) =>
    navigate({ search: (p: Record<string, unknown>) => ({ ...p, ...patch }), replace: true });
  const term = search.trim().toLowerCase();

  // Cascading dealer → branch → executive filters (same order as Capture Leads).
  const eff = scopedFilter(userScope, sp.dealer, sp.branch);
  const { dealers, branches } = useLeadLocations(wsId, eff.dealerId);
  const execOptions = useMemo(
    () => filterSalesEmployees(salesEmps, eff.dealerId, eff.branchId).map((e) => ({ value: e.id, label: e.name })),
    [salesEmps, eff.dealerId, eff.branchId],
  );
  const execValue = sp.exec && execOptions.some((o) => o.value === sp.exec) ? sp.exec : undefined;



  // NOTE: the API caps a response at 1000 rows — page through with listSalesRowsPaged.
  const allocationsQ = useQuery({
    enabled: !!wsId,
    queryKey: ["sales_allocations", wsId],
    queryFn: async () =>
      unwrap(
        await listSalesRowsPaged<AllocationRow>("sales_allocations", wsId!, {
          includeArchived: true,
          filters: [{ op: "neq", column: "status", value: "cancelled" }],
          orderBy: { column: "id", ascending: true },
          label: "sales_allocations",
        }),
      ),
  });

  const allocByBooking = useMemo(() => {
    const m = new Map<string, AllocationRow>();
    for (const a of allocationsQ.data ?? []) if (a.booking_id) m.set(a.booking_id, a);
    return m;
  }, [allocationsQ.data]);

  // One filter rule for the table and the Excel download.
  const matchesFilters = (r: Booking) => {
    if (!showMoved && !pipeline.isCurrent(r.id)) return false;
    if (statusFilter !== "all" && r.status !== statusFilter) return false;
    if (allocFilter === "allocated" && !allocByBooking.has(r.id)) return false;
    if (allocFilter === "unallocated" && allocByBooking.has(r.id)) return false;
    if (eff.dealerId && r.dealer_id !== eff.dealerId) return false;
    if (eff.branchId && r.location_id !== eff.branchId) return false;
    if (sp.exec && r.booked_by_employee_id !== sp.exec) return false;
    if (term) {
      const hay = `${r.customer_name} ${r.customer_phone ?? ""} ${r.number ?? ""}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  };

  const { byId: locById } = useLocations(wsId, { unscoped: true });
  const bookingsAllQ = useQuery({
    enabled: !!wsId,
    queryKey: ["sales_bookings_export", wsId],
    queryFn: async () =>
      unwrap(
        await listSalesRowsPaged<Booking>("sales_bookings", wsId!, {
          orderBy: [
            { column: "booking_date", ascending: false },
            { column: "id", ascending: true },
          ],
          label: "sales_bookings_export",
        }),
      ),
  });

  const downloadRows = () => {
    const out: BookingExportRow[] = (bookingsAllQ.data ?? []).filter(matchesFilters).map((r) => {
      const variant = r.vehicle_variant_id ? variantById.get(r.vehicle_variant_id) : undefined;
      const model = variant ? modelById.get(variant.vehicle_model_id) : undefined;
      const colour = r.colour_id ? colourById.get(r.colour_id) : undefined;
      const alloc = allocByBooking.get(r.id);
      const executive = execOf(r);
      return {
        "Booking date": formatDate(r.booking_date) ?? "",
        "Expected delivery date": formatDate(r.expected_delivery_date) ?? "",
        "Booking no.": r.number ?? "",
        Customer: r.customer_name ?? "",
        Mobile: r.customer_phone ?? "",
        Model: model?.name ?? "",
        Variant: variant?.name ?? "",
        Colour: colour?.name ?? "",
        Executive: executive === "\u2014" ? "" : executive,
        Dealer: r.dealer_id ? shortLocationLabel(r.dealer_id, locById, "") : "",
        Branch: r.location_id ? shortLocationLabel(r.location_id, locById, "") : "",
        Status: r.status ?? "",
        "Allocated frame no.": alloc?.frame_number ?? "",
        "Allocation status": alloc?.status ?? "",
      };
    });
    downloadBookingsXlsx(out);
  };


  const bookingIdsQ = useQuery({
    enabled: !!wsId,
    queryKey: ["sales_bookings_ids", wsId],
    queryFn: async () =>
      unwrap(
        await pagedSelect<{ id: string; status: string }>({
          table: "sales_bookings",
          columns: "id, status",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "neq", column: "status", value: "cancelled" },
          ],
          orderBy: { column: "id", ascending: true },
          label: "sales_bookings_ids",
        }),
      ),
  });


  const allocatedCount = useMemo(
    () => (bookingIdsQ.data ?? []).filter((b) => allocByBooking.has(b.id)).length,
    [bookingIdsQ.data, allocByBooking],
  );
  const pendingCount = (bookingIdsQ.data?.length ?? 0) - allocatedCount;



  const bookingLite: BookingLite | null = allocateRow
    ? {
        id: allocateRow.id,
        number: allocateRow.number,
        customer_name: allocateRow.customer_name,
        customer_phone: allocateRow.customer_phone,
        dealer_id: allocateRow.dealer_id,
        location_id: allocateRow.location_id,
        vehicle_variant_id: allocateRow.vehicle_variant_id ?? null,
        colour_id: allocateRow.colour_id ?? null,
        status: allocateRow.status,
        notes: allocateRow.notes,
      }
    : null;

  const invoiceTarget: AllocationForInvoice | null = invoiceAlloc
    ? {
        id: invoiceAlloc.id,
        workspace_id: invoiceAlloc.workspace_id,
        number: invoiceAlloc.number,
        booking_id: invoiceAlloc.booking_id,
        vehicle_unit_id: invoiceAlloc.vehicle_unit_id,
        booked_by_employee_id: invoiceAlloc.booked_by_employee_id ?? null,
        customer_name: invoiceAlloc.customer_name,
        customer_phone: invoiceAlloc.customer_phone,
        dealer_id: invoiceAlloc.dealer_id,
        location_id: invoiceAlloc.location_id,
        frame_number: invoiceAlloc.frame_number,
        engine_number: invoiceAlloc.engine_number,
        notes: invoiceAlloc.notes,
      }
    : null;

  return (
    <>
      <CrudPage<Booking>
        title="Bookings"
        subtitle="Customer bookings"
        icon={CalendarCheck}
        table="sales_bookings"
        viewPerm="sales.bookings.view"
        managePerm="sales.bookings.manage"
        adminOnlyDelete
        columns={[
          { header: "Date", cell: (r) => <span className="text-xs">{formatDate(r.booking_date)}</span>, sortValue: (r) => r.booking_date },
          { header: "Number", cell: (r) => <span className="font-mono text-xs">{r.number ?? r.id.slice(0, 8)}</span>, sortValue: (r) => r.number ?? "" },
          { header: "Vehicle", cell: (r) => <span className="text-xs">{vehicleOf(r)}</span>, sortValue: (r) => vehicleOf(r) },
          {
            header: "Customer",
            cell: (r) => (
              <div>
                <div className="font-medium">{r.customer_name}</div>
                {r.customer_phone ? (
                  <a href={`tel:${r.customer_phone}`} className="text-xs text-muted-foreground hover:text-primary hover:underline">
                    {r.customer_phone}
                  </a>
                ) : null}
                <div className="text-xs text-muted-foreground">Expected: {formatDate(r.expected_delivery_date) ?? "—"}</div>
                {pipeline.movedLabel(r.id) && <div className="text-[10px] uppercase tracking-wide text-muted-foreground">→ {pipeline.movedLabel(r.id)}</div>}
              </div>
            ),
            sortValue: (r) => r.customer_name,
          },
          ...(showExecutiveColumn
            ? [{ header: "Executive", cell: (r: Booking) => <span className="text-xs">{execOf(r)}</span>, sortValue: (r: Booking) => execOf(r) }]
            : []),

          {
            header: "Status",
            cell: (r) =>
              canManageBookings && !draftOnly ? (
                <select
                  className="h-8 rounded-md border border-input bg-background text-foreground px-2 text-xs"
                  value={r.status}
                  disabled={updateStatus.isPending}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    e.stopPropagation();
                    updateStatus.mutate({ id: r.id, status: e.target.value });
                  }}
                >
                  {bookingStatusOptions(r.status).map((o) => (
                    <option key={o.value} value={o.value} className="bg-background text-foreground">
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs uppercase">{r.status}</span>
              ),
            sortValue: (r) => r.status,
          },
          {
            header: "Allocation",
            cell: (r) => {
              const alloc = allocByBooking.get(r.id);
              if (alloc) {
                return (
                  <div className="space-y-1">
                    <div className="font-mono text-[11px]">{alloc.frame_number ?? "—"}</div>
                    {canManageInvoices && alloc.status === "allocated" ? (
                      <Button size="sm" variant="outline" onClick={() => setInvoiceAlloc(alloc)}>
                        <ArrowRightCircle className="h-4 w-4" /> Invoice
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground uppercase">{alloc.status}</span>
                    )}
                  </div>
                );
              }
              return canAllocate && r.status !== "cancelled" ? (
                <Button size="sm" variant="outline" onClick={() => setAllocateRow(r)}>
                  <ClipboardCheck className="h-4 w-4" /> Allocate
                </Button>
              ) : <span className="text-xs text-muted-foreground">—</span>;
            },
          },
          {
            header: "Cancel",
            cell: (r) =>
              canManageBookings && !draftOnly ? (
                <CancelStageButton
                  stage="booking"
                  row={{ id: r.id, status: r.status, vehicle_unit_id: r.vehicle_unit_id ?? null }}
                />
              ) : <span className="text-xs text-muted-foreground">—</span>,
          },
        ]}
        summary={(rows) => {
          // Same words everywhere: total bookings in view, and how many are still open.
          const live = (rows as { id: string; status?: string | null }[]).filter(isLiveBooking);
          const pending = live.filter((r) => pipeline.isCurrent(r.id)).length;
          return (
            <span className="text-xs text-muted-foreground">
              {pending} pending booking{pending === 1 ? "" : "s"}
            </span>
          );
        }}
        onBeforeDelete={(r) => guardBookingRemoval(r as unknown as { id: string })}
        onAfterDelete={(r) => rollbackBooking(r as unknown as { id: string; vehicle_unit_id?: string | null })}
        transformRows={(rows) => rows.filter((r) => matchesFilters(r as unknown as Booking))}
        toolbar={
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-full sm:w-64">
              <Input
                placeholder="Search customer, phone or number"
                value={search}
                onChange={(e) => setSearch({ search: e.target.value })}
              />
            </div>
            <div className="w-full sm:w-44">
              <LeadFilterSelect
                placeholder="All dealers"
                value={eff.dealerId}
                options={dealers.map((d) => ({ value: d.id, label: locationLabel(d) }))}
                onChange={(v) => setSearch({ dealer: v, branch: undefined, exec: undefined })}
              />
            </div>
            <div className="w-full sm:w-44">
              <LeadFilterSelect
                placeholder="All branches"
                value={eff.branchId}
                options={branches.map((b) => ({ value: b.id, label: locationLabel(b) }))}
                onChange={(v) => setSearch({ branch: v, exec: undefined })}
              />
            </div>
            {showExecutiveColumn && (
              <div className="w-full sm:w-44">
                <LeadFilterSelect
                  placeholder="All executives"
                  value={execValue}
                  options={execOptions}
                  onChange={(v) => setSearch({ exec: v })}
                />
              </div>
            )}
            <div className="w-full sm:w-44">
              <SelectField
                label="Allocation"
                value={allocFilter}
                onChange={(v) => setSearch({ allocation: v })}
                options={[
                  { value: "all", label: "All bookings" },
                  { value: "allocated", label: "Allocated" },
                  { value: "unallocated", label: "Not allocated" },
                ]}
              />
            </div>
            <div className="w-full sm:w-44">
              <SelectField
                label="Status"
                value={statusFilter}
                onChange={(v) => setSearch({ status: v })}
                options={[{ value: "all", label: "All statuses" }, ...STATUS]}
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground pb-2">
              <input
                type="checkbox"
                className="h-3.5 w-3.5 accent-primary"
                checked={showMoved}
                onChange={(e) => setShowMoved(e.target.checked)}
              />
              Show moved on
            </label>
            <Button size="sm" variant="outline" className="mb-1" onClick={downloadRows}>
              <Download className="h-4 w-4" /> Download
            </Button>
          </div>
        }
        formInitial={(r) => bookingFormInitial(r as unknown as Record<string, unknown> | null)}
        transformPayload={(s) => bookingPayload(s, draftOnly)}
        renderForm={(s, set) => (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <BookingFormFields workspaceId={wsId} s={s} set={set} lockStatus={draftOnly} />
          </div>
        )}

        onAfterSave={async (state, editing, createdId) => {
          // Cancelling a booking releases its unit and clears the sale stamp.
          if (editing && String(state.status ?? "").toLowerCase() === "cancelled") {
            const unitId =
              String(state.vehicle_unit_id ?? "") ||
              String((editing as unknown as { vehicle_unit_id?: string | null }).vehicle_unit_id ?? "");
            if (unitId) {
              await rollbackBooking({ id: (editing as unknown as { id: string }).id, vehicle_unit_id: unitId });
            }
          }
          for (const key of BOOKING_QUERY_KEYS) qc.invalidateQueries({ queryKey: key });
        }}
      />

      <AllocateUnitDialog
        open={!!allocateRow}
        onOpenChange={(v) => { if (!v) setAllocateRow(null); }}
        workspaceId={wsId}
        booking={bookingLite}
      />
      <ConvertAllocationToInvoiceDialog
        open={!!invoiceAlloc}
        onOpenChange={(v) => { if (!v) setInvoiceAlloc(null); }}
        allocation={invoiceTarget}
      />
    </>
  );
}
