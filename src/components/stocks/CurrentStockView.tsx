import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { ChevronRight, Check, ChevronDown, Download, LayoutGrid, List as ListIcon, Loader2, PackageCheck, Search as SearchIcon, X, CalendarCheck } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  listProducts,
  listVehicleUnitsPaged,
  pagedSelect,
  unwrap,
  updateVehicleUnitsWhere,
} from "@/services/database";
import { OptimizedProductImage } from "@/components/products/OptimizedProductImage";
import { fetchPendingBookingIds } from "@/lib/booking-counts";
import { fetchPendingAllocations } from "@/lib/allocation-counts";
import { useInvoicedUnitIds } from "@/lib/invoiced-units";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter } from "@/lib/scope";
import { useLocations, shortLocationLabel, locationLabel } from "@/components/app/DealerBranchFields";
import { useOperationalLocations, operationalOptions } from "@/lib/operational-locations";

import { useVehicleCatalog } from "@/components/app/VehicleFields";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { BookingDialog, type UnitCtx } from "@/components/stocks/unit-dialogs";
import { ageToneClass, conditionOf, daysSince, isInStock, isOutOfStock, isInTransit, isSold, isUnitInTransit, unitBucket } from "@/lib/stock-fields";
import { ymd } from "@/lib/dashboard";
import { useLoadPlanProgress } from "@/lib/load-plan-progress";
import { downloadStockXlsx, type StockExportRow } from "@/lib/stock-xlsx";


const EMPTY_IDS: Set<string> = new Set();

export type CurrentStockSearch = {
  /** Legacy key kept so old `?view=list` links still open. */
  view?: "grid" | "list";

  model?: string;
  variant?: string;
  colour?: string;
  q?: string;
  category?: string;
};

export type CurrentStockPatch = Partial<CurrentStockSearch> & {
  model?: string | undefined;
  variant?: string | undefined;
  colour?: string | undefined;
  q?: string | undefined;
  category?: string | undefined;
};

interface BookingRow {
  id: string;
  status: string | null;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
}

interface UnitRow {

  id: string;
  dealer_id: string | null;
  location_id: string | null;
  product_id: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  frame_number: string | null;
  vehicle_status: string | null;
  physical_status: string | null;
  model_name: string | null;
  model_variant: string | null;
  colour_name: string | null;
  engine_number: string | null;
  model_category: string | null;
  manufacturing_date: string | null;
  hmsi_load_ref: string | null;
  mrn_date: string | null;
  dispatch_date: string | null;
  exe_name: string | null;
  customer_name: string | null;
  booking_date: string | null;
  booking_status: string | null;
  sub_status: string | null;
  received_date: string | null;
  fitting_status: string | null;
  condition_status: string | null;
  damage_note: string | null;
  inventory_location: string | null;
}

/** Filter key for a unit's operational spot; "" means Default (no spot set). */
const SPOT_DEFAULT = "__default__";
function spotKey(u: { inventory_location?: string | null }): string {
  const v = (u.inventory_location ?? "").trim();
  return v ? v : SPOT_DEFAULT;
}
function spotLabel(u: { inventory_location?: string | null }): string {
  return (u.inventory_location ?? "").trim() || "Default";
}



function statusPillClass(status: string | null | undefined) {
  const s = (status ?? "").toLowerCase();
  if (s.includes("transit")) return "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400";
  if (s === "available" || s.startsWith("received")) return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400";
  if (s.includes("book")) return "bg-amber-500/15 text-amber-600 dark:text-amber-400";
  if (s.includes("network") || s.includes("allocat")) return "bg-teal-500/15 text-teal-600 dark:text-teal-400";
  if (s.includes("sold") || s.includes("invoic")) return "bg-slate-500/15 text-slate-600 dark:text-slate-400";
  return "bg-muted text-muted-foreground";
}

// Visibility filter: in-transit units stay listed (with their own status), but they
// are not counted as available anywhere.
function isUnitAvailable(u: UnitRow) {
  return isInStock(u.vehicle_status);
}


