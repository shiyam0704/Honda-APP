import { ymd } from "@/lib/dashboard";
import { formatDate } from "@/lib/format";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, CalendarCheck, ClipboardCheck, ImageIcon, Loader2, MapPin, PackageCheck, Pencil, Plus } from "lucide-react";
import { AllocateUnitDialog } from "@/components/sales/AllocateUnitDialog";
import {
  createSignedStorageUrl,
  getVehicleUnitById,
  selectMany,
  selectOne,
  TABLE_COLUMNS,
  unwrap,
  updateVehicleUnit,
} from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { rowInScope } from "@/lib/scope";
import { useLocations, shortLocationLabel, locationLabel } from "@/components/app/DealerBranchFields";
import { useOperationalLocations, operationalOptions } from "@/lib/operational-locations";
import { useVehicleCatalog } from "@/components/app/VehicleFields";
import { PageHeader } from "@/components/app/PageHeader";
import { DataTable } from "@/components/app/DataTable";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ageToneClass, conditionOf, daysSince, isInTransit } from "@/lib/stock-fields";
import {
  BookingDialog,
  BookingTransferDialog,
  InvoiceDialog,
  PlaceholderDialog,
  RegistrationDialog,
  type UnitCtx,
} from "@/components/stocks/unit-dialogs";

export const Route = createFileRoute("/c/$slug/stocks/units/$unitId")({
  component: UnitDetailsPage,
});

const TRANSIT_VALUE = "__in_transit__";

function statusPillClass(status: string | null | undefined) {
  const s = (status ?? "").toLowerCase();
  if (s.includes("transit")) return "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400";
  if (s === "available" || s.startsWith("received")) return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400";
  if (s.includes("book")) return "bg-amber-500/15 text-amber-600 dark:text-amber-400";
  if (s.includes("network") || s.includes("allocat")) return "bg-teal-500/15 text-teal-600 dark:text-teal-400";
  if (s.includes("sold") || s.includes("invoic")) return "bg-slate-500/15 text-slate-600 dark:text-slate-400";
  return "bg-muted text-muted-foreground";
}


function fmtDate(v: string | null | undefined) {
  if (!v) return "—";
  return formatDate(v, "yyyy-MM-dd") || v;
}

