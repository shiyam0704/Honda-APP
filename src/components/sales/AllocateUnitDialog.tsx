import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Pencil, Search } from "lucide-react";
import {
  createSalesRow,
  executeQuery,
  getAuthUser,
  getSalesRowOne,
  pagedSelect,
  selectOne,
  unwrap,
  updateSalesRow,
  updateVehicleUnit,
} from "@/services/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { TextField, SelectField, TextArea } from "@/components/app/FormFields";
import { formatDealerBranch, useLocations } from "@/components/app/DealerBranchFields";
import { useCurrentEmployee } from "@/hooks/use-current-employee";
import { useVehicleCatalog } from "@/components/app/VehicleFields";
import { useSalesEmployees } from "@/components/app/SalesEmployeeField";
import { conditionOf, daysSince, ageToneClass } from "@/lib/stock-fields";
import { cn } from "@/lib/utils";
import { ymd } from "@/lib/dashboard";
import { NOT_LIVE_STATUSES } from "@/lib/record-status";
import { fetchInvoicedUnitIds } from "@/lib/invoiced-units";
import { allocatedUnitStatusPatch, releasedUnitFullPatch, STOCK_QUERY_KEYS } from "@/lib/allocation-unit-status";
import { unitHasLiveCommitment } from "@/lib/invoice-status";

export interface BookingLite {
  id: string;
  number: string | null;
  customer_name: string;
  customer_phone: string | null;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  status: string;
  notes: string | null;
  lead_id?: string | null;
  booked_by_employee_id?: string | null;
}

export interface AllocationForChange {
  id: string;
  number: string | null;
  booking_id: string | null;
  vehicle_unit_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  dealer_id: string | null;
  location_id: string | null;
  frame_number: string | null;
  status: string;
  notes: string | null;
  customer_engagement?: string | null;
  booked_by_employee_id?: string | null;
}

interface UnitRow {
  id: string;
  frame_number: string;
  engine_number: string | null;
  model_name: string | null;
  model_variant: string | null;
  colour_name: string | null;
  vehicle_status: string | null;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  exe_employee_id?: string | null;
  exe_name?: string | null;
  manufacturing_date?: string | null;
  dispatch_date?: string | null;
  received_date?: string | null;
  fitting_status?: string | null;
  condition_status?: string | null;
  damage_note?: string | null;
  inventory_location?: string | null;
}

/** Operational spot of a unit; blank means it sits at the branch itself. */
function spotLabel(u: { inventory_location?: string | null }): string {
  return (u.inventory_location ?? "").trim() || "Default";
}

/**
 * Statuses that mean the bike is not physically on the floor. Sale stamps
 * ("allocated", "sold", …) are NOT here on purpose — live allocation and
 * invoice records decide that, so a stale stamp can never hide free stock.
 */
const OUT_OF_STOCK = new Set(["in transit", "in_transit", "transit", "written off", "written_off", "transferred out", "transferred_out"]);
const EMPTY_IDS = new Set<string>();
/** Sale stamps left on a unit — shown as a hint next to an otherwise free unit. */
const STALE_STAMP = new Set(["allocated", "sold", "invoiced", "registered", "delivered"]);

function matchScore(b: { vehicle_variant_id?: string | null; colour_id?: string | null }, u: UnitRow) {
  let s = 0;
  if (b.vehicle_variant_id && b.vehicle_variant_id === u.vehicle_variant_id) s += 2;
  if (b.colour_id && b.colour_id === u.colour_id) s += 1;
  return s;
}