function MultiSelect({ label, options, selected, onChange }: {
  label: string;
  options: { id: string; name: string; hex?: string | null }[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const [open, setOpen] = useState(false);
  const toggle = (id: string) => {
    const n = new Set(selected);
    if (n.has(id)) n.delete(id); else n.add(id);
    onChange(n);
  };
  const count = selected.size;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 gap-2 font-normal">
          {label}
          {count > 0 && <span className="rounded-full bg-primary/15 text-primary text-[11px] px-1.5 py-0.5">{count}</span>}
          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder={`Search ${label.toLowerCase()}…`} />
          <CommandList>
            <CommandEmpty>None found.</CommandEmpty>
            <CommandGroup>
              {count > 0 && (
                <CommandItem onSelect={() => onChange(new Set())} className="text-xs text-muted-foreground">
                  Clear selection
                </CommandItem>
              )}
              {options.map((o) => {
                const isOn = selected.has(o.id);
                return (
                  <CommandItem key={o.id} value={o.name} onSelect={() => toggle(o.id)} className="gap-2">
                    <div className={cn("h-4 w-4 rounded border flex items-center justify-center", isOn ? "bg-primary border-primary text-primary-foreground" : "border-input")}>
                      {isOn && <Check className="h-3 w-3" />}
                    </div>
                    {o.hex !== undefined && (
                      <span className="h-4 w-4 rounded border border-border/50" style={{ background: o.hex || "transparent" }} />
                    )}
                    <span className="truncate">{o.name}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function CountsPill({ available, booked = 0, transit = 0, allocated = 0, future }: { available: number; booked?: number; transit?: number; allocated?: number; future?: number }) {
  return (
    <div className="flex items-center gap-1.5 text-xs flex-wrap">
      <span className="rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 font-medium">{available} available</span>
      {transit > 0 && (
        <span className="rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 font-medium">{transit} in transit</span>
      )}
      {booked > 0 && (
        <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-2 py-0.5 font-medium">{booked} booking{booked === 1 ? "" : "s"}</span>
      )}
      {allocated > 0 && (
        <span className="rounded-full bg-teal-500/15 text-teal-600 dark:text-teal-400 px-2 py-0.5 font-medium">{allocated} allocated</span>
      )}
      {future != null && future > 0 && (
        <span className="rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-400 px-2 py-0.5 font-medium">{future} future</span>
      )}
    </div>

  );
}

type TileRow = { id: string; name: string; hex?: string | null; available: number; booked: number; transit: number; allocated: number };

function TileTable<T extends TileRow>({
  head,
  rows,
  onRow,
  renderName,
  renderActions,
  future,
}: {
  future?: (id: string) => number;
  head: string;
  rows: T[];
  onRow: (id: string) => void;
  renderName?: (row: T) => React.ReactNode;
  renderActions?: (row: T) => React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border/60 overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="text-left font-medium px-3 py-2">{head}</th>
            <th className="text-right font-medium px-3 py-2">Available</th>
            <th className="text-right font-medium px-3 py-2">In Transit</th>
            <th className="text-right font-medium px-3 py-2">Bookings</th>
            <th className="text-right font-medium px-3 py-2">Allocated</th>
            {future && <th className="text-right font-medium px-3 py-2">Future</th>}
            
            {renderActions && <th className="px-3 py-2" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              onClick={() => onRow(r.id)}
              className="border-t border-border/50 hover:bg-muted/40 cursor-pointer"
            >
              <td className="px-3 py-2 font-medium">{renderName ? renderName(r) : r.name}</td>
              <td className="px-3 py-2 text-right">{r.available}</td>
              <td className="px-3 py-2 text-right">{r.transit}</td>
              <td className="px-3 py-2 text-right">{r.booked}</td>
              <td className="px-3 py-2 text-right">{r.allocated}</td>
              {future && <td className="px-3 py-2 text-right">{future(r.id)}</td>}
              
              {renderActions && <td className="px-3 py-2">{renderActions(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


/** Sentinel branch value: units that have not reached a branch yet. */
const TRANSIT_BRANCH = "__transit__";


export interface CurrentStockViewProps {
  search: CurrentStockSearch;
  onPatchSearch: (patch: CurrentStockPatch) => void;
  /** Company-wide view (stock search) — ignores the employee's dealer/branch scope. */
  unscoped?: boolean;
}

export function CurrentStockView({ search, onPatchSearch, unscoped }: CurrentStockViewProps) {
  const { currentWorkspace, scope: userScope } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const invoicedUnitIds = useInvoicedUnitIds(wsId);
  const { model: modelId, variant: variantId, colour: colourId, q: qParam, category: categoryId } = search;
  const q = (qParam ?? "").trim().toLowerCase();

  const { byId, dealers, branchesByDealer } = useLocations(wsId, { unscoped });
  const opLocs = useOperationalLocations(wsId);
  const { models, variants, colours, categories } = useVehicleCatalog(wsId);
  const [dealer, setDealer] = useState("");
  const [branch, setBranch] = useState("");
  const effScope = scopedFilter(unscoped ? null : userScope, dealer || undefined, branch && branch !== TRANSIT_BRANCH ? branch : undefined);
  const effDealer = effScope.dealerId ?? "";
  const effBranch = branch === TRANSIT_BRANCH ? TRANSIT_BRANCH : effScope.branchId ?? "";
  const [modelFilter, setModelFilter] = useState<Set<string>>(new Set());
  const [variantFilter, setVariantFilter] = useState<Set<string>>(new Set());
  const [colourFilter, setColourFilter] = useState<Set<string>>(new Set());
  const [spotFilter, setSpotFilter] = useState<Set<string>>(new Set());
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingUnit, setBookingUnit] = useState<UnitCtx | null>(null);
  const openBooking = (ctx: Partial<UnitCtx>) => {
    setBookingUnit({
      id: ctx.id ?? "",
      workspace_id: wsId ?? "",
      dealer_id: ctx.dealer_id ?? (effDealer || null),
      location_id: ctx.location_id ?? (effBranch && effBranch !== TRANSIT_BRANCH ? effBranch : null),
      vehicle_variant_id: ctx.vehicle_variant_id ?? null,
      colour_id: ctx.colour_id ?? null,
      frame_number: ctx.frame_number ?? null,
      engine_number: ctx.engine_number ?? null,
    });
    setBookingOpen(true);
  };
  // Bulk receive of in-transit units
  const qc = useQueryClient();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [unitSort, setUnitSort] = useState<"default" | "mfg-desc" | "mfg-asc" | "disp-desc" | "disp-asc">("default");
  const [unitView, setUnitView] = useState<"cards" | "list">("cards");
  const [showFuture, setShowFuture] = useState(false);
  const futureQ = useLoadPlanProgress(wsId, showFuture);
  const futureLines = useMemo(
    () => (futureQ.data ?? []).filter((l) => l.pending > 0 && (!effDealer || l.dealerId === effDealer)),
    [futureQ.data, effDealer],
  );

  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receiveBranch, setReceiveBranch] = useState("");
  const [receiveDate, setReceiveDate] = useState(() => ymd(new Date()));
  const [receiveOpLoc, setReceiveOpLoc] = useState("");
  const togglePicked = (id: string) =>
    setPicked((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });

  const modelById = useMemo(() => new Map(models.map((m) => [m.id, m])), [models]);
  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const colourById = useMemo(() => new Map(colours.map((c) => [c.id, c])), [colours]);

  interface StockProductRow {
    id: string;
    name: string;
    sku: string | null;
    photo_url: string | null;
    vehicle_model_id: string | null;
    vehicle_variant_id: string | null;
    colour_id: string | null;
    active: boolean;
  }

  const prods = useQuery({
    queryKey: ["stock-products", wsId],
    enabled: !!wsId,
    staleTime: 30 * 60_000,
    queryFn: async () =>
      (
        await listProducts<StockProductRow>(wsId!, {
          columns: "id, name, sku, photo_url, vehicle_model_id, vehicle_variant_id, colour_id, active",
          orderBy: { column: "name", ascending: true },
        })
      ).data ?? [],
  });
  

  const photoByModel = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of prods.data ?? []) {
      if (p.vehicle_model_id && p.photo_url && !m.has(p.vehicle_model_id)) m.set(p.vehicle_model_id, p.photo_url);
    }
    return m;
  }, [prods.data]);
  const photoByVariant = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of prods.data ?? []) {
      if (p.vehicle_variant_id && p.photo_url && !m.has(p.vehicle_variant_id)) m.set(p.vehicle_variant_id, p.photo_url);
    }
    return m;
  }, [prods.data]);
  const photoByVariantColour = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of prods.data ?? []) {
      if (p.vehicle_variant_id && p.colour_id && p.photo_url) {
        const key = `${p.vehicle_variant_id}|${p.colour_id}`;
        if (!m.has(key)) m.set(key, p.photo_url);
      }
    }
    return m;
  }, [prods.data]);
  const photoByModelColour = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of prods.data ?? []) {
      if (p.vehicle_model_id && p.colour_id && p.photo_url) {
        const key = `${p.vehicle_model_id}|${p.colour_id}`;
        if (!m.has(key)) m.set(key, p.photo_url);
      }
    }
    return m;
  }, [prods.data]);
  const productById = useMemo(() => new Map((prods.data ?? []).map((p) => [p.id, p] as const)), [prods.data]);

  const units = useQuery({
    queryKey: ["vehicle_units-stock", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await listVehicleUnitsPaged<UnitRow>(wsId!, {
          columns:
            "id, dealer_id, location_id, product_id, vehicle_model_id, vehicle_variant_id, colour_id, frame_number, vehicle_status, physical_status, model_name, model_variant, colour_name, engine_number, model_category, manufacturing_date, hmsi_load_ref, mrn_date, dispatch_date, exe_name, customer_name, booking_date, booking_status, sub_status, received_date, fitting_status, condition_status, damage_note, inventory_location",
          label: "vehicle_units-stock",
        }),
      ),
  });


  // Pending bookings — model/variant/colour demand still at the booking step.
  const bookings = useQuery({
    queryKey: ["stock-pending-bookings", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      const [rowsRes, pendingIds] = await Promise.all([
        pagedSelect<BookingRow>({
          table: "sales_bookings",
          columns: "id, status, dealer_id, location_id, vehicle_variant_id, colour_id",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "stock-pending-bookings",
        }),
        fetchPendingBookingIds(wsId!),
      ]);
      const rows = unwrap(rowsRes);
      return rows.filter((r) => pendingIds.has(r.id));
    },
  });

  // Pending allocations — the same figure the Sales › Allocations page shows.
  const pendingAllocUnitIds = useQuery({
    queryKey: ["stock-pending-allocations", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      const rows = await fetchPendingAllocations(wsId!);
      return new Set(rows.map((r) => r.vehicle_unit_id).filter(Boolean) as string[]);
    },
  });
  const allocUnits = pendingAllocUnitIds.data ?? EMPTY_IDS;

  const activeBookings = useMemo(() => {
    // Shared definition (booking-counts.ts): pending bookings only — one number everywhere.
    let arr = bookings.data ?? [];
    if (effDealer) arr = arr.filter((b) => b.dealer_id === effDealer);
    if (branch === TRANSIT_BRANCH) arr = [];
    else if (effBranch) arr = arr.filter((b) => b.location_id === effBranch);
    return arr;
  }, [bookings.data, effDealer, effBranch, branch]);

  const bookedByModel = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of activeBookings) {
      const mid = b.vehicle_variant_id ? variantById.get(b.vehicle_variant_id)?.vehicle_model_id : undefined;
      if (!mid) continue;
      m.set(mid, (m.get(mid) ?? 0) + 1);
    }
    return m;
  }, [activeBookings, variantById]);

  const bookedByVariant = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of activeBookings) {
      if (!b.vehicle_variant_id) continue;
      m.set(b.vehicle_variant_id, (m.get(b.vehicle_variant_id) ?? 0) + 1);
    }
    return m;
  }, [activeBookings]);

  const bookedByColour = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of activeBookings) {
      if (!b.vehicle_variant_id || !b.colour_id) continue;
      const key = `${b.vehicle_variant_id}|${b.colour_id}`;
      m.set(key, (m.get(key) ?? 0) + 1);
    }
    return m;
  }, [activeBookings]);


  const filteredUnits = useMemo(() => {
    // Invoiced / retailed units have left stock — they live under Sales › Retail Units.
    // sub_status alone never hides a unit: only a sold vehicle status or a live invoice does.
    let arr = (units.data ?? []).filter((u) => !isSold(u.vehicle_status) && !isOutOfStock(u.vehicle_status) && !invoicedUnitIds.has(u.id));
    if (effDealer) arr = arr.filter((u) => u.dealer_id === effDealer);
    if (branch === TRANSIT_BRANCH) arr = arr.filter((u) => !u.location_id || isInTransit(u.vehicle_status));
    else if (effBranch) arr = arr.filter((u) => u.location_id === effBranch);
    if (modelFilter.size) arr = arr.filter((u) => u.vehicle_model_id && modelFilter.has(u.vehicle_model_id));
    if (variantFilter.size) arr = arr.filter((u) => u.vehicle_variant_id && variantFilter.has(u.vehicle_variant_id));
    if (colourFilter.size) arr = arr.filter((u) => u.colour_id && colourFilter.has(u.colour_id));
    if (spotFilter.size) arr = arr.filter((u) => spotFilter.has(spotKey(u)));
    if (categoryId) {
      arr = arr.filter((u) => {
        const m = u.vehicle_model_id ? modelById.get(u.vehicle_model_id) : undefined;
        return m?.category_id === categoryId;
      });
    }
    if (q) {
      arr = arr.filter((u) => {
        const p = u.product_id ? productById.get(u.product_id) : undefined;
        const hay = [
          u.frame_number, u.engine_number, u.model_name, u.model_variant, u.colour_name,
          p?.name, p?.sku,
        ].filter(Boolean).join(" ").toLowerCase();
        return hay.includes(q);
      });
    }
    return arr;
  }, [units.data, dealer, branch, effDealer, effBranch, modelFilter, variantFilter, colourFilter, spotFilter, categoryId, q, modelById, colourById, productById, invoicedUnitIds]);

  const branchOptions = effDealer ? branchesByDealer.get(effDealer) ?? [] : [];

  
  const setDrill = (patch: { model?: string; variant?: string; colour?: string } | null) => {
    if (patch === null) onPatchSearch({ model: undefined, variant: undefined, colour: undefined });
    else onPatchSearch(patch);
  };

  // Active-product sets: tiles with no physical stock are only shown when an
  // active product still exists for that model / variant / colour.
  const activeProduct = useMemo(() => {
    const models = new Set<string>();
    const variants = new Set<string>();
    const colours = new Set<string>();
    const variantsByModel = new Map<string, Set<string>>();
    const coloursByVariant = new Map<string, Set<string>>();
    for (const p of prods.data ?? []) {
      if ((p as { active?: boolean }).active === false) continue;
      if (p.vehicle_model_id) models.add(p.vehicle_model_id);
      if (p.vehicle_variant_id) variants.add(p.vehicle_variant_id);
      if (p.colour_id) colours.add(p.colour_id);
      if (p.vehicle_model_id && p.vehicle_variant_id) {
        const set = variantsByModel.get(p.vehicle_model_id) ?? new Set<string>();
        set.add(p.vehicle_variant_id);
        variantsByModel.set(p.vehicle_model_id, set);
      }
      if (p.vehicle_variant_id && p.colour_id) {
        const set = coloursByVariant.get(p.vehicle_variant_id) ?? new Set<string>();
        set.add(p.colour_id);
        coloursByVariant.set(p.vehicle_variant_id, set);
      }
    }
    return { models, variants, colours, variantsByModel, coloursByVariant };
  }, [prods.data]);

  const keepTile = (t: { id: string; available: number; transit: number; allocated: number; booked: number }, set: Set<string>) =>
    t.available + t.transit + t.allocated + t.booked > 0 || set.size === 0 || set.has(t.id);

  const sortByCount = <T,>(arr: T[], key: (t: T) => { available: number; name: string }) =>
    arr.slice().sort((a, b) => {
      const A = key(a), B = key(b);
      if (B.available !== A.available) return B.available - A.available;
      return A.name.localeCompare(B.name);
    });

  const modelTiles = useMemo(() => {
    const map = new Map<string, { id: string; name: string; available: number; booked: number; transit: number; allocated: number }>();
    for (const u of filteredUnits) {
      const id = u.vehicle_model_id ?? `__${u.model_name ?? "unknown"}`;
      const name = modelById.get(u.vehicle_model_id ?? "")?.name ?? u.model_name ?? "Unknown model";
      const cur = map.get(id) ?? { id, name, available: 0, booked: 0, transit: 0, allocated: 0 };
      const bucket = unitBucket(u);
      if (bucket === "transit") cur.transit += 1;
      else if (bucket !== "out") {
        // Physical floor stock: allocated units still count as available.
        cur.available += 1;
        if (allocUnits.has(u.id)) cur.allocated += 1;
      }
      map.set(id, cur);
    }
    for (const [mid, n] of bookedByModel) {
      const cur = map.get(mid);
      if (cur) cur.booked += n;
    }
    return sortByCount(Array.from(map.values()).filter((t) => keepTile(t, activeProduct.models)), (t) => ({ available: t.available, name: t.name }));
  }, [filteredUnits, modelById, bookedByModel, activeProduct, allocUnits]);

  const variantTiles = useMemo(() => {
    if (!modelId) return [];
    const map = new Map<string, { id: string; name: string; available: number; booked: number; transit: number; allocated: number }>();
    for (const u of filteredUnits) {
      if ((u.vehicle_model_id ?? `__${u.model_name ?? "unknown"}`) !== modelId) continue;
      const id = u.vehicle_variant_id ?? `__${u.model_variant ?? "unknown"}`;
      const name = variantById.get(u.vehicle_variant_id ?? "")?.name ?? u.model_variant ?? "Unknown variant";
      const cur = map.get(id) ?? { id, name, available: 0, booked: 0, transit: 0, allocated: 0 };
      const bucket = unitBucket(u);
      if (bucket === "transit") cur.transit += 1;
      else if (bucket !== "out") {
        // Physical floor stock: allocated units still count as available.
        cur.available += 1;
        if (allocUnits.has(u.id)) cur.allocated += 1;
      }
      map.set(id, cur);
    }
    for (const [vid, n] of bookedByVariant) {
      if (variantById.get(vid)?.vehicle_model_id !== modelId) continue;
      const cur = map.get(vid);
      if (cur) cur.booked += n;
      else map.set(vid, { id: vid, name: variantById.get(vid)?.name ?? "Unknown variant", available: 0, booked: n, transit: 0, allocated: 0 });
    }
    return sortByCount(Array.from(map.values()).filter((t) => keepTile(t, activeProduct.variantsByModel.get(modelId) ?? activeProduct.variants)), (t) => ({ available: t.available, name: t.name }));
  }, [filteredUnits, modelId, variantById, bookedByVariant, activeProduct, allocUnits]);

  const colourTiles = useMemo(() => {
    if (!modelId || !variantId) return [];
    const map = new Map<string, { id: string; name: string; hex: string | null; available: number; booked: number; transit: number; allocated: number }>();
    for (const u of filteredUnits) {
      if ((u.vehicle_model_id ?? `__${u.model_name ?? "unknown"}`) !== modelId) continue;
      if ((u.vehicle_variant_id ?? `__${u.model_variant ?? "unknown"}`) !== variantId) continue;
      const id = u.colour_id ?? `__${u.colour_name ?? "unknown"}`;
      const c = colourById.get(u.colour_id ?? "");
      const name = c?.name ?? u.colour_name ?? "Unknown colour";
      const hex = c?.hex ?? null;
      const cur = map.get(id) ?? { id, name, hex, available: 0, booked: 0, transit: 0, allocated: 0 };
      const bucket = unitBucket(u);
      if (bucket === "transit") cur.transit += 1;
      else if (bucket !== "out") {
        // Physical floor stock: allocated units still count as available.
        cur.available += 1;
        if (allocUnits.has(u.id)) cur.allocated += 1;
      }
      map.set(id, cur);
    }
    for (const [key, n] of bookedByColour) {
      const [vid, cid] = key.split("|");
      if (vid !== variantId) continue;
      const cur = map.get(cid);
      if (cur) cur.booked += n;
      else {
        const c = colourById.get(cid);
        map.set(cid, { id: cid, name: c?.name ?? "Unknown colour", hex: c?.hex ?? null, available: 0, booked: n, transit: 0, allocated: 0 });
      }
    }
    return sortByCount(Array.from(map.values()).filter((t) => keepTile(t, activeProduct.coloursByVariant.get(variantId) ?? activeProduct.colours)), (t) => ({ available: t.available, name: t.name }));
  }, [filteredUnits, modelId, variantId, colourById, bookedByColour, activeProduct, allocUnits]);



  const unitCards = useMemo(() => {
    if (!modelId || !variantId || !colourId) return [];
    return filteredUnits.filter((u) =>
      (u.vehicle_model_id ?? `__${u.model_name ?? "unknown"}`) === modelId &&
      (u.vehicle_variant_id ?? `__${u.model_variant ?? "unknown"}`) === variantId &&
      (u.colour_id ?? `__${u.colour_name ?? "unknown"}`) === colourId
    );
  }, [filteredUnits, modelId, variantId, colourId]);


  const sortedUnitCards = useMemo(() => {
    if (unitSort === "default") return unitCards;
    const field = unitSort.startsWith("mfg") ? "manufacturing_date" : "dispatch_date";
    const dir = unitSort.endsWith("desc") ? -1 : 1; // desc = oldest first (highest age)
    return unitCards
      .map((u, i) => ({ u, i, age: daysSince(u[field] as string | null) }))
      .sort((a, b) => {
        if (a.age == null && b.age == null) return a.i - b.i;
        if (a.age == null) return 1;
        if (b.age == null) return -1;
        return a.age === b.age ? a.i - b.i : (a.age - b.age) * dir;
      })
      .map((x) => x.u);
  }, [unitCards, unitSort]);

  const transitCards = useMemo(() => unitCards.filter((u) => isUnitInTransit(u)), [unitCards]);

  /** Flat, export-ready rows for the list view and the Excel download. */
  const toExportRow = (u: UnitRow): StockExportRow => {
    const transit = isUnitInTransit(u);
    const mfgAge = daysSince(u.manufacturing_date);
    const dispAge = daysSince(u.dispatch_date);
    return {
      "Frame No": u.frame_number ?? "",
      "Engine No": u.engine_number ?? "",
      Model: u.model_name ?? "",
      Variant: u.model_variant ?? "",
      Colour: u.colour_name ?? "",
      Status: u.vehicle_status ?? "",
      Location: transit ? "In Transit" : u.location_id ? shortLocationLabel(u.location_id, byId, "") : "",
      Spot: spotLabel(u),
      Executive: u.exe_name ?? "",
      "Mfg age (days)": mfgAge ?? "",
      "Dispatch age (days)": dispAge ?? "",
      Fitting: u.fitting_status ?? "",
      Condition: conditionOf(u),
      "Received date": u.received_date ?? "",
    };
  };

  const exportUnits = unitCards.length ? sortedUnitCards : filteredUnits;
  const downloadUnits = () => downloadStockXlsx(exportUnits.map(toExportRow));

  const pickedIds = useMemo(
    () => transitCards.filter((u) => picked.has(u.id)).map((u) => u.id),
    [transitCards, picked],
  );
  const receiveBranchOptions = useMemo(() => {
    const dealerIds = new Set(
      (pickedIds.length ? transitCards.filter((u) => picked.has(u.id)) : transitCards)
        .map((u) => u.dealer_id)
        .filter((d): d is string => !!d),
    );
    const out: { id: string; name: string; code?: string | null }[] = [];
    dealerIds.forEach((d) => (branchesByDealer.get(d) ?? []).forEach((b) => out.push(b)));
    return out;
  }, [transitCards, picked, pickedIds.length, branchesByDealer]);

  const receiveMut = useMutation({
    mutationFn: async () => {
      const patch = {
        location_id: receiveBranch || null,
        received_date: receiveDate,
        vehicle_status: "Available",
        ...(receiveOpLoc.trim() ? { inventory_location: receiveOpLoc.trim() } : {}),
      };
      unwrap(
        await updateVehicleUnitsWhere(
          [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "in", column: "id", value: pickedIds },
          ],
          patch,
        ),
      );
      return pickedIds.length;
    },
    onSuccess: (n) => {
      toast.success(`${n} unit${n === 1 ? "" : "s"} received into stock`);
      setReceiveOpen(false);
      setPicked(new Set());
      qc.invalidateQueries({ queryKey: ["vehicle_units-stock", wsId] });
      qc.invalidateQueries({ queryKey: ["aged-units", wsId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not receive units"),
  });

  const selectedModelName = modelId ? modelTiles.find((t) => t.id === modelId)?.name ?? modelById.get(modelId)?.name ?? "Model" : null;
  const selectedVariantName = variantId ? variantTiles.find((t) => t.id === variantId)?.name ?? variantById.get(variantId)?.name ?? "Variant" : null;
  const selectedColourName = colourId ? colourTiles.find((t) => t.id === colourId)?.name ?? colourById.get(colourId)?.name ?? "Colour" : null;

  /** Units matching the current filters AND the current drill-down selection. */
  const drillUnits = useMemo(() => {
    return filteredUnits.filter((u) => {
      if (modelId && (u.vehicle_model_id ?? `__${u.model_name ?? "unknown"}`) !== modelId) return false;
      if (variantId && (u.vehicle_variant_id ?? `__${u.model_variant ?? "unknown"}`) !== variantId) return false;
      if (colourId && (u.colour_id ?? `__${u.colour_name ?? "unknown"}`) !== colourId) return false;
      return true;
    });
  }, [filteredUnits, modelId, variantId, colourId]);

  /** Open booking demand matching the current drill-down (no vehicle held). */
  const drillUnitlessBookings = useMemo(() => {
    return activeBookings.filter((b) => {
      if (variantId && b.vehicle_variant_id !== variantId) return false;
      if (colourId && b.colour_id !== colourId) return false;
      if (modelId && !variantId) {
        const mid = b.vehicle_variant_id ? variantById.get(b.vehicle_variant_id)?.vehicle_model_id : undefined;
        if (mid !== modelId) return false;
      }
      // Only count model/variant-level bookings once a variant is in view or a model matches.
      if (!modelId && !b.vehicle_variant_id) return false;
      return !!b.vehicle_variant_id;
    }).length;
  }, [activeBookings, modelId, variantId, colourId, variantById]);

  const futureFor = (id: string) => {
    let n = 0;
    for (const l of futureLines) {
      if (variantId) { if (l.variantId === variantId && l.colourId === id) n += l.pending; }
      else if (modelId) { if (l.modelId === modelId && l.variantId === id) n += l.pending; }
      else if (l.modelId === id) n += l.pending;
    }
    return n;
  };
  const futureTotal = futureLines.reduce((n, l) =>
    (!modelId || l.modelId === modelId) && (!variantId || l.variantId === variantId) && (!colourId || l.colourId === colourId) ? n + l.pending : n, 0);

  const totals = useMemo(() => {
    let available = 0, transit = 0, booked = 0, allocated = 0;
    for (const u of drillUnits) {
      const bucket = unitBucket(u);
      if (bucket === "transit") transit += 1;
      else if (bucket !== "out") {
        available += 1;
        if (allocUnits.has(u.id)) allocated += 1;
      }
    }
    booked += drillUnitlessBookings;
    const parts = [selectedModelName, selectedVariantName, selectedColourName].filter(Boolean) as string[];
    const scopeName = branch === TRANSIT_BRANCH
      ? "In Transit"
      : effBranch
        ? shortLocationLabel(effBranch, byId, "") || null
        : effDealer
          ? shortLocationLabel(effDealer, byId, "") || null
          : null;
    const label = [scopeName, parts.length ? parts.join(" · ") : "Stock"].filter(Boolean).join(" — ");
    return { available, transit, booked, allocated, label };
  }, [drillUnits, allocUnits, drillUnitlessBookings, selectedModelName, selectedVariantName, selectedColourName, branch, effBranch, effDealer, byId]);



  // Units in scope for building option lists: dealer/branch/search only.
  const scopeUnits = useMemo(() => {
    let arr = (units.data ?? []).filter((u) => !isSold(u.vehicle_status) && !isOutOfStock(u.vehicle_status) && !invoicedUnitIds.has(u.id));
    if (effDealer) arr = arr.filter((u) => u.dealer_id === effDealer);
    if (branch === TRANSIT_BRANCH) arr = arr.filter((u) => !u.location_id || isInTransit(u.vehicle_status));
    else if (effBranch) arr = arr.filter((u) => u.location_id === effBranch);
    if (q) {
      arr = arr.filter((u) => {
        const p = u.product_id ? productById.get(u.product_id) : undefined;
        const hay = [u.frame_number, u.engine_number, u.model_name, u.model_variant, u.colour_name, p?.name, p?.sku]
          .filter(Boolean).join(" ").toLowerCase();
        return hay.includes(q);
      });
    }
    return arr;
  }, [units.data, dealer, branch, effDealer, effBranch, q, productById, invoicedUnitIds]);

  const inCategory = (modelIdVal: string | null | undefined) => {
    if (!categoryId) return true;
    const m = modelIdVal ? modelById.get(modelIdVal) : undefined;
    return m?.category_id === categoryId;
  };

  const modelOptions = useMemo(() => {
    const present = new Set(scopeUnits.map((u) => u.vehicle_model_id).filter(Boolean) as string[]);
    return models
      .filter((m) => m.active && (!categoryId || m.category_id === categoryId) && (present.has(m.id) || modelFilter.has(m.id)))
      .map((m) => ({ id: m.id, name: m.name }));
  }, [models, categoryId, scopeUnits, modelFilter]);

  const variantOptions = useMemo(() => {
    const present = new Set(
      scopeUnits
        .filter((u) =>
          inCategory(u.vehicle_model_id) &&
          (!modelFilter.size || (u.vehicle_model_id && modelFilter.has(u.vehicle_model_id))) &&
          (!modelId || u.vehicle_model_id === modelId))
        .map((u) => u.vehicle_variant_id)
        .filter(Boolean) as string[],
    );
    return variants
      .filter((v) => v.active
        && (!modelFilter.size || modelFilter.has(v.vehicle_model_id))
        && (!modelId || v.vehicle_model_id === modelId)
        && (present.has(v.id) || variantFilter.has(v.id)))
      .map((v) => ({ id: v.id, name: v.name }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variants, modelFilter, variantFilter, scopeUnits, categoryId, modelById, modelId]);

  const matchesUpstream = (u: UnitRow) =>
    inCategory(u.vehicle_model_id) &&
    (!modelFilter.size || (!!u.vehicle_model_id && modelFilter.has(u.vehicle_model_id))) &&
    (!variantFilter.size || (!!u.vehicle_variant_id && variantFilter.has(u.vehicle_variant_id))) &&
    (!modelId || u.vehicle_model_id === modelId) &&
    (!variantId || u.vehicle_variant_id === variantId);

  const colourOptions = useMemo(() => {
    const present = new Set<string>();
    for (const u of scopeUnits) {
      if (!isUnitAvailable(u)) continue;
      if (!matchesUpstream(u)) continue;
      if (u.colour_id) present.add(u.colour_id);
    }
    return colours
      .filter((c) => present.has(c.id) || colourFilter.has(c.id))
      .map((c) => ({ id: c.id, name: c.name, hex: c.hex }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colours, colourFilter, scopeUnits, categoryId, modelFilter, variantFilter, modelById, colourById, modelId, variantId]);

  /** Operational spots present in the stock currently in scope (plus Default). */
  const spotOptions = useMemo(() => {
    const present = new Map<string, string>();
    for (const u of scopeUnits) {
      if (!matchesUpstream(u)) continue;
      if (colourFilter.size && !(u.colour_id && colourFilter.has(u.colour_id))) continue;
      present.set(spotKey(u), spotLabel(u));
    }
    for (const id of spotFilter) if (!present.has(id)) present.set(id, id === SPOT_DEFAULT ? "Default" : id);
    return [...present.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => (a.id === SPOT_DEFAULT ? -1 : b.id === SPOT_DEFAULT ? 1 : a.name.localeCompare(b.name)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeUnits, spotFilter, colourFilter, categoryId, modelFilter, variantFilter, modelId, variantId]);

  const categoryOptions = useMemo(() => categories.filter((c) => c.active), [categories]);

  // Prune model filter when it no longer matches active category.
  useEffect(() => {
    if (!categoryId || modelFilter.size === 0) return;
    const allowed = new Set(models.filter((m) => m.category_id === categoryId).map((m) => m.id));
    let changed = false;
    const next = new Set<string>();
    for (const id of modelFilter) {
      if (allowed.has(id)) next.add(id); else changed = true;
    }
    if (changed) setModelFilter(next);
  }, [categoryId, models, modelFilter]);

  // Prune variant filter when its parent model is no longer in scope.
  useEffect(() => {
    if (variantFilter.size === 0) return;
    const allowedModels = modelFilter.size
      ? modelFilter
      : categoryId
        ? new Set(models.filter((m) => m.category_id === categoryId).map((m) => m.id))
        : null;
    let changed = false;
    const next = new Set<string>();
    for (const id of variantFilter) {
      const v = variantById.get(id);
      if (v && (!allowedModels || allowedModels.has(v.vehicle_model_id))) next.add(id);
      else changed = true;
    }
    if (changed) setVariantFilter(next);
  }, [modelFilter, categoryId, models, variants, variantById, variantFilter]);

  // Prune colour filter when the selected colours no longer have stock in scope.
  useEffect(() => {
    if (colourFilter.size === 0) return;
    const allowed = new Set(colourOptions.map((c) => c.id));
    const present = new Set<string>();
    for (const u of scopeUnits) {
      if (!isUnitAvailable(u)) continue;
      if (!matchesUpstream(u)) continue;
      if (u.colour_id) present.add(u.colour_id);
    }
    let changed = false;
    const next = new Set<string>();
    for (const id of colourFilter) {
      if (present.has(id) && allowed.has(id)) next.add(id);
      else changed = true;
    }
    if (changed) setColourFilter(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colourFilter, colourOptions, scopeUnits, categoryId, modelFilter, variantFilter, modelId, variantId]);


  const resolveUnitPhoto = (
    modelKey: string | null | undefined,
    variantKey: string | null | undefined,
    colourKey: string | null | undefined,
  ): string | undefined => {
    // 1. Prefer a photo from an actual in-stock unit matching the selection.
    for (const u of units.data ?? []) {
      if (modelKey && (u.vehicle_model_id ?? `__${u.model_name ?? "unknown"}`) !== modelKey) continue;
      if (variantKey && (u.vehicle_variant_id ?? `__${u.model_variant ?? "unknown"}`) !== variantKey) continue;
      if (colourKey && (u.colour_id ?? `__${u.colour_name ?? "unknown"}`) !== colourKey) continue;
      const prod = u.product_id ? productById.get(u.product_id) : undefined;
      if (prod?.photo_url) return prod.photo_url;
    }
    // 2. Catalog fallbacks.
    if (variantKey && colourKey) {
      const p = photoByVariantColour.get(`${variantKey}|${colourKey}`);
      if (p) return p;
    }
    if (modelKey && colourKey) {
      const p = photoByModelColour.get(`${modelKey}|${colourKey}`);
      if (p) return p;
    }
    if (variantKey) {
      const p = photoByVariant.get(variantKey);
      if (p) return p;
    }
    if (modelKey) {
      const p = photoByModel.get(modelKey);
      if (p) return p;
    }
    // 3. Any product in the same model that has a photo.
    if (modelKey) {
      for (const p of prods.data ?? []) {
        if (p.vehicle_model_id === modelKey && p.photo_url) {
          return p.photo_url;
        }
      }
    }
    return undefined;
  };

  const params = useParams({ strict: false }) as { slug?: string };
  const slug = params.slug ?? "";

  const hasFilters =
    !!q ||
    !!categoryId ||
    !!modelId ||
    !!variantId ||
    !!colourId ||
    !!dealer ||
    !!branch ||
    modelFilter.size > 0 ||
    variantFilter.size > 0 ||
    colourFilter.size > 0 ||
    spotFilter.size > 0;

  function clearFilters() {
    onPatchSearch({
      q: undefined,
      category: undefined,
      model: undefined,
      variant: undefined,
      colour: undefined,
    });
    setDealer("");
    setBranch("");
    setModelFilter(new Set());
    setVariantFilter(new Set());
    setColourFilter(new Set());
    setSpotFilter(new Set());
  }


  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative">
          <SearchIcon className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input
            value={qParam ?? ""}
            onChange={(e) => onPatchSearch({ q: e.target.value || undefined })}
            placeholder="Search frame, engine, product…"
            className="h-9 w-56 pl-7 pr-7 text-sm"
          />
          {qParam && (
            <button
              type="button"
              onClick={() => onPatchSearch({ q: undefined })}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 h-6 w-6 inline-flex items-center justify-center rounded hover:bg-muted text-muted-foreground"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <select className="h-9 rounded-md border border-input bg-background text-foreground px-3 text-sm" value={effDealer} onChange={(e) => { setDealer(e.target.value); setBranch((b) => (b === TRANSIT_BRANCH ? b : "")); }}>
          <option value="" className="bg-background text-foreground">All dealers</option>
          {dealers.map((d) => <option key={d.id} value={d.id} className="bg-background text-foreground">{locationLabel(d)}</option>)}
        </select>
        <select className="h-9 rounded-md border border-input bg-background text-foreground px-3 text-sm" value={effBranch} onChange={(e) => setBranch(e.target.value)}>
          <option value="" className="bg-background text-foreground">All branches</option>
          <option value={TRANSIT_BRANCH} className="bg-background text-foreground">In Transit</option>
          {branchOptions.map((b) => <option key={b.id} value={b.id} className="bg-background text-foreground">{locationLabel(b)}</option>)}
        </select>
        <select
          className="h-9 rounded-md border border-input bg-background text-foreground px-3 text-sm"
          value={categoryId ?? ""}
          onChange={(e) => {
            const next = e.target.value || undefined;
            const patch: CurrentStockPatch = { category: next };
            if (next && modelId) {
              const m = modelById.get(modelId);
              if (m?.category_id !== next) { patch.model = undefined; patch.variant = undefined; patch.colour = undefined; }
            }
            onPatchSearch(patch);
          }}
        >
          <option value="" className="bg-background text-foreground">All categories</option>
          {categoryOptions.map((c) => <option key={c.id} value={c.id} className="bg-background text-foreground">{c.code} · {c.name}</option>)}
        </select>
        <MultiSelect label="Model" options={modelOptions} selected={modelFilter} onChange={setModelFilter} />
        <MultiSelect label="Variant" options={variantOptions} selected={variantFilter} onChange={setVariantFilter} />
        <MultiSelect label="Colour" options={colourOptions} selected={colourFilter} onChange={setColourFilter} />
        <MultiSelect label="Spot" options={spotOptions} selected={spotFilter} onChange={setSpotFilter} />

        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="ml-auto h-9 gap-1.5 text-muted-foreground hover:text-foreground">
            <X className="h-3.5 w-3.5" /> Clear
          </Button>
        )}
      </div>

      <div className="rounded-lg border border-border/60 bg-card px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-wide text-muted-foreground truncate">{totals.label}</div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="text-muted-foreground">Available <span className="font-semibold text-foreground">{totals.available.toLocaleString()}</span></span>
          <span className="text-muted-foreground">In Transit <span className="font-semibold text-foreground">{totals.transit.toLocaleString()}</span></span>
          <span className="text-muted-foreground">Bookings <span className="font-semibold text-foreground">{totals.booked.toLocaleString()}</span></span>
          <span className="text-muted-foreground">Allocated <span className="font-semibold text-foreground">{totals.allocated.toLocaleString()}</span></span>
          {showFuture && (
            <span className="text-muted-foreground">Future <span className="font-semibold text-foreground">{futureQ.isLoading ? "…" : futureTotal.toLocaleString()}</span></span>
          )}
          <label className="inline-flex items-center gap-1.5 text-muted-foreground cursor-pointer select-none">
            <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={showFuture} onChange={(e) => setShowFuture(e.target.checked)} />
            Show future stock
          </label>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={downloadUnits}>
            <Download className="h-3.5 w-3.5" /> Download
          </Button>
          <div className="inline-flex rounded-md border border-border overflow-hidden">
            <button
              type="button"
              onClick={() => setUnitView("cards")}
              className={cn("h-8 px-2.5 text-xs inline-flex items-center gap-1", unitView === "cards" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Cards
            </button>
            <button
              type="button"
              onClick={() => setUnitView("list")}
              className={cn("h-8 px-2.5 text-xs inline-flex items-center gap-1", unitView === "list" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              <ListIcon className="h-3.5 w-3.5" /> List
            </button>
          </div>
        </div>

      </div>


        <>

          {(modelId || variantId || colourId) && (
            <div className="flex items-center gap-1.5 text-sm flex-wrap">
              <button className="text-muted-foreground hover:text-foreground" onClick={() => setDrill(null)}>All models</button>
              {selectedModelName && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                  <button className={cn(variantId ? "text-muted-foreground hover:text-foreground" : "text-foreground font-medium")} onClick={() => onPatchSearch({ variant: undefined, colour: undefined })}>{selectedModelName}</button>
                </>
              )}
              {selectedVariantName && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                  <button className={cn(colourId ? "text-muted-foreground hover:text-foreground" : "text-foreground font-medium")} onClick={() => onPatchSearch({ colour: undefined })}>{selectedVariantName}</button>
                </>
              )}
              {selectedColourName && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-foreground font-medium">{selectedColourName}</span>
                </>
              )}
            </div>
          )}

          {units.isLoading ? (
            <div className="text-sm text-muted-foreground">Loading…</div>
          ) : !modelId ? (
            modelTiles.length === 0 ? <div className="text-sm text-muted-foreground">No units in stock.</div> : unitView === "list" ? (
              <TileTable
                future={showFuture ? futureFor : undefined}
                head="Model"
                rows={modelTiles}
                onRow={(id) => setDrill({ model: id })}
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
                {modelTiles.map((m, idx) => {
                  const photoPath = photoByModel.get(m.id) ?? null;
                  return (
                    <button key={m.id} onClick={() => setDrill({ model: m.id })} className="text-left rounded-lg border border-border/60 bg-card hover:border-primary/50 hover:shadow-sm transition p-3 space-y-2">
                      <div className="aspect-square rounded-md bg-gradient-to-b from-slate-50 to-slate-100 p-2 flex items-center justify-center overflow-hidden">
                        <OptimizedProductImage
                          path={photoPath}
                          alt={m.name}
                          variant="medium"
                          priority={idx < 12 ? "high" : "low"}
                          className="h-full w-full flex items-center justify-center"
                          fallbackIconClassName="h-8 w-8 text-slate-400"
                        />
                      </div>
                      <div className="font-semibold text-sm truncate">{m.name}</div>
                      <CountsPill available={m.available} booked={m.booked} transit={m.transit} allocated={m.allocated} future={showFuture ? futureFor(m.id) : undefined} />
                    </button>
                  );
                })}
              </div>
            )
          ) : !variantId ? (
            variantTiles.length === 0 ? <div className="text-sm text-muted-foreground">No variants in stock.</div> : unitView === "list" ? (
              <TileTable
                future={showFuture ? futureFor : undefined}
                head="Variant"
                rows={variantTiles}
                onRow={(id) => setDrill({ variant: id })}
                renderActions={(v) => {
                  const isReal = !v.id.startsWith("__");
                  return (
                    <div className="flex items-center justify-end gap-1">
                      <Button type="button" size="sm" className="h-7 px-2 text-[11px] gap-1" onClick={(e) => { e.stopPropagation(); openBooking({ vehicle_variant_id: isReal ? v.id : null }); }}>
                        <CalendarCheck className="h-3 w-3" /> Booking
                      </Button>
                    </div>
                  );
                }}
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
                {variantTiles.map((v, idx) => {
                  const photoPath = photoByVariant.get(v.id) ?? photoByModel.get(modelId) ?? null;
                  const isReal = !v.id.startsWith("__");
                  return (
                    <div
                      key={v.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setDrill({ variant: v.id })}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setDrill({ variant: v.id }); } }}
                      className="text-left rounded-lg border border-border/60 bg-card hover:border-primary/50 hover:shadow-sm transition p-3 space-y-2 cursor-pointer"
                    >
                      <div className="aspect-square rounded-md bg-gradient-to-b from-slate-50 to-slate-100 p-2 flex items-center justify-center overflow-hidden">
                        <OptimizedProductImage
                          path={photoPath}
                          alt={v.name}
                          variant="medium"
                          priority={idx < 12 ? "high" : "low"}
                          className="h-full w-full flex items-center justify-center"
                          fallbackIconClassName="h-8 w-8 text-slate-400"
                        />
                      </div>
                      <div className="font-semibold text-sm truncate">{v.name}</div>
                      <CountsPill available={v.available} booked={v.booked} transit={v.transit} allocated={v.allocated} future={showFuture ? futureFor(v.id) : undefined} />
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          className="h-6 px-2 text-[10px] gap-1 flex-1"
                          onClick={(e) => { e.stopPropagation(); openBooking({ vehicle_variant_id: isReal ? v.id : null }); }}
                        >
                          <CalendarCheck className="h-3 w-3" /> Booking
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : !colourId ? (
            colourTiles.length === 0 ? <div className="text-sm text-muted-foreground">No colours in stock.</div> : unitView === "list" ? (
              <TileTable
                future={showFuture ? futureFor : undefined}
                head="Colour"
                rows={colourTiles}
                onRow={(id) => setDrill({ colour: id })}
                renderName={(c) => (
                  <span className="inline-flex items-center gap-1.5">
                    {c.hex && <span className="h-3 w-3 rounded-full border border-border/50" style={{ background: c.hex }} />}
                    {c.name}
                  </span>
                )}
                renderActions={(c) => {
                  const isReal = !c.id.startsWith("__");
                  const realVariantId = variantId && !variantId.startsWith("__") ? variantId : null;
                  return (
                    <div className="flex items-center justify-end gap-1">
                      <Button type="button" size="sm" className="h-7 px-2 text-[11px] gap-1" onClick={(e) => { e.stopPropagation(); openBooking({ vehicle_variant_id: realVariantId, colour_id: isReal ? c.id : null }); }}>
                        <CalendarCheck className="h-3 w-3" /> Booking
                      </Button>
                    </div>
                  );
                }}
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
                {colourTiles.map((c, idx) => {
                  const photoPath = resolveUnitPhoto(modelId, variantId, c.id) ?? null;
                  const isReal = !c.id.startsWith("__");
                  const realVariantId = variantId && !variantId.startsWith("__") ? variantId : null;
                  return (
                    <div
                      key={c.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setDrill({ colour: c.id })}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setDrill({ colour: c.id }); } }}
                      className="text-left rounded-lg border border-border/60 bg-card hover:border-primary/50 hover:shadow-sm transition p-3 space-y-2 cursor-pointer"
                    >
                      <div className="aspect-square rounded-md bg-gradient-to-b from-slate-50 to-slate-100 p-2 flex items-center justify-center overflow-hidden">
                        <OptimizedProductImage
                          path={photoPath}
                          alt={c.name}
                          variant="medium"
                          priority={idx < 12 ? "high" : "low"}
                          className="h-full w-full flex items-center justify-center"
                          fallbackIconClassName="h-8 w-8 text-slate-400"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        {c.hex && <span className="h-3 w-3 rounded-full border border-border/50" style={{ background: c.hex }} />}
                        <div className="font-semibold text-sm truncate">{c.name}</div>
                      </div>
                      <CountsPill available={c.available} booked={c.booked} transit={c.transit} allocated={c.allocated} future={showFuture ? futureFor(c.id) : undefined} />
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          className="h-6 px-2 text-[10px] gap-1 flex-1"
                          onClick={(e) => { e.stopPropagation(); openBooking({ vehicle_variant_id: realVariantId, colour_id: isReal ? c.id : null }); }}
                        >
                          <CalendarCheck className="h-3 w-3" /> Booking
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )

          ) : (
            unitCards.length === 0 ? <div className="text-sm text-muted-foreground">No units for this selection.</div> : (
              <>
              {transitCards.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 mb-3 text-sm">
                  <span className="text-muted-foreground">
                    {transitCards.length} in-transit unit{transitCards.length === 1 ? "" : "s"} here
                    {pickedIds.length ? ` · ${pickedIds.length} selected` : ""}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() =>
                      setPicked(pickedIds.length === transitCards.length ? new Set() : new Set(transitCards.map((u) => u.id)))
                    }
                  >
                    {pickedIds.length === transitCards.length ? "Clear selection" : "Select all"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 text-xs ml-auto gap-1"
                    disabled={pickedIds.length === 0}
                    onClick={() => setReceiveOpen(true)}
                  >
                    <PackageCheck className="h-3.5 w-3.5" /> Receive units
                  </Button>
                </div>
              )}
              <div className="flex items-center justify-end gap-2 mb-3">
                <label htmlFor="unit-sort" className="text-xs text-muted-foreground">Sort</label>

                <select
                  id="unit-sort"
                  value={unitSort}
                  onChange={(e) => setUnitSort(e.target.value as typeof unitSort)}
                  className="h-8 rounded-md border border-border bg-background text-foreground px-2 text-xs"
                >
                  <option value="default">Default</option>
                  <option value="mfg-desc">Mfg age — oldest first</option>
                  <option value="mfg-asc">Mfg age — newest first</option>
                  <option value="disp-desc">Dispatch age — oldest first</option>
                  <option value="disp-asc">Dispatch age — newest first</option>
                </select>
              </div>
              {unitView === "list" ? (
                <div className="overflow-x-auto rounded-lg border border-border/60">
                  <table className="w-full text-left">
                    <thead className="bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 w-8" />
                        <th className="px-3 py-2">Frame No</th>
                        <th className="px-3 py-2">Engine No</th>
                        <th className="px-3 py-2">Model</th>
                        <th className="px-3 py-2">Variant</th>
                        <th className="px-3 py-2">Colour</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Location</th>
                        <th className="px-3 py-2">Spot</th>
                        <th className="px-3 py-2">Executive</th>
                        <th className="px-3 py-2 text-right">Mfg age</th>
                        <th className="px-3 py-2 text-right">Disp age</th>
                        <th className="px-3 py-2">Fitting</th>
                        <th className="px-3 py-2">Condition</th>
                        <th className="px-3 py-2">Received</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedUnitCards.map((u) => {
                        const r = toExportRow(u);
                        const transit = isInTransit(u.vehicle_status);
                        return (
                          <tr key={u.id} className="border-t border-border/40 hover:bg-muted/30">
                            <td className="px-3 py-2">
                              {transit && (
                                <input
                                  type="checkbox"
                                  aria-label="Select unit for bulk receive"
                                  className="h-4 w-4 accent-primary"
                                  checked={picked.has(u.id)}
                                  onChange={() => togglePicked(u.id)}
                                />
                              )}
                            </td>
                            <td className="px-3 py-2 text-xs font-mono">
                              <Link to="/c/$slug/stocks/units/$unitId" params={{ slug, unitId: u.id }} className="hover:underline">
                                {r["Frame No"] || "—"}
                              </Link>
                            </td>
                            <td className="px-3 py-2 text-xs font-mono">{r["Engine No"] || "—"}</td>
                            <td className="px-3 py-2 text-xs">{r.Model || "—"}</td>
                            <td className="px-3 py-2 text-xs">{r.Variant || "—"}</td>
                            <td className="px-3 py-2 text-xs">{r.Colour || "—"}</td>
                            <td className="px-3 py-2 text-xs">
                              <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium", statusPillClass(u.vehicle_status))}>
                                {r.Status || "—"}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-xs">{r.Location || "—"}</td>
                            <td className="px-3 py-2 text-xs">{r.Spot || "—"}</td>
                            <td className="px-3 py-2 text-xs">{r.Executive || "—"}</td>
                            <td className="px-3 py-2 text-xs text-right">{r["Mfg age (days)"] === "" ? "—" : `${r["Mfg age (days)"]}d`}</td>
                            <td className="px-3 py-2 text-xs text-right">{r["Dispatch age (days)"] === "" ? "—" : `${r["Dispatch age (days)"]}d`}</td>
                            <td className="px-3 py-2 text-xs">{r.Fitting || "—"}</td>
                            <td className="px-3 py-2 text-xs">{r.Condition || "—"}</td>
                            <td className="px-3 py-2 text-xs">{r["Received date"] || "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                {sortedUnitCards.map((u) => {

                  const loc = u.location_id ? shortLocationLabel(u.location_id, byId, "") || null : null;
                  const transit = isUnitInTransit(u);
                  const mfgAge = daysSince(u.manufacturing_date);
                  const dispAge = daysSince(u.dispatch_date);
                  return (
                    <Link
                      key={u.id}
                      to="/c/$slug/stocks/units/$unitId"
                      params={{ slug, unitId: u.id }}
                      className="text-left rounded-lg border border-border/60 bg-card p-3 space-y-3 hover:border-primary/50 hover:shadow-sm transition block"
                    >
                      <div className="flex items-center justify-between gap-2">
                        {transit && (
                          <input
                            type="checkbox"
                            aria-label="Select unit for bulk receive"
                            className="h-4 w-4 shrink-0 accent-primary"
                            checked={picked.has(u.id)}
                            onClick={(e) => { e.stopPropagation(); e.preventDefault(); togglePicked(u.id); }}
                            onChange={() => {}}
                          />
                        )}
                        <span className="font-mono text-[11px] rounded border border-border/70 bg-muted/40 px-2 py-1 truncate">{u.frame_number ?? "—"}</span>
                        <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", statusPillClass(u.vehicle_status))}>
                          <span className="h-1.5 w-1.5 rounded-full bg-current" /> {u.vehicle_status ?? "—"}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="text-[10px] tracking-wide text-muted-foreground uppercase">Location</div>
                           <div className="text-sm font-semibold truncate">{transit ? "In Transit" : loc ?? "—"}</div>
                         </div>
                         <div>
                           <div className="text-[10px] tracking-wide text-muted-foreground uppercase">Spot</div>
                           <div className="text-sm font-semibold truncate">{spotLabel(u)}</div>
                         </div>
                         <div>
                          <div className="text-[10px] tracking-wide text-muted-foreground uppercase">Executive</div>
                          <div className="text-sm font-semibold truncate">{u.exe_name ?? "—"}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", ageToneClass(mfgAge))}>
                          Mfg age {mfgAge == null ? "—" : `${mfgAge}d`}
                        </span>
                        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", ageToneClass(dispAge))}>
                          Dispatch age {dispAge == null ? "—" : `${dispAge}d`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                          {u.fitting_status && (
                            <span className="rounded-full px-2 py-0.5 text-[10px] font-medium bg-sky-500/15 text-sky-600 dark:text-sky-400">
                              {u.fitting_status}
                            </span>
                          )}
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
                      </div>
                      {conditionOf(u) === "Damaged" && u.damage_note && (
                        <div className="text-[11px] text-red-600 dark:text-red-400 truncate">Damage: {u.damage_note}</div>
                      )}
                      {u.customer_name && (
                        <div className="text-[11px] text-muted-foreground truncate">Customer: {u.customer_name}</div>
                      )}
                    </Link>

                  );
                })}

              </div>
              )}
              </>
            )
          )}
        </>
      {wsId && bookingUnit && (
        <BookingDialog
          open={bookingOpen}
          onOpenChange={setBookingOpen}
          unit={bookingUnit}
          workspaceId={wsId}
          lockVehicle={!!bookingUnit.id}
        />
      )}

      <Dialog open={receiveOpen} onOpenChange={setReceiveOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Receive {pickedIds.length} unit{pickedIds.length === 1 ? "" : "s"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-muted-foreground">Received at branch</label>
              <select
                className="mt-1 w-full h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
                value={receiveBranch}
                onChange={(e) => setReceiveBranch(e.target.value)}
              >
                <option value="" className="bg-background text-foreground">Dealer (no branch)</option>
                {receiveBranchOptions.map((b) => (
                  <option key={b.id} value={b.id} className="bg-background text-foreground">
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
            <div>
              <label className="text-xs text-muted-foreground">Operational Location</label>
              <select
                className="mt-1 w-full h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
                value={receiveOpLoc}
                onChange={(e) => setReceiveOpLoc(e.target.value)}
              >
                {operationalOptions(opLocs.data).map((o) => (
                  <option key={o.value} value={o.value} className="bg-background text-foreground">
                    {o.value === "" ? "Default (leave unchanged)" : o.label}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-muted-foreground">
              Marks the selected units Available at this location and stops in-transit counting.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiveOpen(false)}>Cancel</Button>
            <Button onClick={() => receiveMut.mutate()} disabled={receiveMut.isPending || pickedIds.length === 0}>
              {receiveMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackageCheck className="h-4 w-4" />} Receive
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