function SectionCard({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border/60 bg-card">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border/60">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

function EmptyRow({ text, hint }: { text: string; hint?: string }) {
  return (
    <div className="text-sm text-muted-foreground py-2">
      {text}
      {hint && <div className="text-xs mt-1 text-muted-foreground/70">{hint}</div>}
    </div>
  );
}

type UnitDetailRow = {
  id: string;
  workspace_id: string;
  dealer_id: string | null;
  location_id: string | null;
  sold_location_id: string | null;
  product_id: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  frame_number: string | null;
  engine_number: string | null;
  model_name: string | null;
  model_category: string | null;
  model_variant: string | null;
  colour_name: string | null;
  vehicle_status: string | null;
  physical_status: string | null;
  sub_status: string | null;
  fitting_status: string | null;
  condition_status: string | null;
  damage_note: string | null;
  manufacturing_date: string | null;
  mrn_date: string | null;
  dispatch_date: string | null;
  received_date: string | null;
  booking_date: string | null;
  booking_status: string | null;
  sold_date: string | null;
  exe_name: string | null;
  customer_name: string | null;
  hmsi_load_ref: string | null;
  inventory_location: string | null;
};

type BookingLite = {
  id: string; number: string | null; booking_date: string;
  customer_name: string | null; customer_phone: string | null; customer_email?: string | null;
  status: string | null;
  dealer_id?: string | null; location_id?: string | null;
  notes?: string | null; booked_by?: string | null;
  booked_by_employee_id?: string | null; lead_id?: string | null;
  vehicle_variant_id?: string | null; colour_id?: string | null;
};
type AllocationLite = {
  id: string; number: string | null; allocation_date: string;
  booking_id: string | null; vehicle_unit_id: string | null;
  customer_name: string | null; customer_phone: string | null;
  frame_number: string | null; engine_number: string | null;
  status: string | null; notes: string | null;
};
type InvoiceLite = {
  id: string; number: string | null; invoice_date: string;
  customer_name: string | null; customer_phone?: string | null; customer_email?: string | null;
  status: string | null;
  dealer_id?: string | null; location_id?: string | null; notes?: string | null;
};
type RegLite = {
  id: string; number: string | null; registration_date: string;
  customer_name?: string | null;
  permanent_reg_no: string | null; rto_office: string | null;
  status: string | null;
  chassis_no?: string | null; engine_no?: string | null;
  dealer_id?: string | null; location_id?: string | null; notes?: string | null;
};

function UnitDetailsPage() {
  const { slug, unitId } = Route.useParams();
  const navigate = useNavigate();
  const { currentWorkspace, scope: userScope, hasPermission } = useWorkspace();
  const canAllocate = hasPermission("sales.allocations.manage");
  const canManageBookings = hasPermission("sales.bookings.manage");
  const canManageRegistrations = hasPermission("sales.registrations.manage");
  const canManageUnits = hasPermission("stocks.units.manage");
  const wsId = currentWorkspace?.id;
  const { byId, branchesByDealer } = useLocations(wsId);
  const opLocs = useOperationalLocations(wsId);
  const { models, variants, colours } = useVehicleCatalog(wsId);

  const modelById = useMemo(() => new Map(models.map((m) => [m.id, m])), [models]);
  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const colourById = useMemo(() => new Map(colours.map((c) => [c.id, c])), [colours]);

  const unit = useQuery({
    queryKey: ["vehicle_unit", wsId, unitId],
    enabled: !!wsId && !!unitId,
    queryFn: async () => unwrap(await getVehicleUnitById<UnitDetailRow>(wsId!, unitId)),
  });

  const product = useQuery({
    queryKey: ["product-for-unit", wsId, unit.data?.product_id],
    enabled: !!wsId && !!unit.data?.product_id,
    queryFn: async () => {
      const res = await selectOne<{ id: string; name: string; sku: string | null; photo_url: string | null }>({
        table: "products",
        columns: "id, name, sku, photo_url",
        filters: [
          { op: "eq", column: "workspace_id", value: wsId! },
          { op: "eq", column: "id", value: unit.data!.product_id! },
        ],
      });
      return res.data;
    },
  });

  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  useEffect(() => {
    const path = product.data?.photo_url;
    if (!path) { setPhotoUrl(undefined); return; }
    (async () => {
      const { data } = await createSignedStorageUrl({
        bucket: "product-photos",
        path,
        expiresInSeconds: 60 * 60,
      });
      setPhotoUrl(data ?? undefined);
    })();
  }, [product.data?.photo_url]);

  const allocations = useQuery({
    queryKey: ["allocations-for-unit", wsId, unitId],
    enabled: !!wsId && !!unitId,
    queryFn: async () => {
      const res = await selectMany<AllocationLite>({
        table: "sales_allocations",
        columns: TABLE_COLUMNS.sales_allocations,
        filters: [
          { op: "eq", column: "workspace_id", value: wsId! },
          { op: "eq", column: "vehicle_unit_id", value: unitId },
        ],
        orderBy: { column: "allocation_date", ascending: false },
      });
      return res.data ?? [];
    },
  });

  const allocBookingIds = useMemo(
    () => (allocations.data ?? []).map((a) => a.booking_id).filter(Boolean) as string[],
    [allocations.data],
  );

  const bookings = useQuery({
    queryKey: ["bookings-for-unit", wsId, unitId, allocBookingIds.join(",")],
    enabled: !!wsId && !!unitId && !allocations.isLoading,
    queryFn: async () => {
      // Bookings are demand only; a booking reaches this unit through its allocation.
      if (!allocBookingIds.length) return [] as BookingLite[];
      const res = await selectMany<BookingLite>({
        table: "sales_bookings",
        columns: TABLE_COLUMNS.sales_bookings,
        filters: [
          { op: "eq", column: "workspace_id", value: wsId! },
          { op: "in", column: "id", value: allocBookingIds },
        ],
        orderBy: { column: "booking_date", ascending: false },
      });
      return res.data ?? [];
    },
  });


  const invoices = useQuery({
    queryKey: ["invoices-for-unit", wsId, unitId],
    enabled: !!wsId && !!unitId,
    queryFn: async () => {
      const res = await selectMany<InvoiceLite>({
        table: "sales_invoices",
        columns: TABLE_COLUMNS.sales_invoices,
        filters: [
          { op: "eq", column: "workspace_id", value: wsId! },
          { op: "eq", column: "vehicle_unit_id", value: unitId },
        ],
        orderBy: { column: "invoice_date", ascending: false },
      });
      return res.data ?? [];
    },
  });

  const registrations = useQuery({
    queryKey: ["registrations-for-unit", wsId, unitId],
    enabled: !!wsId && !!unitId,
    queryFn: async () => {
      const res = await selectMany<RegLite>({
        table: "sales_registrations",
        columns: TABLE_COLUMNS.sales_registrations,
        filters: [
          { op: "eq", column: "workspace_id", value: wsId! },
          { op: "eq", column: "vehicle_unit_id", value: unitId },
        ],
        orderBy: { column: "registration_date", ascending: false },
      });
      return res.data ?? [];
    },
  });

  // Dialog state
  const [bookingDlg, setBookingDlg] = useState<{ open: boolean; record?: BookingLite }>({ open: false });
  const [allocDlg, setAllocDlg] = useState<{ open: boolean; booking?: BookingLite }>({ open: false });
  const allocByBooking = useMemo(
    () => new Set((allocations.data ?? []).map((a) => a.booking_id).filter(Boolean) as string[]),
    [allocations.data],
  );
  const [invoiceDlg, setInvoiceDlg] = useState<{ open: boolean; record?: InvoiceLite }>({ open: false });
  const [regDlg, setRegDlg] = useState<{ open: boolean; record?: RegLite }>({ open: false });
  const [transferDlg, setTransferDlg] = useState<{ open: boolean; bookingId?: string }>({ open: false });
  const [fitDlg, setFitDlg] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [locOpen, setLocOpen] = useState(false);
  const [locTarget, setLocTarget] = useState<string>("");
  const [locDate, setLocDate] = useState(() => ymd(new Date()));
  const [locOpLoc, setLocOpLoc] = useState("");
  const [opOpen, setOpOpen] = useState(false);
  const [opValue, setOpValue] = useState("");
  const [fitOpen, setFitOpen] = useState(false);
  const [fitValue, setFitValue] = useState("");
  const [condValue, setCondValue] = useState("");
  const [damageNote, setDamageNote] = useState("");
  const [receiveBranch, setReceiveBranch] = useState("");
  const [receiveDate, setReceiveDate] = useState(() => ymd(new Date()));

  const qc = useQueryClient();
  const receiveMut = useMutation({
    mutationFn: async () => {
      unwrap(
        await updateVehicleUnit(unitId, {
          location_id: receiveBranch || null,
          received_date: receiveDate,
          vehicle_status: "Available",
        }),
      );
    },
    onSuccess: () => {
      toast.success("Unit received into stock");
      setReceiveOpen(false);
      qc.invalidateQueries({ queryKey: ["vehicle_unit", wsId, unitId] });
      qc.invalidateQueries({ queryKey: ["vehicle_units-stock", wsId] });
      qc.invalidateQueries({ queryKey: ["flow-dash"] });
      qc.invalidateQueries({ queryKey: ["aged-units", wsId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not receive unit"),
  });

  const locMut = useMutation({
    mutationFn: async () => {
      const toTransit = locTarget === TRANSIT_VALUE;
      const base = toTransit
        ? { location_id: null, received_date: null, vehicle_status: "In Transit" }
        : { location_id: locTarget || null, received_date: locDate, vehicle_status: "Available" };
      const patch = { ...base, inventory_location: locOpLoc.trim() || null };
      unwrap(await updateVehicleUnit(unitId, patch));
      return toTransit;
    },
    onSuccess: (toTransit) => {
      toast.success(toTransit ? "Unit marked as In Transit" : "Unit location updated");
      setLocOpen(false);
      qc.invalidateQueries({ queryKey: ["vehicle_unit", wsId, unitId] });
      qc.invalidateQueries({ queryKey: ["vehicle_units-stock", wsId] });
      qc.invalidateQueries({ queryKey: ["flow-dash"] });
      qc.invalidateQueries({ queryKey: ["aged-units", wsId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update location"),
  });

  const opMut = useMutation({
    mutationFn: async () => {
      unwrap(await updateVehicleUnit(unitId, { inventory_location: opValue.trim() || null }));
    },
    onSuccess: () => {
      toast.success("Operational location updated");
      setOpOpen(false);
      qc.invalidateQueries({ queryKey: ["vehicle_unit", wsId, unitId] });
      qc.invalidateQueries({ queryKey: ["vehicle_units-stock", wsId] });
      qc.invalidateQueries({ queryKey: ["flow-dash"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update operational location"),
  });

  const fitMut = useMutation({
    mutationFn: async () => {
      const damaged = condValue === "Damaged";
      if (damaged && !damageNote.trim()) throw new Error("Add the damage details");
      unwrap(
        await updateVehicleUnit(unitId, {
          fitting_status: fitValue || null,
          condition_status: condValue || null,
          damage_note: damaged ? damageNote.trim() : null,
        }),
      );
    },
    onSuccess: () => {
      toast.success("Fitting & condition updated");
      setFitOpen(false);
      qc.invalidateQueries({ queryKey: ["vehicle_unit", wsId, unitId] });
      qc.invalidateQueries({ queryKey: ["vehicle_units-stock", wsId] });
      qc.invalidateQueries({ queryKey: ["flow-dash"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update fitting & condition"),
  });


  if (unit.isLoading) {
    return (
      <div className="p-6 flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading unit…
      </div>
    );
  }

  if (unit.data && !rowInScope(unit.data, userScope)) {
    return (
      <div>
        <PageHeader title="No access" />
        <div className="p-6 text-sm text-muted-foreground">
          This unit belongs to another dealership or branch.{" "}
          <Link to="/c/$slug/stocks/current" params={{ slug }} className="text-primary underline">
            Back to Current Stock
          </Link>
        </div>
      </div>
    );
  }

  if (!unit.data) {
    return (
      <div>
        <PageHeader title="Unit not found" />
        <div className="p-6 text-sm text-muted-foreground">
          This unit does not exist or you don't have access.{" "}
          <Link to="/c/$slug/stocks/current" params={{ slug }} className="text-primary underline">
            Back to Current Stock
          </Link>
        </div>
      </div>
    );
  }

  const u = unit.data;
  const p = product.data;
  const inTransit = isInTransit(u.vehicle_status);
  const mfgAge = daysSince(u.manufacturing_date);
  const dispatchAge = daysSince(u.dispatch_date);
  const receiveBranchOptions = u.dealer_id ? branchesByDealer.get(u.dealer_id) ?? [] : [];

  const model = u.vehicle_model_id ? modelById.get(u.vehicle_model_id) : undefined;
  const variant = u.vehicle_variant_id ? variantById.get(u.vehicle_variant_id) : undefined;
  const colour = u.colour_id ? colourById.get(u.colour_id) : undefined;
  const loc = u.location_id ? shortLocationLabel(u.location_id, byId, "") || null : null;
  const dealerName = u.dealer_id ? shortLocationLabel(u.dealer_id, byId, "") || null : null;
  const productName = p?.name ?? u.model_name ?? "Vehicle";
  const productSku = p?.sku ?? u.model_variant ?? "";
  const colourName = colour?.name ?? u.colour_name ?? "";
  const titleName = model?.name ?? u.model_name ?? productName;

  const unitCtx: UnitCtx = {
    id: u.id,
    workspace_id: u.workspace_id,
    dealer_id: u.dealer_id ?? null,
    location_id: u.location_id ?? null,
    vehicle_variant_id: u.vehicle_variant_id ?? null,
    colour_id: u.colour_id ?? null,
    frame_number: u.frame_number,
    engine_number: u.engine_number,
  };

  const committedStatus = /book|sold|invoic|allocat|deliver/i.test(u.vehicle_status ?? "");
  const locLocked =
    committedStatus ||
    (bookings.data ?? []).length > 0 ||
    (invoices.data ?? []).length > 0 ||
    (registrations.data ?? []).length > 0;

  const latestBookingId = bookings.data?.[0]?.id ?? null;
  const latestInvoiceId = invoices.data?.[0]?.id ?? null;

  return (
    <div>
      <PageHeader
        title={titleName}
        subtitle={
          <span className="font-mono text-xs">
            Frame: {u.frame_number ?? "—"}
            {u.engine_number ? <> · Engine: {u.engine_number}</> : null}
          </span>
        }
        actions={
          <div className="flex gap-2 flex-wrap">
            {inTransit && (
              <Button size="sm" variant="secondary" onClick={() => setReceiveOpen(true)}>
                <PackageCheck className="h-4 w-4" /> Receive Stock
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setLocTarget(inTransit ? "" : TRANSIT_VALUE);
                setLocOpLoc(u.inventory_location ?? "");
                setLocOpen(true);
              }}
            >
              <MapPin className="h-4 w-4" /> Change Location
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                navigate({
                  to: "/c/$slug/stocks/transfers",
                  params: { slug },
                  search: { new: 1, unitId: u.id } as never,
                })
              }
            >
              <ArrowRightLeft className="h-4 w-4" /> Location Transfer
            </Button>
          </div>
        }
      />


      <div className="p-4 sm:p-6 space-y-4">
        {/* Header card */}
        <div className="rounded-lg border border-border/60 bg-card p-4 flex flex-col sm:flex-row gap-4 items-start">
          <div className="h-28 w-28 rounded-lg border border-border/60 bg-muted/40 flex items-center justify-center overflow-hidden shrink-0">
            {photoUrl ? (
              <img src={photoUrl} alt={productName} className="h-full w-full object-contain" />
            ) : (
              <ImageIcon className="h-8 w-8 text-muted-foreground/40" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xl font-bold truncate">{titleName}</div>
            <div className="flex items-center gap-2 mt-1 text-sm text-muted-foreground">
              {colour?.hex && (
                <span className="h-3.5 w-3.5 rounded-full border border-border/50" style={{ background: colour.hex }} />
              )}
              <span className="truncate">
                {variant?.name ?? productSku}
                {colourName ? ` · ${colourName}` : ""}
              </span>
            </div>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-0.5 text-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" /> {dealerName ?? "—"}
              {loc ? <> · {loc}</> : null}
            </div>
          </div>
          <div className="flex flex-col items-end gap-2 shrink-0">
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium", statusPillClass(u.vehicle_status))}>
              <span className="h-1.5 w-1.5 rounded-full bg-current" /> {u.vehicle_status ?? "—"}
            </span>
            {u.physical_status && (
              <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium", statusPillClass(u.physical_status))}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" /> {u.physical_status}
              </span>
            )}
          </div>
        </div>

        {/* Ageing KPIs */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-border/60 bg-card p-4">
            <div className="text-xs text-muted-foreground">Manufacturing Age</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold">{mfgAge == null ? "—" : mfgAge}</span>
              <span className="text-xs text-muted-foreground">days</span>
              <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium", ageToneClass(mfgAge))}>
                {fmtDate(u.manufacturing_date)}
              </span>
            </div>
          </div>
          <div className="rounded-lg border border-border/60 bg-card p-4">
            <div className="text-xs text-muted-foreground">Dispatch Age</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold">{dispatchAge == null ? "—" : dispatchAge}</span>
              <span className="text-xs text-muted-foreground">days</span>
              <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium", ageToneClass(dispatchAge))}>
                {fmtDate(u.dispatch_date)}
              </span>
            </div>
          </div>
        </div>

        {/* Primary details */}
        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4">
            {[
              ["Frame Number", u.frame_number],
              ["Engine Number", u.engine_number],
              ["Model Category", u.model_category],
              ["Product Name", productName],
              ["Vehicle Status", u.vehicle_status],
              ["Sub Status", u.sub_status],
              ["Location", inTransit ? "In Transit" : loc ?? dealerName],
              ["Executive (EXE.NAME)", u.exe_name],
              ["Customer Name", u.customer_name],
              ["Booking Date", fmtDate(u.booking_date)],
              ["Booking Status", u.booking_status],
              ["Sold Date", fmtDate(u.sold_date)],
              ["Sold Branch (executive)", u.sold_location_id ? shortLocationLabel(u.sold_location_id, byId, "") || null : null],
              ["Manufacturing Date", fmtDate(u.manufacturing_date)],
              ["HMSI Load Ref", u.hmsi_load_ref],
              ["MRN Date", fmtDate(u.mrn_date)],
              ["Dispatch Date", fmtDate(u.dispatch_date)],
              ["Received Date", fmtDate(u.received_date)],
            ].map(([label, value]) => (
              <div key={label as string}>
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="text-sm font-semibold mt-0.5 break-words">{(value as string) || "—"}</div>
              </div>
            ))}
            <div>
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                Operational Location
              </div>
              <div className="flex items-center gap-1">
                <div className="text-sm font-semibold mt-0.5 break-words">{u.inventory_location || "Default"}</div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-6 w-6 shrink-0"
                  aria-label="Edit operational location"
                  onClick={() => {
                    setOpValue(u.inventory_location ?? "");
                    setOpOpen(true);
                  }}
                >
                  <Pencil className="h-3 w-3" />
                </Button>
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Fitting & Condition</div>
              <div className="flex items-center gap-1 flex-wrap">
                <div className="text-sm font-semibold mt-0.5 break-words">
                  {u.fitting_status || "Fitting not set"}
                  {" · "}
                  <span className={cn(conditionOf(u) === "Damaged" && "text-red-600 dark:text-red-400")}>
                    {conditionOf(u)}
                  </span>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-6 w-6 shrink-0"
                  aria-label="Edit fitting and condition"
                  onClick={() => {
                    setFitValue(u.fitting_status ?? "");
                    setCondValue(conditionOf(u));
                    setDamageNote(u.damage_note ?? "");
                    setFitOpen(true);
                  }}
                >
                  <Pencil className="h-3 w-3" />
                </Button>
              </div>
              {conditionOf(u) === "Damaged" && u.damage_note && (
                <div className="text-xs text-red-600 dark:text-red-400 mt-0.5 break-words">{u.damage_note}</div>
              )}
            </div>
          </div>
        </div>


        {/* Booking Details — hidden once the unit is registered; the deal now lives on the registration. */}
        {(registrations.data ?? []).length === 0 && (
        <SectionCard
          title="Booking Details"
        >
          {bookings.isLoading ? (
            <EmptyRow text="Loading…" />
          ) : (bookings.data ?? []).length === 0 ? (
            <EmptyRow text="No bookings for this unit." />
          ) : (
            <DataTable columns={["Number", "Date", "Customer", "Phone", "Status", ""]}>
              {(bookings.data ?? []).map((r) => (
                <tr key={r.id} className="border-b border-glass-border/60 last:border-0">
                  <td className="px-4 py-2 text-sm font-medium">{r.number ?? "—"}</td>
                  <td className="px-4 py-2 text-sm">{fmtDate(r.booking_date)}</td>
                  <td className="px-4 py-2 text-sm">{r.customer_name ?? "—"}</td>
                  <td className="px-4 py-2 text-sm">{r.customer_phone ?? "—"}</td>
                  <td className="px-4 py-2 text-sm">
                    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium", statusPillClass(r.status))}>
                      {r.status ?? "—"}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    {canAllocate && !allocByBooking.has(r.id) && (
                      <Button size="sm" variant="ghost" onClick={() => setAllocDlg({ open: true, booking: r })}>
                        <ClipboardCheck className="h-3.5 w-3.5" /> Allocate
                      </Button>
                    )}
                    {canManageBookings && (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => setBookingDlg({ open: true, record: r })}>
                          <Pencil className="h-3.5 w-3.5" /> Update
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setTransferDlg({ open: true, bookingId: r.id })}>
                          <ArrowRightLeft className="h-3.5 w-3.5" /> Transfer
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
        </SectionCard>
        )}

        {/* Allocation Details */}
        <SectionCard
          title="Allocation Details"
          action={
            canAllocate ? (
              <Button size="sm" variant="ghost" onClick={() => setAllocDlg({ open: true })}>
                <ClipboardCheck className="h-3.5 w-3.5" /> Allocate to booking
              </Button>
            ) : undefined
          }
        >
          {allocations.isLoading ? (
            <EmptyRow text="Loading…" />
          ) : (allocations.data ?? []).length === 0 ? (
            <EmptyRow text="This unit is not allocated yet." hint="Allocation ties this exact frame/engine to a booking." />
          ) : (
            <DataTable columns={["Number", "Date", "Customer", "Frame / Engine", "Status"]}>
              {(allocations.data ?? []).map((a) => (
                <tr key={a.id} className="border-b border-glass-border/60 last:border-0">
                  <td className="px-4 py-2 text-sm font-medium">{a.number ?? a.id.slice(0, 8)}</td>
                  <td className="px-4 py-2 text-sm">{fmtDate(a.allocation_date)}</td>
                  <td className="px-4 py-2 text-sm">
                    {a.customer_name ?? "—"}
                    {a.customer_phone ? <div className="text-xs text-muted-foreground">{a.customer_phone}</div> : null}
                  </td>
                  <td className="px-4 py-2 text-sm font-mono text-xs">
                    {a.frame_number ?? "—"}{a.engine_number ? ` / ${a.engine_number}` : ""}
                  </td>
                  <td className="px-4 py-2 text-sm">
                    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium", statusPillClass(a.status))}>
                      {a.status ?? "—"}
                    </span>
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
        </SectionCard>



        {/* Invoice Details */}
        <SectionCard
          title="Invoice Details"
          action={
            <Button size="sm" variant="ghost" onClick={() => setInvoiceDlg({ open: true })}>
              <Plus className="h-3.5 w-3.5" /> New invoice
            </Button>
          }
        >
          {invoices.isLoading ? (
            <EmptyRow text="Loading…" />
          ) : (invoices.data ?? []).length === 0 ? (
            <EmptyRow text="No invoices for this unit." />
          ) : (
            <DataTable columns={["Number", "Date", "Customer", "Status", ""]}>
              {(invoices.data ?? []).map((r) => (
                <tr key={r.id} className="border-b border-glass-border/60 last:border-0">
                  <td className="px-4 py-2 text-sm font-medium">{r.number ?? "—"}</td>
                  <td className="px-4 py-2 text-sm">{fmtDate(r.invoice_date)}</td>
                  <td className="px-4 py-2 text-sm">{r.customer_name ?? "—"}</td>
                  <td className="px-4 py-2 text-sm">
                    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium", statusPillClass(r.status))}>
                      {r.status ?? "—"}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    <Button size="sm" variant="ghost" onClick={() => setInvoiceDlg({ open: true, record: r })}>
                      <Pencil className="h-3.5 w-3.5" /> Update
                    </Button>
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
        </SectionCard>

        {/* Registration Details */}
        <SectionCard
          title="Registration Details"
          action={
            canManageRegistrations ? (
              <Button size="sm" variant="ghost" onClick={() => setRegDlg({ open: true })}>
                <Plus className="h-3.5 w-3.5" /> New registration
              </Button>
            ) : undefined
          }
        >
          {registrations.isLoading ? (
            <EmptyRow text="Loading…" />
          ) : (registrations.data ?? []).length === 0 ? (
            <EmptyRow text="No registrations for this unit." />
          ) : (
            <DataTable columns={["Number", "Date", "Permanent Reg", "RTO Office", "Status", ""]}>
              {(registrations.data ?? []).map((r) => (
                <tr key={r.id} className="border-b border-glass-border/60 last:border-0">
                  <td className="px-4 py-2 text-sm font-medium">{r.number ?? "—"}</td>
                  <td className="px-4 py-2 text-sm">{fmtDate(r.registration_date)}</td>
                  <td className="px-4 py-2 text-sm">{r.permanent_reg_no ?? "—"}</td>
                  <td className="px-4 py-2 text-sm">{r.rto_office ?? "—"}</td>
                  <td className="px-4 py-2 text-sm">
                    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium", statusPillClass(r.status))}>
                      {r.status ?? "—"}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    {canManageRegistrations && (
                      <Button size="sm" variant="ghost" onClick={() => setRegDlg({ open: true, record: r })}>
                        <Pencil className="h-3.5 w-3.5" /> Update
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
        </SectionCard>

        {/* Extra Fitting Details */}
        <SectionCard
          title="Extra Fitting Details"
          action={
            canManageUnits ? (
              <Button size="sm" variant="ghost" onClick={() => setFitDlg(true)}>
                <Plus className="h-3.5 w-3.5" /> Add fitting
              </Button>
            ) : undefined
          }
        >
          <EmptyRow text="No extra fittings recorded." hint="Fitting records module coming soon." />
        </SectionCard>
      </div>

      {wsId && (
        <>
          <BookingDialog
            open={bookingDlg.open}
            onOpenChange={(v) => setBookingDlg((prev) => ({ ...prev, open: v, record: v ? prev.record : undefined }))}
            unit={unitCtx}
            workspaceId={wsId}
            record={bookingDlg.record}
            onCreated={(bookingId) => {
              const created = { id: bookingId } as BookingLite;
              setAllocDlg({ open: true, booking: created });
            }}
          />
          <AllocateUnitDialog
            open={allocDlg.open}
            onOpenChange={(v) => setAllocDlg((prev) => ({ ...prev, open: v, booking: v ? prev.booking : undefined }))}
            workspaceId={wsId}
            lockedUnitId={unitId}
            booking={
              allocDlg.booking
                ? {
                    id: allocDlg.booking.id,
                    number: allocDlg.booking.number ?? null,
                    customer_name: allocDlg.booking.customer_name ?? "",
                    customer_phone: allocDlg.booking.customer_phone ?? null,
                    dealer_id: allocDlg.booking.dealer_id ?? null,
                    location_id: allocDlg.booking.location_id ?? null,
                    vehicle_variant_id: allocDlg.booking.vehicle_variant_id ?? null,
                    colour_id: allocDlg.booking.colour_id ?? null,
                    status: allocDlg.booking.status ?? "draft",
                    notes: allocDlg.booking.notes ?? null,
                  }
                : null
            }
          />

          <InvoiceDialog
            open={invoiceDlg.open}
            onOpenChange={(v) => setInvoiceDlg((prev) => ({ ...prev, open: v, record: v ? prev.record : undefined }))}
            unit={unitCtx}
            workspaceId={wsId}
            record={invoiceDlg.record}
            bookingId={latestBookingId}
          />
          <RegistrationDialog
            open={regDlg.open}
            onOpenChange={(v) => setRegDlg((prev) => ({ ...prev, open: v, record: v ? prev.record : undefined }))}
            unit={unitCtx}
            workspaceId={wsId}
            record={regDlg.record}
            invoiceId={latestInvoiceId}
          />
          {transferDlg.bookingId && (
            <BookingTransferDialog
              open={transferDlg.open}
              onOpenChange={(v) => setTransferDlg((prev) => ({ ...prev, open: v }))}
              bookingId={transferDlg.bookingId}
              workspaceId={wsId}
              currentUnit={unitCtx}
              onTransferred={(newId) =>
                navigate({ to: "/c/$slug/stocks/units/$unitId", params: { slug, unitId: newId } })
              }
            />
          )}
        </>
      )}
      <PlaceholderDialog open={fitDlg} onOpenChange={setFitDlg} title="Add extra fitting" />

      <Dialog open={receiveOpen} onOpenChange={setReceiveOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Receive stock</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-muted-foreground">Received at branch</label>
              <select
                className="mt-1 w-full h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
                value={receiveBranch}
                onChange={(e) => setReceiveBranch(e.target.value)}
              >
                <option value="">{dealerName ? `${dealerName} (dealer)` : "Dealer"}</option>
                {receiveBranchOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {locationLabel(b)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Received date</label>
              <input
                type="date"
                className="mt-1 w-full h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
                value={receiveDate}
                onChange={(e) => setReceiveDate(e.target.value)}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Marks this unit as Available at the selected location and stops in-transit counting.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiveOpen(false)}>Cancel</Button>
            <Button onClick={() => receiveMut.mutate()} disabled={receiveMut.isPending}>
              {receiveMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackageCheck className="h-4 w-4" />} Receive
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={locOpen} onOpenChange={setLocOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change location</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-muted-foreground">Location</label>
              <select
                className="mt-1 w-full h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
                value={locTarget}
                onChange={(e) => setLocTarget(e.target.value)}
              >
                <option value={TRANSIT_VALUE}>In Transit (no branch yet)</option>
                <option value="">{dealerName ? `${dealerName} (dealer)` : "Dealer"}</option>
                {receiveBranchOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {locationLabel(b)}
                  </option>
                ))}
              </select>
            </div>
            {locTarget !== TRANSIT_VALUE && (
              <div>
                <label className="text-xs text-muted-foreground">Received date</label>
                <input
                  type="date"
                  className="mt-1 w-full h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
                  value={locDate}
                  onChange={(e) => setLocDate(e.target.value)}
                />
              </div>
            )}
            <div>
              <label className="text-xs text-muted-foreground">Operational Location</label>
              <select
                className="mt-1 w-full h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
                value={locOpLoc}
                onChange={(e) => setLocOpLoc(e.target.value)}
              >
                {operationalOptions(opLocs.data, u.inventory_location).map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            {locTarget === TRANSIT_VALUE && locLocked && (
              <p className="text-xs text-destructive">
                This unit is already {(u.vehicle_status ?? "committed").toLowerCase()} — it cannot be moved back to In Transit.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              {locTarget === TRANSIT_VALUE
                ? "Clears the branch and received date so this unit counts as in transit until received."
                : "Sets the branch, records the received date and marks the unit Available."}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLocOpen(false)}>Cancel</Button>
            <Button
              onClick={() => locMut.mutate()}
              disabled={locMut.isPending || (locTarget === TRANSIT_VALUE && locLocked)}
            >
              {locMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={opOpen} onOpenChange={setOpOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Operational location</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-muted-foreground">Operational Location</label>
              <select
                className="mt-1 w-full h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
                value={opValue}
                onChange={(e) => setOpValue(e.target.value)}
              >
                {operationalOptions(opLocs.data, u.inventory_location).map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <p className="text-xs text-muted-foreground">
              Extra detail only — it does not change the unit's dealer or branch. Choose Default to clear it.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpOpen(false)}>Cancel</Button>
            <Button onClick={() => opMut.mutate()} disabled={opMut.isPending}>
              {opMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={fitOpen} onOpenChange={setFitOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Fitting & condition</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-muted-foreground">Fitting</label>
              <select
                className="mt-1 w-full h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
                value={fitValue}
                onChange={(e) => setFitValue(e.target.value)}
              >
                <option value="">Not set</option>
                <option value="Full Fitting">Full Fitting</option>
                <option value="Unfitted">Unfitted</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Condition</label>
              <select
                className="mt-1 w-full h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
                value={condValue}
                onChange={(e) => setCondValue(e.target.value)}
              >
                <option value="">Not set</option>
                <option value="Good">Good</option>
                <option value="Damaged">Damaged</option>
              </select>
            </div>
            {condValue === "Damaged" && (
              <div>
                <label className="text-xs text-muted-foreground">Damage details</label>
                <textarea
                  rows={3}
                  placeholder="e.g. Side door & sticker damage, needs painting"
                  className="mt-1 w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-sm"
                  value={damageNote}
                  onChange={(e) => setDamageNote(e.target.value)}
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFitOpen(false)}>Cancel</Button>
            <Button onClick={() => fitMut.mutate()} disabled={fitMut.isPending}>
              {fitMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardCheck className="h-4 w-4" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


    </div>
  );
}