export function AllocateUnitDialog({
  open,
  onOpenChange,
  workspaceId,
  booking,
  lockedUnitId,
  allocation,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  workspaceId: string | undefined;
  booking?: BookingLite | null;
  /** Unit-first mode: the unit is fixed and only the booking is chosen. */
  lockedUnitId?: string | null;
  /** Change mode: swap the unit on an existing allocation. */
  allocation?: AllocationForChange | null;
}) {
  const qc = useQueryClient();
  const { byId } = useLocations(workspaceId);
  const { data: currentEmployee } = useCurrentEmployee(workspaceId);
  const { models: catalogModels, variants: catalogVariants, colours: catalogColours } = useVehicleCatalog(workspaceId);
  const { data: salesEmployees = [] } = useSalesEmployees(workspaceId);
  const isChange = !!allocation;
  const [bookingId, setBookingId] = useState<string>("");
  const [unitId, setUnitId] = useState<string>("");
  const [date, setDate] = useState(ymd(new Date()));
  const [notes, setNotes] = useState("");
  const [customerEngagement, setCustomerEngagement] = useState("open");
  const [showAll, setShowAll] = useState(false);
  const [forceBooking, setForceBooking] = useState(false);
  const [model, setModel] = useState("");
  const [variant, setVariant] = useState("");
  const [colour, setColour] = useState("");
  const [unitSearch, setUnitSearch] = useState("");
  const [prefillKey, setPrefillKey] = useState("");
  const [bookingSearch, setBookingSearch] = useState("");
  const [editCustomer, setEditCustomer] = useState(false);
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [confirmCrossLocation, setConfirmCrossLocation] = useState(false);


  useEffect(() => {
    if (!open) return;
    setBookingId(allocation?.booking_id ?? booking?.id ?? "");
    setUnitId(lockedUnitId ?? "");
    setDate(ymd(new Date()));
    setNotes(allocation?.notes ?? booking?.notes ?? "");
    setCustomerEngagement(allocation ? (allocation.customer_engagement ?? "") : "open");
    setShowAll(false);
    setForceBooking(false);
    setModel("");
    setVariant("");
    setColour("");
    setUnitSearch("");
    setPrefillKey("");
    setBookingSearch("");
    setEditCustomer(false);
    setConfirmCrossLocation(false);
  }, [open, booking, lockedUnitId, allocation]);


  // Bookings eligible for allocation
  // NOTE: the API caps a response at 1000 rows — page through with pagedSelect.
  const bookingsQ = useQuery({
    enabled: open && !!workspaceId,
    // A cancelled allocation must free its booking the moment the dialog opens.
    refetchOnMount: "always",
    queryKey: ["allocatable-bookings", workspaceId],
    queryFn: async () =>
      unwrap(
        await pagedSelect<BookingLite>({
          table: "sales_bookings",
          columns:
            "id, number, customer_name, customer_phone, dealer_id, location_id, vehicle_variant_id, colour_id, status, notes, lead_id, booked_by_employee_id",
          filters: [
            { op: "eq", column: "workspace_id", value: workspaceId! },
            { op: "in", column: "status", value: ["confirmed", "draft", "converted"] },
          ],
          orderBy: [
            { column: "booking_date", ascending: false },
            { column: "id", ascending: true },
          ],
          label: "allocatable-bookings",
        }),
      ),
  });

  const allocationsQ = useQuery({
    enabled: open && !!workspaceId,
    refetchOnMount: "always",
    queryKey: ["allocations-active", workspaceId],
    queryFn: async () =>
      unwrap(
        await pagedSelect<{ id: string; booking_id: string | null; vehicle_unit_id: string | null; number: string | null; status: string }>({
          table: "sales_allocations",
          columns: "id, booking_id, vehicle_unit_id, number, status",
          filters: [
            { op: "eq", column: "workspace_id", value: workspaceId! },
            { op: "not", column: "status", notOp: "in", value: NOT_LIVE_STATUSES },
          ],
          orderBy: { column: "id", ascending: true },
          label: "allocations-active",
        }),
      ),
  });

  /** Units that carry a live invoice — sold, whatever the unit stamp says. */
  const invoicedUnitsQ = useQuery({
    enabled: open && !!workspaceId,
    refetchOnMount: "always",
    queryKey: ["invoiced-unit-ids", workspaceId],
    queryFn: () => fetchInvoicedUnitIds(workspaceId!),
  });


  const allocatedUnitIds = useMemo(
    () =>
      new Set(
        (allocationsQ.data ?? [])
          .filter((a) => a.id !== allocation?.id)
          .map((a) => a.vehicle_unit_id)
          .filter((x): x is string => !!x),
      ),
    [allocationsQ.data, allocation?.id],
  );
  const allocatedBookingIds = useMemo(
    () =>
      new Set(
        (allocationsQ.data ?? [])
          .filter((a) => a.id !== allocation?.id)
          .map((a) => a.booking_id)
          .filter((x): x is string => !!x),
      ),
    [allocationsQ.data, allocation?.id],
  );

  const selectedBooking = useMemo(
    () =>
      (bookingsQ.data ?? []).find((b) => b.id === bookingId) ??
      (booking && booking.id === bookingId ? booking : null),
    [booking, bookingId, bookingsQ.data],
  );

  // Lead behind the booking — used to fill any vehicle choice the booking is missing.
  const leadQ = useQuery({
    enabled: open && !!selectedBooking?.lead_id,
    queryKey: ["booking-lead", selectedBooking?.lead_id],
    queryFn: async () =>
      unwrap(
        await getSalesRowOne<{ id: string; vehicle_model_id: string | null; vehicle_variant_id: string | null; colour_id: string | null }>(
          "leads",
          [{ op: "eq", column: "id", value: selectedBooking!.lead_id! }],
          "id, vehicle_model_id, vehicle_variant_id, colour_id",
        ),
      ),
  });

  const existingForBooking = useMemo(
    () =>
      (allocationsQ.data ?? []).filter((a) => a.id !== allocation?.id && a.booking_id && a.booking_id === bookingId),
    [allocationsQ.data, bookingId, allocation?.id],
  );

  const UNIT_COLS =
    "id, frame_number, engine_number, model_name, model_variant, colour_name, vehicle_status, dealer_id, location_id, vehicle_model_id, vehicle_variant_id, colour_id, exe_employee_id, exe_name, manufacturing_date, dispatch_date, received_date, fitting_status, condition_status, damage_note, inventory_location";

  // NOTE: the API caps a response at 1000 rows — page through with pagedSelect.
  const unitsQ = useQuery({
    enabled: open && !!workspaceId,
    refetchOnMount: "always",
    queryKey: ["allocatable-units", workspaceId],
    queryFn: async () =>
      unwrap(
        await pagedSelect<UnitRow>({
          table: "vehicle_units",
          columns: UNIT_COLS,
          filters: [{ op: "eq", column: "workspace_id", value: workspaceId! }],
          orderBy: [
            { column: "frame_number", ascending: true },
            { column: "id", ascending: true },
          ],
          label: "allocatable-units",
        }),
      ),
  });

  // Unit-first mode: fetch the locked unit directly so it never depends on the list.
  const lockedUnitQ = useQuery({
    enabled: open && !!lockedUnitId,
    queryKey: ["allocatable-locked-unit", lockedUnitId],
    queryFn: async () =>
      unwrap(
        await selectOne<UnitRow>({
          table: "vehicle_units",
          columns: UNIT_COLS,
          filters: [{ op: "eq", column: "id", value: lockedUnitId! }],
        }),
      ),
  });

  const lockedUnit = useMemo(
    () =>
      lockedUnitId
        ? ((unitsQ.data ?? []).find((u) => u.id === lockedUnitId) ?? lockedUnitQ.data ?? null)
        : null,
    [unitsQ.data, lockedUnitQ.data, lockedUnitId],
  );
  const lockedUnitTaken = !!lockedUnitId && allocatedUnitIds.has(lockedUnitId);


  /**
   * Units that are genuinely free to allocate.
   *
   * Live records decide, not the stamp on the unit: a unit with no live
   * allocation and no live invoice is offered even if an old cancellation left
   * "allocated" behind, so a cancelled allocation never hides a bike.
   */
  const invoicedUnitIds = invoicedUnitsQ.data ?? EMPTY_IDS;
  const freeUnits = useMemo(
    () =>
      (unitsQ.data ?? [])
        .filter((u) => !allocatedUnitIds.has(u.id))
        .filter((u) => u.id === allocation?.vehicle_unit_id || !invoicedUnitIds.has(u.id))
        .filter(
          (u) =>
            u.id === allocation?.vehicle_unit_id ||
            !OUT_OF_STOCK.has((u.vehicle_status ?? "available").toLowerCase()),
        ),
    [unitsQ.data, allocatedUnitIds, invoicedUnitIds, allocation?.vehicle_unit_id],
  );

  /** Free units narrowed to the booking's dealer / branch (unless "show all"). */
  const scopeUnits = useMemo(() => {
    if (showAll || !selectedBooking) return freeUnits;
    return freeUnits.filter((u) => {
      if (selectedBooking.dealer_id && u.dealer_id && u.dealer_id !== selectedBooking.dealer_id) return false;
      if (selectedBooking.location_id && u.location_id && u.location_id !== selectedBooking.location_id) return false;
      return true;
    });
  }, [freeUnits, showAll, selectedBooking]);

  const variantToModel = useMemo(() => {
    const m = new Map<string, string>();
    // The catalogue is the source of truth; unit rows only fill any gaps.
    for (const v of catalogVariants) {
      if (v.id && v.vehicle_model_id) m.set(v.id, v.vehicle_model_id);
    }
    for (const u of unitsQ.data ?? []) {
      if (u.vehicle_variant_id && u.vehicle_model_id && !m.has(u.vehicle_variant_id)) {
        m.set(u.vehicle_variant_id, u.vehicle_model_id);
      }
    }
    return m;
  }, [unitsQ.data, catalogVariants]);

  const modelNameById = useMemo(
    () => new Map(catalogModels.map((m) => [m.id, m.name] as const)),
    [catalogModels],
  );
  const variantNameById = useMemo(
    () => new Map(catalogVariants.map((v) => [v.id, v.name] as const)),
    [catalogVariants],
  );
  /** Colour names come from the catalogue, with unit rows filling any gaps. */
  const colourNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of catalogColours) if (c.id && c.name) m.set(c.id, c.name);
    for (const u of unitsQ.data ?? []) {
      if (u.colour_id && u.colour_name && !m.has(u.colour_id)) m.set(u.colour_id, u.colour_name);
    }
    return m;
  }, [catalogColours, unitsQ.data]);

  // Prefill model / variant / colour from the booking, falling back to its lead.
  useEffect(() => {
    if (!open || !selectedBooking) return;
    const key = `${selectedBooking.id}:${leadQ.data?.id ?? ""}`;
    if (prefillKey === key) return;
    setPrefillKey(key);
    const v = selectedBooking.vehicle_variant_id ?? leadQ.data?.vehicle_variant_id ?? "";
    const c = selectedBooking.colour_id ?? leadQ.data?.colour_id ?? "";
    const m = (v ? variantToModel.get(v) : undefined) ?? leadQ.data?.vehicle_model_id ?? "";
    setModel(m ?? "");
    setVariant(v ?? "");
    setColour(c ?? "");
  }, [open, selectedBooking, leadQ.data, variantToModel, prefillKey]);

  const modelOptions = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const u of scopeUnits) {
      if (!u.vehicle_model_id) continue;
      const cur = map.get(u.vehicle_model_id) ?? { label: u.model_name ?? "Model", count: 0 };
      cur.count += 1;
      map.set(u.vehicle_model_id, cur);
    }
    const list = [...map.entries()].map(([value, v]) => ({ value, label: `${v.label} — ${v.count} available` }));
    list.sort((a, b) => a.label.localeCompare(b.label));
    if (model && !map.has(model)) list.unshift({ value: model, label: `${modelNameById.get(model) ?? "Booked model"} — no stock` });
    return list;
  }, [scopeUnits, model, modelNameById]);

  const variantOptions = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const u of scopeUnits) {
      if (model && u.vehicle_model_id !== model) continue;
      if (!u.vehicle_variant_id) continue;
      const cur = map.get(u.vehicle_variant_id) ?? { label: u.model_variant ?? "Variant", count: 0 };
      cur.count += 1;
      map.set(u.vehicle_variant_id, cur);
    }
    const list = [...map.entries()].map(([value, v]) => ({ value, label: `${v.label} — ${v.count} available` }));
    list.sort((a, b) => a.label.localeCompare(b.label));
    if (variant && !map.has(variant)) list.unshift({ value: variant, label: `${variantNameById.get(variant) ?? "Booked variant"} — no stock` });
    return list;
  }, [scopeUnits, model, variant, variantNameById]);

  const colourOptions = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const u of scopeUnits) {
      if (model && u.vehicle_model_id !== model) continue;
      if (variant && u.vehicle_variant_id !== variant) continue;
      if (!u.colour_id) continue;
      const cur = map.get(u.colour_id) ?? { label: u.colour_name ?? "Colour", count: 0 };
      cur.count += 1;
      map.set(u.colour_id, cur);
    }
    const list = [...map.entries()].map(([value, v]) => ({ value, label: `${v.label} — ${v.count} available` }));
    list.sort((a, b) => a.label.localeCompare(b.label));
    if (colour && !map.has(colour)) {
      list.unshift({ value: colour, label: `${colourNameById.get(colour) ?? "Booked colour"} — no stock` });
    }
    return list;
  }, [scopeUnits, model, variant, colour, colourNameById]);

  /** "MODEL · VARIANT · COLOUR" for the booked choice, for the no-stock note. */
  const bookedChoiceLabel = [
    model ? modelNameById.get(model) : null,
    variant ? variantNameById.get(variant) : null,
    colour ? colourNameById.get(colour) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const noStockForChoice =
    (!!model && !modelOptions.some((o) => o.value === model && !o.label.endsWith("no stock"))) ||
    (!!variant && !variantOptions.some((o) => o.value === variant && !o.label.endsWith("no stock"))) ||
    (!!colour && !colourOptions.some((o) => o.value === colour && !o.label.endsWith("no stock")));

  const units = useMemo(() => {
    const term = unitSearch.trim().toLowerCase();
    return scopeUnits
      .filter((u) => {
        if (model && u.vehicle_model_id !== model) return false;
        if (variant && u.vehicle_variant_id !== variant) return false;
        if (colour && u.colour_id !== colour) return false;
        if (!term) return true;
        return [u.frame_number, u.engine_number, u.model_name, u.model_variant, u.colour_name, u.inventory_location, formatDealerBranch(u.dealer_id, u.location_id, byId)]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(term));
      })
      .slice(0, 200);
  }, [scopeUnits, model, variant, colour, unitSearch, byId]);

  const selectedUnit = (unitsQ.data ?? []).find((u) => u.id === unitId) ?? null;

  /** Executive the allocation will belong to — same order resolveExec uses. */
  const allocExecId =
    (isChange ? allocation?.booked_by_employee_id : null) ??
    selectedBooking?.booked_by_employee_id ??
    selectedUnit?.exe_employee_id ??
    currentEmployee?.id ??
    null;

  /** That executive's home dealer / branch, for the cross-location warning. */
  const execLocationQ = useQuery({
    enabled: open && !!allocExecId,
    queryKey: ["alloc-exec-location", allocExecId],
    queryFn: async () => {
      const res = await selectOne<{ name: string | null; dealer_id: string | null; location_id: string | null }>({
        table: "employees",
        columns: "name, dealer_id, location_id",
        filters: [{ op: "eq", column: "id", value: allocExecId }],
      });
      return res.data ?? null;
    },
  });

  /** Unit sits at a different dealer/branch than the executive → confirm before saving. */
  const crossLocation = useMemo(() => {
    const exec = execLocationQ.data;
    if (!selectedUnit || !exec) return null;
    if (!exec.dealer_id && !exec.location_id) return null; // executive has no home branch set
    const unitDealer = selectedUnit.dealer_id ?? null;
    const unitLoc = selectedUnit.location_id ?? null;
    if (exec.dealer_id && unitDealer && exec.dealer_id !== unitDealer) {
      return { kind: "dealer" as const, exec };
    }
    if (exec.location_id && unitLoc && exec.location_id !== unitLoc) {
      return { kind: "branch" as const, exec };
    }
    return null;
  }, [selectedUnit, execLocationQ.data]);

  /** Executive shown next to the customer: the booking's, else the unit's EXE.NAME. */
  const bookingExecutiveName = useMemo(() => {
    const id = selectedBooking?.booked_by_employee_id ?? null;
    return (id ? salesEmployees.find((e) => e.id === id)?.name : null) ?? selectedUnit?.exe_name ?? null;
  }, [selectedBooking, salesEmployees, selectedUnit]);

  /** Bookings this dialog may allocate, best match first. */
  const eligibleBookings = useMemo(() => {
    const list = (bookingsQ.data ?? []).filter(
      (b) => b.id === bookingId || forceBooking || !allocatedBookingIds.has(b.id),
    );
    // Unit-first: surface bookings that match this unit's variant/colour first.
    return lockedUnit
      ? [...list].sort((a, b) => matchScore(b, lockedUnit) - matchScore(a, lockedUnit))
      : list;
  }, [bookingsQ.data, allocatedBookingIds, bookingId, forceBooking, lockedUnit]);

  /** Search results for the customer picker. */
  const bookingMatches = useMemo(() => {
    const term = bookingSearch.trim().toLowerCase();
    const rows = term
      ? eligibleBookings.filter((b) =>
          [b.customer_name, b.customer_phone, b.number, variantNameById.get(b.vehicle_variant_id ?? "")]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(term)),
        )
      : eligibleBookings;
    return rows.slice(0, 50);
  }, [eligibleBookings, bookingSearch, variantNameById]);


  /** Open the inline customer editor, prefilled from the allocation or booking. */
  const startEditCustomer = () => {
    setCustName(allocation?.customer_name ?? selectedBooking?.customer_name ?? "");
    setCustPhone(allocation?.customer_phone ?? selectedBooking?.customer_phone ?? "");
    setEditCustomer(true);
  };

  /** Correct the customer name / mobile on the allocation, its booking and the customer record. */
  const saveCustomer = useMutation({
    mutationFn: async () => {
      const name = custName.trim();
      const phone = custPhone.trim() || null;
      if (!name) throw new Error("Customer name is required");

      if (allocation) {
        unwrap(await updateSalesRow("sales_allocations", allocation.id, { customer_name: name, customer_phone: phone }));
      }
      const bId = allocation?.booking_id ?? selectedBooking?.id ?? null;
      if (bId) {
        unwrap(await updateSalesRow("sales_bookings", bId, { customer_name: name, customer_phone: phone }));
        const bkRes = await getSalesRowOne<{ customer_id: string | null }>(
          "sales_bookings",
          [{ op: "eq", column: "id", value: bId }],
          "customer_id",
        );
        const customerId = bkRes.data?.customer_id ?? null;
        if (customerId) {
          await updateSalesRow("customers", customerId, { name, mobile: phone });
        }
      }
      return { name, phone };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["sales_allocations"] });
      qc.invalidateQueries({ queryKey: ["sales_bookings"] });
      qc.invalidateQueries({ queryKey: ["allocations-active"] });
      qc.invalidateQueries({ queryKey: ["allocatable-bookings"] });
      qc.invalidateQueries({ queryKey: ["customers"] });
      setEditCustomer(false);
      toast.success("Customer details updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const save = useMutation({

    mutationFn: async () => {
      if (!workspaceId) throw new Error("No workspace");
      if (!selectedUnit) throw new Error("Select a vehicle unit");

      /** Allocation executive: booking's executive, then the unit's EXE.NAME, then me. */
      const resolveExec = async (existing?: string | null) => {
        const id =
          existing ??
          selectedBooking?.booked_by_employee_id ??
          selectedUnit.exe_employee_id ??
          currentEmployee?.id ??
          null;
        let name: string | null = selectedUnit.exe_name ?? null;
        if (id) {
          const empRes = await selectOne<{ name: string | null }>({
            table: "employees",
            columns: "name",
            filters: [{ op: "eq", column: "id", value: id }],
          });
          name = empRes.data?.name ?? name;
        }
        return { id, name };
      };

      if (isChange && allocation) {
        if (allocation.status !== "allocated") {
          throw new Error("This allocation is already invoiced — cancel the invoice before changing the unit.");
        }
        const oldUnitId = allocation.vehicle_unit_id;
        if (oldUnitId === selectedUnit.id) throw new Error("Pick a different unit");
        const exec = await resolveExec(allocation.booked_by_employee_id ?? null);
        const updateRes = await updateSalesRow("sales_allocations", allocation.id, {
          vehicle_unit_id: selectedUnit.id,
          vehicle_model_id: selectedUnit.vehicle_model_id,
          vehicle_variant_id: selectedUnit.vehicle_variant_id,
          colour_id: selectedUnit.colour_id,
          frame_number: selectedUnit.frame_number,
          engine_number: selectedUnit.engine_number,
          notes: notes.trim() || null,
          customer_engagement: customerEngagement,
          booked_by_employee_id: exec.id,
        });
        if (!updateRes.ok) {
          if (String(updateRes.error?.message ?? "").includes("sales_allocations_unit_active_uidx")) {
            throw new Error("This unit is already allocated to another customer.");
          }
          unwrap(updateRes);
        }
        if (oldUnitId) {
          const oldUnit = unwrap(
            await selectOne<{ location_id: string | null }>({
              table: "vehicle_units",
              columns: "location_id",
              filters: [{ op: "eq", column: "id", value: oldUnitId }],
            }),
          );
          const held = oldUnit
            ? unwrap(await executeQuery((db) => unitHasLiveCommitment(db, oldUnitId, { allocationId: allocation.id })))
            : false;
          if (oldUnit && !held) {
            unwrap(await updateVehicleUnit(oldUnitId, releasedUnitFullPatch(oldUnit)));
          }
        }
        await updateVehicleUnit(selectedUnit.id, {
          // Allocation supersedes the booking, so the booking marker goes.
          ...allocatedUnitStatusPatch(),
          booking_status: null,
          booking_date: null,
          exe_employee_id: exec.id,
          ...(exec.name ? { exe_name: exec.name } : {}),
        });
        if (allocation.booking_id) {
        }
        return { changedFrom: allocation.frame_number, changedTo: selectedUnit.frame_number };
      }

      if (!selectedBooking) throw new Error("Select a booking");
      const userRes = await getAuthUser();
      const exec = await resolveExec();
      const payload = {
        workspace_id: workspaceId,
        number: null,
        allocation_date: date,
        booking_id: selectedBooking.id,
        vehicle_unit_id: selectedUnit.id,
        customer_name: selectedBooking.customer_name,
        customer_phone: selectedBooking.customer_phone,
        dealer_id: selectedBooking.dealer_id ?? selectedUnit.dealer_id,
        location_id: selectedBooking.location_id ?? selectedUnit.location_id,
        vehicle_model_id: selectedUnit.vehicle_model_id,
        vehicle_variant_id: selectedUnit.vehicle_variant_id ?? selectedBooking.vehicle_variant_id,
        colour_id: selectedUnit.colour_id ?? selectedBooking.colour_id,
        frame_number: selectedUnit.frame_number,
        engine_number: selectedUnit.engine_number,
        status: "allocated",
        notes: notes.trim() || null,
        customer_engagement: customerEngagement,
        booked_by_employee_id: exec.id,
        created_by: userRes.data?.id ?? null,
      };
      const insertRes = await createSalesRow("sales_allocations", payload);
      if (!insertRes.ok) {
        if (String(insertRes.error?.message ?? "").includes("sales_allocations_unit_active_uidx")) {
          throw new Error("This unit is already allocated to another customer.");
        }
        unwrap(insertRes);
      }
      await updateVehicleUnit(selectedUnit.id, {
        // Allocation supersedes the booking, so the booking marker goes.
        ...allocatedUnitStatusPatch(),
        booking_status: null,
        booking_date: null,
        exe_employee_id: exec.id,
        ...(exec.name ? { exe_name: exec.name } : {}),
      });
      return null;
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["sales_allocations"] });
      qc.invalidateQueries({ queryKey: ["allocations-active"] });
      qc.invalidateQueries({ queryKey: ["allocatable-units"] });
      qc.invalidateQueries({ queryKey: ["allocations-for-unit"] });
      qc.invalidateQueries({ queryKey: ["bookings-for-unit"] });
      qc.invalidateQueries({ queryKey: ["sales_bookings"] });
      for (const key of STOCK_QUERY_KEYS) qc.invalidateQueries({ queryKey: key });
      toast.success(
        res
          ? `Allocation moved from ${res.changedFrom ?? "previous unit"} to ${res.changedTo}`
          : "Unit allocated to customer",
      );
      onOpenChange(false);
    },
    onError: (e: Error) => {
      toast.error(e.message);
      qc.invalidateQueries({ queryKey: ["allocations-active"] });
      qc.invalidateQueries({ queryKey: ["allocatable-units"] });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isChange ? "Change allocated unit" : "Allocate vehicle unit"}</DialogTitle>
          <DialogDescription>
            {isChange
              ? "The customer stays the same — pick the replacement vehicle. The old unit goes back to available stock."
              : lockedUnitId
                ? "This unit is fixed — choose the booking it should be allocated to."
                : "Pick a booking, choose model / variant / colour in stock, then search the exact unit."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); if (crossLocation) setConfirmCrossLocation(true); else save.mutate(); }} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {isChange ? (
            <div className="sm:col-span-2 rounded-md border bg-muted/40 p-3 text-xs space-y-1">
              <div><span className="text-muted-foreground">Allocation: </span><span className="font-mono">{allocation?.number ?? allocation?.id.slice(0, 8)}</span></div>
              <div className="flex items-center gap-2">
                <span><span className="text-muted-foreground">Customer: </span><span className="font-medium">{allocation?.customer_name}</span>{allocation?.customer_phone ? ` · ${allocation.customer_phone}` : ""}</span>
                <Button type="button" variant="ghost" size="sm" className="h-6 px-2" onClick={startEditCustomer}>
                  <Pencil className="h-3 w-3 mr-1" /> Edit
                </Button>
              </div>
              <div><span className="text-muted-foreground">Current frame: </span><span className="font-mono">{allocation?.frame_number ?? "—"}</span></div>
            </div>
          ) : (
            <div className="sm:col-span-2 space-y-1.5">
              <Label>Customer / booking *</Label>
              {selectedBooking ? (
                <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{selectedBooking.customer_name}</div>
                    <div className="text-muted-foreground truncate">
                      {[selectedBooking.customer_phone, selectedBooking.number ?? selectedBooking.id.slice(0, 8)].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => { setBookingId(""); setUnitId(""); setPrefillKey(""); setEditCustomer(false); }}
                  >
                    Change
                  </Button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      className="pl-8"
                      placeholder="Search customer name, mobile or booking no."
                      value={bookingSearch}
                      onChange={(e) => setBookingSearch(e.target.value)}
                    />
                  </div>
                  <div className="max-h-56 overflow-y-auto rounded-md border divide-y divide-border">
                    {bookingMatches.length === 0 ? (
                      <div className="p-3 text-xs text-muted-foreground">No matching bookings.</div>
                    ) : (
                      bookingMatches.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => { setBookingId(b.id); setUnitId(lockedUnitId ?? ""); setPrefillKey(""); }}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-muted/60"
                        >
                          <div className="font-medium">{b.customer_name}{b.customer_phone ? ` · ${b.customer_phone}` : ""}</div>
                          <div className="text-muted-foreground">
                            {[b.number ?? b.id.slice(0, 8), variantNameById.get(b.vehicle_variant_id ?? "")]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {!isChange && selectedBooking && (
            <div className="sm:col-span-2 rounded-md border bg-muted/40 p-3 text-xs space-y-1">
              <div className="flex items-center gap-2">
                <span><span className="text-muted-foreground">Customer: </span><span className="font-medium">{selectedBooking.customer_name}</span>{selectedBooking.customer_phone ? ` · ${selectedBooking.customer_phone}` : ""}</span>
                <Button type="button" variant="ghost" size="sm" className="h-6 px-2" onClick={startEditCustomer}>
                  <Pencil className="h-3 w-3 mr-1" /> Edit
                </Button>
              </div>
              <div><span className="text-muted-foreground">Executive: </span><span className="font-medium">{bookingExecutiveName ?? "—"}</span></div>
              <div><span className="text-muted-foreground">Dealer / Branch: </span>{formatDealerBranch(selectedBooking.dealer_id, selectedBooking.location_id, byId)}</div>
            </div>
          )}

          {editCustomer && (
            <div className="sm:col-span-2 rounded-md border p-3 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TextField label="Customer name *" value={custName} onChange={setCustName} />
                <TextField label="Mobile" value={custPhone} onChange={setCustPhone} />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditCustomer(false)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={saveCustomer.isPending || !custName.trim()}
                  onClick={() => saveCustomer.mutate()}
                >
                  {saveCustomer.isPending ? "Saving…" : "Save customer"}
                </Button>
              </div>
            </div>
          )}

          <div className="sm:col-span-2">
            <SelectField
              label="Customer engagement"
              value={customerEngagement}
              onChange={setCustomerEngagement}
              options={[
                { value: "fixed", label: "Fixed" },
                { value: "open", label: "Open" },
              ]}
              allowEmpty={false}
            />
          </div>


          {!isChange && existingForBooking.length > 0 && (
            <div className="sm:col-span-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-xs space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                <div>
                  This booking already has an active allocation ({existingForBooking.map((a) => a.number ?? a.id.slice(0, 8)).join(", ")}).
                  Cancel it first, or confirm below to allocate an extra unit.
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={forceBooking} onChange={(e) => setForceBooking(e.target.checked)} />
                Yes, allocate another unit to this booking
              </label>
            </div>
          )}

          {lockedUnitTaken && (
            <div className="sm:col-span-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
              <div>This unit is already allocated to another customer.</div>
            </div>
          )}

          {!lockedUnitId && (
            <>
              <SelectField
                label="Model"
                value={model}
                onChange={(v) => { setModel(v); setVariant(""); setColour(""); setUnitId(""); }}
                options={modelOptions}
              />
              <SelectField
                label="Variant"
                value={variant}
                onChange={(v) => { setVariant(v); setColour(""); setUnitId(""); }}
                options={variantOptions}
              />
              <div className="sm:col-span-2">
                <SelectField
                  label="Colour (in stock)"
                  value={colour}
                  onChange={(v) => { setColour(v); setUnitId(""); }}
                  options={colourOptions}
                />
              </div>

              {noStockForChoice && (
                <div className="sm:col-span-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-2.5 text-xs">
                  {bookedChoiceLabel || "The booked vehicle choice"} has no free stock here — change the model / variant / colour above, or tick “show all”.
                </div>
              )}

              <div className="sm:col-span-2 space-y-1.5">
                <Label>Vehicle unit (frame / engine) *</Label>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-8"
                    placeholder="Search frame no., engine no. or location"
                    value={unitSearch}
                    onChange={(e) => setUnitSearch(e.target.value)}
                  />
                </div>
                <div className="max-h-56 overflow-y-auto rounded-md border divide-y divide-border">
                  {units.length === 0 ? (
                    <div className="p-3 text-xs text-muted-foreground">No matching units in stock.</div>
                  ) : (
                    units.map((u) => {
                      const mfgAge = daysSince(u.manufacturing_date);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => setUnitId(u.id)}
                          className={`w-full text-left px-3 py-2 text-xs hover:bg-muted/60 ${unitId === u.id ? "bg-primary/10" : ""}`}
                        >
                          <div className="font-mono">{u.frame_number}{u.engine_number ? ` / ${u.engine_number}` : ""}</div>
                          <div className="text-muted-foreground">
                            {[u.model_name, u.model_variant, u.colour_name].filter(Boolean).join(" · ") || "Unit"}
                            {" — "}
                            {formatDealerBranch(u.dealer_id, u.location_id, byId)}
                            {u.vehicle_status ? ` · ${u.vehicle_status}` : ""}
                          </div>
                          <div className="text-muted-foreground">Spot: {spotLabel(u)}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", ageToneClass(mfgAge))}>
                              Mfg age {mfgAge == null ? "—" : `${mfgAge}d`}
                            </span>
                            {STALE_STAMP.has((u.vehicle_status ?? "").toLowerCase()) && (
                              <span className="rounded-full px-2 py-0.5 text-[10px] font-medium bg-amber-500/15 text-amber-600 dark:text-amber-400">
                                Free — old {u.vehicle_status} mark
                              </span>
                            )}
                            {u.fitting_status && (
                              <span className="rounded-full px-2 py-0.5 text-[10px] font-medium bg-sky-500/15 text-sky-600 dark:text-sky-400">
                                {u.fitting_status}
                              </span>
                            )}
                            {(
                              <span
                                className={cn(
                                  "rounded-full px-2 py-0.5 text-[10px] font-medium",
                                  conditionOf(u) === "Damaged"
                                    ? "bg-red-500/15 text-red-600 dark:text-red-400"
                                    : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
                                )}
                              >
                                {conditionOf(u)}
                              </span>
                            )}
                          </div>
                          {conditionOf(u) === "Damaged" && u.damage_note && (
                            <div className="mt-0.5 text-[11px] text-red-600 dark:text-red-400 truncate">Damage: {u.damage_note}</div>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
                <label className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input type="checkbox" checked={showAll} onChange={(e) => { setShowAll(e.target.checked); setUnitId(""); }} />
                  Show all available units (ignore booking branch match)
                </label>
              </div>
            </>
          )}

          {selectedUnit && (() => {
            const mfgAge = daysSince(selectedUnit.manufacturing_date);
            const fmt = (d?: string | null) => d ? new Date(d).toLocaleDateString(undefined, { year: "2-digit", month: "short", day: "numeric" }) : "—";
            return (
              <div className="sm:col-span-2 rounded-md border bg-muted/40 p-3 text-xs grid grid-cols-2 gap-2">
                <div><span className="text-muted-foreground">Frame: </span><span className="font-mono">{selectedUnit.frame_number}</span></div>
                <div><span className="text-muted-foreground">Engine: </span><span className="font-mono">{selectedUnit.engine_number ?? "—"}</span></div>
                <div><span className="text-muted-foreground">Model: </span>{[selectedUnit.model_name, selectedUnit.model_variant].filter(Boolean).join(" ") || "—"}</div>
                <div><span className="text-muted-foreground">Colour: </span>{selectedUnit.colour_name ?? "—"}</div>
                <div className="col-span-2"><span className="text-muted-foreground">Location: </span>{formatDealerBranch(selectedUnit.dealer_id, selectedUnit.location_id, byId)}</div>
                <div className="col-span-2"><span className="text-muted-foreground">Operational Location: </span>{spotLabel(selectedUnit)}</div>
                <div className="col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-muted-foreground">
                  <span><span className="text-muted-foreground">Dispatch: </span>{fmt(selectedUnit.dispatch_date)}</span>
                  <span><span className="text-muted-foreground">Received: </span>{fmt(selectedUnit.received_date)}</span>
                </div>
                <div className="col-span-2 flex flex-wrap items-center gap-1.5">
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", ageToneClass(mfgAge))}>
                    Mfg age {mfgAge == null ? "—" : `${mfgAge}d`}
                  </span>
                  {selectedUnit.fitting_status && (
                    <span className="rounded-full px-2 py-0.5 text-[10px] font-medium bg-sky-500/15 text-sky-600 dark:text-sky-400">
                      {selectedUnit.fitting_status}
                    </span>
                  )}
                  {(
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-medium",
                        conditionOf(selectedUnit) === "Damaged"
                          ? "bg-red-500/15 text-red-600 dark:text-red-400"
                          : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
                      )}
                    >
                      {conditionOf(selectedUnit)}
                    </span>
                  )}
                </div>
                {conditionOf(selectedUnit) === "Damaged" && selectedUnit.damage_note && (
                  <div className="col-span-2 text-[11px] text-red-600 dark:text-red-400">Damage: {selectedUnit.damage_note}</div>
                )}
              </div>
            );
          })()}

          {!isChange && <TextField label="Date" type="date" value={date} onChange={setDate} required />}
          <div className="sm:col-span-2">
            <TextArea label="Notes" value={notes} onChange={setNotes} />
          </div>

          <DialogFooter className="sm:col-span-2 gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button
              type="submit"
              disabled={
                save.isPending ||
                (!isChange && !bookingId) ||
                !unitId ||
                !customerEngagement ||
                (isChange && unitId === allocation?.vehicle_unit_id) ||
                lockedUnitTaken ||
                (!isChange && existingForBooking.length > 0 && !forceBooking)
              }
              className="bg-gradient-primary text-white"
            >
              {save.isPending ? (isChange ? "Updating…" : "Allocating…") : isChange ? "Change unit" : "Allocate unit"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      <AlertDialog open={confirmCrossLocation} onOpenChange={setConfirmCrossLocation}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Allocate stock from another {crossLocation?.kind === "dealer" ? "dealer" : "branch"}?</AlertDialogTitle>
            <AlertDialogDescription>
              {crossLocation && selectedUnit ? (
                <>
                  This bike is at <span className="font-medium">{formatDealerBranch(selectedUnit.dealer_id, selectedUnit.location_id, byId)}</span>
                  {selectedUnit.inventory_location ? ` (${selectedUnit.inventory_location})` : ""}, but the booking
                  executive <span className="font-medium">{crossLocation.exec.name ?? "—"}</span> belongs
                  to <span className="font-medium">{formatDealerBranch(crossLocation.exec.dealer_id, crossLocation.exec.location_id, byId)}</span>.
                  Allocate anyway?
                </>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmCrossLocation(false);
                save.mutate();
              }}
            >
              Allocate anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
