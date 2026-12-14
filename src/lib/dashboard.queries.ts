import { queryOptions } from "@tanstack/react-query";
import {
  countRows,
  listLocations,
  listVehicleUnitsByIds,
  pagedSelect,
  selectByIds,
  selectMany,
  unwrap,
  type QueryFilter,
} from "@/services/database";
import type { DateRange } from "./dashboard";
import { bucketByDay, ymd } from "./dashboard";
import { fetchInvoicedUnitIds } from "./invoiced-units";
import { NOT_LIVE_INVOICE_STATUSES, NOT_LIVE_STATUSES } from "./record-status";
import {
  AGE_BUCKETS, IN_TRANSIT, daysSince, isFloorStock, isSold, unitBucket,
} from "./stock-fields";
import { salesBranchOf } from "./sales-branch";
import { fetchPendingBookings } from "./booking-counts";
import { fetchPendingAllocations } from "./allocation-counts";


interface RangeArg { wsId: string; range: DateRange; dealerId?: string | null; branchId?: string | null; }

const iso = (d: Date) => d.toISOString();
const dKey = (id?: string | null) => id ?? "all";

/** Reads every vehicle unit for the workspace (PostgREST caps a single page at 1000 rows). */
async function fetchUnits<T>(wsId: string, columns: string, dealerId?: string | null, branchId?: string | null): Promise<T[]> {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: wsId }];
  if (dealerId) filters.push({ op: "eq", column: "dealer_id", value: dealerId });
  if (branchId) filters.push({ op: "eq", column: "location_id", value: branchId });
  return unwrap(
    await pagedSelect<T>({
      table: "vehicle_units",
      columns,
      filters,
      orderBy: { column: "id", ascending: true },
      label: "vehicle_units",
    }),
  );
}

// KPI: invoiced units (from sales_invoices)
export const salesKpiQuery = ({ wsId, range, dealerId, branchId }: RangeArg) =>
  queryOptions({
    queryKey: ["dash", "sales-kpi", wsId, dKey(dealerId), dKey(branchId), iso(range.from), iso(range.to)],
    queryFn: async () => {
      const filters: QueryFilter[] = [
        { op: "eq", column: "workspace_id", value: wsId },
        { op: "not", column: "status", notOp: "in", value: NOT_LIVE_INVOICE_STATUSES },
        { op: "gte", column: "invoice_date", value: ymd(range.from) },
        { op: "lte", column: "invoice_date", value: ymd(range.to) },
      ];
      if (dealerId) filters.push({ op: "eq", column: "dealer_id", value: dealerId });
      if (branchId) filters.push({ op: "eq", column: "location_id", value: branchId });
      const rows = unwrap(
        await pagedSelect<{ id: string; invoice_date: string; created_at: string }>({
          table: "sales_invoices",
          columns: "id, invoice_date, created_at",
          filters,
          orderBy: { column: "id", ascending: true },
          label: "sales KPI invoices",
        }),
      );
      const units = rows.length;
      const daily = bucketByDay(rows.map((r) => ({ ...r, _d: r.invoice_date })), "_d", range)
        .map((b) => ({ date: b.date, units: b.items.length }));
      return { units, daily };
    },
  });

// KPI: leads
export const leadsKpiQuery = ({ wsId, range, dealerId, branchId }: RangeArg) =>
  queryOptions({
    queryKey: ["dash", "leads-kpi", wsId, dKey(dealerId), dKey(branchId), iso(range.from), iso(range.to)],
    queryFn: async () => {
      const filters: QueryFilter[] = [
        { op: "eq", column: "workspace_id", value: wsId },
        { op: "gte", column: "created_at", value: iso(range.from) },
        { op: "lte", column: "created_at", value: iso(range.to) },
      ];
      if (dealerId) filters.push({ op: "eq", column: "dealer_id", value: dealerId });
      if (branchId) filters.push({ op: "eq", column: "location_id", value: branchId });
      const rows = unwrap(
        await pagedSelect<{ id: string; stage: string | null; created_at: string }>({
          table: "leads",
          columns: "id, stage, created_at",
          filters,
          orderBy: { column: "id", ascending: true },
          label: "leads KPI",
        }),
      );
      const total = rows.length;
      const byStage: Record<string, number> = {};
      for (const r of rows) {
        const s = (r.stage ?? "new").toLowerCase();
        byStage[s] = (byStage[s] ?? 0) + 1;
      }
      const converted = byStage["converted"] ?? byStage["won"] ?? 0;
      return { total, converted, byStage, rate: total ? (converted / total) * 100 : 0 };
    },
  });

// KPI: stock availability
export const stockKpiQuery = ({ wsId, dealerId, branchId }: { wsId: string; dealerId?: string | null; branchId?: string | null }) =>
  queryOptions({
    queryKey: ["dash", "stock-kpi", wsId, dKey(dealerId), dKey(branchId)],
    queryFn: async () => {
      const rows = await fetchUnits<{
        vehicle_status: string | null; booking_status: string | null; condition_status: string | null;
        manufacturing_date: string | null; mrn_date: string | null;
        id: string; location_id: string | null;
      }>(wsId, "id, vehicle_status, booking_status, condition_status, manufacturing_date, mrn_date, location_id", dealerId, branchId);
      // Safety net: a unit carrying a live invoice has left stock even if its status was never updated.
      // Bookings are demand only — they never reserve or deduct a physical unit.
      const [invoiced, pendingBookings, pendingAllocations] = await Promise.all([
        fetchInvoicedUnitIds(wsId),
        fetchPendingBookings(wsId, { dealerId, branchId }).then((r) => r.length),
        fetchPendingAllocations(wsId, { dealerId, branchId }).then((r) => r.length),
      ]);

      const buckets: Record<string, number> = Object.fromEntries(AGE_BUCKETS.map((b) => [b.key, 0]));
      const statusMix: Record<string, number> = {};
      let inStock = 0;
      let available = 0;
      let transit = 0;
      const booked = pendingBookings;
      // Allocation is a sales-pipeline figure: only allocations still at the allocation step.
      const allocated = pendingAllocations;
      let damaged = 0;
      let ageSum = 0;
      let ageCount = 0;
      for (const r of rows) {
        // Sold or invoiced units have left stock.
        if (isSold(r.vehicle_status) || invoiced.has(r.id)) continue;
        const bucket = unitBucket(r);
        if (bucket === "out") continue;
        inStock++;
        // Damaged is a separate flag, not a bucket: every in-stock unit is counted once in
        // the mix by its exclusive bucket, so the slices always add up to the in-stock total.
        if ((r.condition_status ?? "").trim().toLowerCase() === "damaged") damaged++;
        statusMix[bucket] = (statusMix[bucket] ?? 0) + 1;
        if (bucket === "transit") { transit++; continue; }
        // Every physically received unit remains available stock until retail/invoice.
        // Booking and allocation are separate operational overlays, not deductions.
        available++;
        const days = daysSince(r.manufacturing_date ?? r.mrn_date);
        if (days == null) continue;
        ageSum += days;
        ageCount++;
        const b = AGE_BUCKETS.find((x) => x.test(days));
        if (b) buckets[b.key]++;
      }
      const avgAge = ageCount ? Math.round(ageSum / ageCount) : 0;
      return { total: inStock, available, transit, booked, allocated, damaged, avgAge, statusMix, aged: buckets };

    },
  });

// KPI: cancelled invoices + bookings in range (document dates)
export const cancelledKpiQuery = ({ wsId, range, dealerId, branchId }: RangeArg) =>
  queryOptions({
    queryKey: ["dash", "cancelled-kpi", wsId, dKey(dealerId), dKey(branchId), iso(range.from), iso(range.to)],
    queryFn: async () => {
      const scoped = (table: "sales_invoices" | "sales_bookings", dateCol: string) => {
        const filters: QueryFilter[] = [
          { op: "eq", column: "workspace_id", value: wsId },
          { op: "in", column: "status", value: ["cancelled", "canceled", "void", "voided"] },
          { op: "gte", column: dateCol, value: ymd(range.from) },
          { op: "lte", column: dateCol, value: ymd(range.to) },
        ];
        if (dealerId) filters.push({ op: "eq", column: "dealer_id", value: dealerId });
        if (branchId) filters.push({ op: "eq", column: "location_id", value: branchId });
        return countRows({ table, filters });
      };
      const [inv, bok] = await Promise.all([
        scoped("sales_invoices", "invoice_date"),
        scoped("sales_bookings", "booking_date"),
      ]);
      return { invoices: inv.data ?? 0, bookings: bok.data ?? 0 };
    },
  });


// KPI: open purchases
export const purchasesKpiQuery = ({ wsId, range, dealerId, branchId }: RangeArg) =>
  queryOptions({
    queryKey: ["dash", "purchases-kpi", wsId, dKey(dealerId), dKey(branchId), iso(range.from), iso(range.to)],
    queryFn: async () => {
      const filters: QueryFilter[] = [
        { op: "eq", column: "workspace_id", value: wsId },
        { op: "gte", column: "created_at", value: iso(range.from) },
        { op: "lte", column: "created_at", value: iso(range.to) },
      ];
      if (dealerId) filters.push({ op: "eq", column: "dealer_id", value: dealerId });
      const rows = unwrap(
        await pagedSelect<{ id: string; status: string | null }>({
          table: "purchase_orders",
          columns: "id, status, date, created_at",
          filters,
          orderBy: { column: "id", ascending: true },
          label: "purchase orders KPI",
        }),
      );
      const byStatus: Record<string, { count: number }> = {};
      let open = 0;
      for (const r of rows) {
        const s = (r.status ?? "draft").toLowerCase();
        byStatus[s] ??= { count: 0 };
        byStatus[s].count++;
        if (s !== "received" && s !== "cancelled" && s !== "closed") open++;
      }
      return { total: rows.length, open, byStatus };
    },
  });

// KPI + charts: units purchased (received into stock) in range.
// Purchase date = received date, falling back to MRN, then dispatch date.
export const purchaseInwardQuery = ({ wsId, range, dealerId, branchId }: RangeArg) =>
  queryOptions({
    queryKey: ["dash", "purchase-inward", wsId, dKey(dealerId), dKey(branchId), iso(range.from), iso(range.to)],
    queryFn: async () => {
      const [units, locs] = await Promise.all([
        fetchUnits<{
          id: string; model_name: string | null; location_id: string | null; dealer_id: string | null;
          received_date: string | null; mrn_date: string | null; dispatch_date: string | null;
        }>(wsId, "id, model_name, location_id, dealer_id, received_date, mrn_date, dispatch_date", dealerId, branchId),
        listLocations<{ id: string; name: string; code: string | null; kind: string | null; parent_id: string | null }>(
          wsId,
          { columns: "id, name, code, kind, parent_id" },
        ),
      ]);
      const byId = new Map((locs.data ?? []).map((l) => [l.id, l]));
      // Compact codes: branch code with dealer code in brackets, e.g. "THJ (BH)".
      const label = (k: string | null) => {
        if (!k) return "Unassigned";
        const l = byId.get(k);
        if (!l) return "Unknown";
        if (!l.code) return l.name;
        if (l.kind === "dealer") return l.code;
        const parentCode = l.parent_id ? byId.get(l.parent_id)?.code : null;
        return parentCode ? `${l.code} (${parentCode})` : l.code;
      };
      const from = ymd(range.from);
      const to = ymd(range.to);
      const inRange: { date: string; model: string; branch: string }[] = [];
      for (const u of units) {
        const d = (u.received_date ?? u.mrn_date ?? u.dispatch_date ?? "").slice(0, 10);
        if (!d || d < from || d > to) continue;
        inRange.push({ date: d, model: u.model_name?.trim() || "Unknown", branch: label(u.location_id) });
      }
      const tally = (key: "model" | "branch") => {
        const m: Record<string, number> = {};
        for (const r of inRange) m[r[key]] = (m[r[key]] ?? 0) + 1;
        return Object.entries(m).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
      };
      const models = tally("model");
      const top = models.slice(0, 10);
      const rest = models.slice(10).reduce((a, m) => a + m.count, 0);
      const byModel = rest > 0 ? [...top, { name: "Others", count: rest }] : top;
      const daily = bucketByDay(inRange.map((r) => ({ ...r, _d: r.date })), "_d", range)
        .map((b) => ({ date: b.date, units: b.items.length }));
      return { total: inRange.length, daily, byModel, byBranch: tally("branch") };
    },
  });



// Top models by bookings in range
export const topModelsQuery = ({ wsId, range, dealerId, branchId }: RangeArg) =>
  queryOptions({
    queryKey: ["dash", "top-models", wsId, dKey(dealerId), dKey(branchId), iso(range.from), iso(range.to)],
    queryFn: async () => {
      const filters: QueryFilter[] = [
        { op: "eq", column: "workspace_id", value: wsId },
        { op: "not", column: "status", notOp: "in", value: NOT_LIVE_STATUSES },
        { op: "gte", column: "booking_date", value: ymd(range.from) },
        { op: "lte", column: "booking_date", value: ymd(range.to) },
      ];
      if (dealerId) filters.push({ op: "eq", column: "dealer_id", value: dealerId });
      if (branchId) filters.push({ op: "eq", column: "location_id", value: branchId });
      const bookings = unwrap(
        await pagedSelect<{ id: string; vehicle_unit_id: string | null }>({
          table: "sales_bookings",
          columns: "id, vehicle_unit_id, booking_date",
          filters,
          orderBy: { column: "id", ascending: true },
          label: "top model bookings",
        }),
      );
      const unitIds = bookings.map((b) => b.vehicle_unit_id).filter((x): x is string => !!x);
      if (unitIds.length === 0) return [] as { model: string; count: number }[];
      const unitsRes = await listVehicleUnitsByIds<{ id: string; model_name: string | null }>(
        wsId,
        unitIds,
        "id, model_name",
      );
      const nameById = new Map((unitsRes.data ?? []).map((u) => [u.id, u.model_name ?? "Unknown"]));
      const counts: Record<string, number> = {};
      for (const b of bookings) {
        const name = (b.vehicle_unit_id && nameById.get(b.vehicle_unit_id)) || "Unknown";
        counts[name] = (counts[name] ?? 0) + 1;
      }
      return Object.entries(counts).map(([model, count]) => ({ model, count }))
        .sort((a, b) => b.count - a.count).slice(0, 5);
    },
  });

// Bookings KPI — one shared definition (see src/lib/booking-counts.ts):
//   pending = bookings still at the booking step (not cancelled, nothing downstream).
export const bookingsKpiQuery = ({ wsId, range, dealerId, branchId }: RangeArg) =>
  queryOptions({
    queryKey: ["dash", "bookings-kpi", wsId, dKey(dealerId), dKey(branchId), iso(range.from), iso(range.to)],
    queryFn: async () => {
      const rows = await fetchPendingBookings(wsId, { dealerId, branchId });
      return { pending: rows.length, ids: rows.map((r) => r.id) };
    },
  });



// Branch-wise available stock vs units sold in range
export const branchStockSalesQuery = ({ wsId, range, dealerId, branchId }: RangeArg) =>
  queryOptions({
    queryKey: ["dash", "branch-stock-sales", wsId, dKey(dealerId), dKey(branchId), iso(range.from), iso(range.to)],
    queryFn: async () => {
      const invFilters: QueryFilter[] = [
        { op: "eq", column: "workspace_id", value: wsId },
        { op: "not", column: "status", notOp: "in", value: NOT_LIVE_INVOICE_STATUSES },
        { op: "gte", column: "invoice_date", value: ymd(range.from) },
        { op: "lte", column: "invoice_date", value: ymd(range.to) },
      ];
      if (dealerId) invFilters.push({ op: "eq", column: "dealer_id", value: dealerId });
      if (branchId) invFilters.push({ op: "eq", column: "location_id", value: branchId });
      const [locs, units, invsRes, invoiced] = await Promise.all([
        listLocations<{ id: string; name: string; code: string | null; kind: string | null; parent_id: string | null }>(
          wsId,
          { columns: "id, name, code, kind, parent_id" },
        ),
        fetchUnits<{ id: string; location_id: string | null; vehicle_status: string | null; booking_status: string | null }>(
          wsId, "id, location_id, dealer_id, vehicle_status, booking_status", dealerId, branchId,
        ),
        pagedSelect<{ id: string; location_id: string | null; booked_by_employee_id: string | null }>({
          table: "sales_invoices",
          columns: "id, location_id, dealer_id, booked_by_employee_id",
          filters: invFilters,
          orderBy: { column: "id", ascending: true },
          label: "branch sales invoices",
        }),
        // Same safety net as the KPI tiles: a unit with a live invoice has left stock.
        fetchInvoicedUnitIds(wsId),
      ]);
      const invs = unwrap(invsRes);
      const allLocs = locs.data ?? [];
      const scopedLocs = dealerId
        ? allLocs.filter((l) => l.id === dealerId || l.parent_id === dealerId)
        : allLocs;
      const byId = new Map(scopedLocs.map((l) => [l.id, l]));
      const stockByLoc: Record<string, number> = {};
      for (const u of units) {
        if (isSold(u.vehicle_status) || invoiced.has(u.id)) continue;
        const bucket = unitBucket(u);
        if (bucket === "out") continue;
        const k = bucket === "transit" ? "__transit" : (u.location_id ?? "unassigned");
        stockByLoc[k] = (stockByLoc[k] ?? 0) + 1;
      }
      // Sales are credited to the sales executive's branch (same rule as the
      // Sales dashboard), falling back to the invoice branch.
      const empIds = Array.from(new Set(invs.map((i) => i.booked_by_employee_id).filter((x): x is string => !!x)));
      const empBranch = new Map<string, string | null>();
      if (empIds.length) {
        const empsRes = await selectByIds<{ id: string; location_id: string | null }>({
          table: "employees",
          columns: "id, location_id",
          column: "id",
          ids: empIds,
        });
        for (const e of empsRes.data ?? []) empBranch.set(e.id, e.location_id ?? null);
      }
      const salesByLoc: Record<string, number> = {};
      for (const i of invs) {
        const k = salesBranchOf(i, empBranch) ?? "unassigned";
        salesByLoc[k] = (salesByLoc[k] ?? 0) + 1;
      }
      // Compact codes: branch code with dealer code in brackets, e.g. "THJ (BH)".
      const label = (k: string) => {
        if (k === "__transit") return IN_TRANSIT;
        if (k === "unassigned") return "Unassigned";
        const l = byId.get(k);
        if (!l) return "Unknown";
        if (!l.code) return l.name;
        if (l.kind === "dealer") return l.code;
        const parentCode = l.parent_id ? byId.get(l.parent_id)?.code : null;
        return parentCode ? `${l.code} (${parentCode})` : l.code;
      };
      const keys = new Set<string>([...Object.keys(stockByLoc), ...Object.keys(salesByLoc)]);
      const merged = new Map<string, { branch: string; stock: number; sales: number }>();
      for (const k of keys) {
        const name = label(k);
        const cur = merged.get(name) ?? { branch: name, stock: 0, sales: 0 };
        cur.stock += stockByLoc[k] ?? 0;
        cur.sales += salesByLoc[k] ?? 0;
        merged.set(name, cur);
      }
      return Array.from(merged.values()).sort((a, b) => b.stock - a.stock);

    },
  });

// Available stock by model
export const stockByModelQuery = ({ wsId, dealerId, branchId }: { wsId: string; dealerId?: string | null; branchId?: string | null }) =>
  queryOptions({
    queryKey: ["dash", "stock-by-model", wsId, dKey(dealerId), dKey(branchId)],
    queryFn: async () => {
      const [rows, invoiced] = await Promise.all([
        fetchUnits<{ id: string; model_name: string | null; location_id: string | null; vehicle_status: string | null; booking_status: string | null }>(
          wsId, "id, model_name, vehicle_status, booking_status, location_id", dealerId, branchId,
        ),
        fetchInvoicedUnitIds(wsId),
      ]);
      const counts: Record<string, number> = {};
      for (const r of rows) {
        // Same rule as the Available stock tile: every physical, non-retailed unit.
        if (invoiced.has(r.id) || !isFloorStock(r)) continue;
        const name = r.model_name || "Unknown";
        counts[name] = (counts[name] ?? 0) + 1;
      }
      return Object.entries(counts)
        .map(([model, count]) => ({ model, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);
    },
  });

// Recent activity
export const recentActivityQuery = ({ wsId, dealerId, branchId }: { wsId: string; dealerId?: string | null; branchId?: string | null }) =>
  queryOptions({
    queryKey: ["dash", "recent", wsId, dKey(dealerId), dKey(branchId)],
    queryFn: async () => {
      const locFilters = (includeBranch = true): QueryFilter[] => {
        const f: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: wsId }];
        if (dealerId) f.push({ op: "eq", column: "dealer_id", value: dealerId });
        if (includeBranch && branchId) f.push({ op: "eq", column: "location_id", value: branchId });
        return f;
      };
      const [inv, book, leads, po] = await Promise.all([
        selectMany<{ id: string; number: string | null; customer_name: string | null; created_at: string }>({
          table: "sales_invoices",
          columns: "id, number, customer_name, created_at",
          filters: [...locFilters(), { op: "not", column: "status", notOp: "in", value: NOT_LIVE_INVOICE_STATUSES }],
          orderBy: { column: "created_at", ascending: false },
          limit: 5,
        }),
        selectMany<{ id: string; number: string | null; customer_name: string | null; created_at: string }>({
          table: "sales_bookings",
          columns: "id, number, customer_name, created_at",
          filters: [...locFilters(), { op: "not", column: "status", notOp: "in", value: NOT_LIVE_STATUSES }],
          orderBy: { column: "created_at", ascending: false },
          limit: 5,
        }),
        selectMany<{ id: string; name: string | null; stage: string | null; created_at: string }>({
          table: "leads",
          columns: "id, name, stage, created_at",
          filters: locFilters(),
          orderBy: { column: "created_at", ascending: false },
          limit: 5,
        }),
        selectMany<{ id: string; number: string | null; supplier: string | null; created_at: string }>({
          table: "purchase_orders",
          columns: "id, number, supplier, created_at",
          filters: locFilters(false),
          orderBy: { column: "created_at", ascending: false },
          limit: 5,
        }),
      ]);

      type Item = { kind: string; title: string; sub: string; at: string };
      const items: Item[] = [
        ...(inv.data ?? []).map((r) => ({ kind: "invoice", title: `Invoice ${r.number ?? ""}`, sub: r.customer_name ?? "", at: r.created_at })),
        ...(book.data ?? []).map((r) => ({ kind: "booking", title: `Booking ${r.number ?? ""}`, sub: r.customer_name ?? "", at: r.created_at })),
        ...(leads.data ?? []).map((r) => ({ kind: "lead", title: `Lead: ${r.name ?? ""}`, sub: r.stage ?? "", at: r.created_at })),
        ...(po.data ?? []).map((r) => ({ kind: "po", title: `PO ${r.number ?? ""}`, sub: r.supplier ?? "", at: r.created_at })),
      ];
      return items.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? "")).slice(0, 10);
    },
  });

// KPI: registrations completed in range + invoices still awaiting registration
export const registrationsKpiQuery = ({ wsId, range, dealerId, branchId }: RangeArg) =>
  queryOptions({
    queryKey: ["dash", "registrations-kpi", wsId, dKey(dealerId), dKey(branchId), iso(range.from), iso(range.to)],
    queryFn: async () => {
      const d = ymd;
      const baseFilters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: wsId }];
      if (dealerId) baseFilters.push({ op: "eq", column: "dealer_id", value: dealerId });
      if (branchId) baseFilters.push({ op: "eq", column: "location_id", value: branchId });
      const [regRes, invRes] = await Promise.all([
        pagedSelect<{ id: string; invoice_id: string | null; registration_date: string }>({
          table: "sales_registrations",
          columns: "id, invoice_id, registration_date",
          filters: [...baseFilters, { op: "not", column: "status", notOp: "in", value: NOT_LIVE_STATUSES }],
          orderBy: { column: "id", ascending: true },
          label: "registrations KPI",
        }),
        pagedSelect<{ id: string; invoice_date: string }>({
          table: "sales_invoices",
          columns: "id, invoice_date",
          filters: [...baseFilters, { op: "not", column: "status", notOp: "in", value: NOT_LIVE_INVOICE_STATUSES }],
          orderBy: { column: "id", ascending: true },
          label: "registrations KPI invoices",
        }),
      ]);
      const regRows = unwrap(regRes);
      const invRows = unwrap(invRes);
      const from = d(range.from);
      const to = d(range.to);
      const done = regRows.filter((r) => r.registration_date >= from && r.registration_date <= to).length;
      const registered = new Set(regRows.map((r) => r.invoice_id).filter(Boolean));
      const pending = invRows.filter((i) => !registered.has(i.id)).length;
      return { done, pending, invoices: invRows.length };
    },
  });

// KPI: insurance policies issued in range + invoices still without a policy
export const insuranceKpiQuery = ({ wsId, range, dealerId, branchId }: RangeArg) =>
  queryOptions({
    queryKey: ["dash", "insurance-kpi", wsId, dKey(dealerId), dKey(branchId), iso(range.from), iso(range.to)],
    queryFn: async () => {
      const d = ymd;
      const baseFilters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: wsId }];
      if (dealerId) baseFilters.push({ op: "eq", column: "dealer_id", value: dealerId });
      if (branchId) baseFilters.push({ op: "eq", column: "location_id", value: branchId });
      const [insRes, invRes] = await Promise.all([
        pagedSelect<{ id: string; invoice_id: string | null; insurance_date: string; cover_end_date: string | null }>({
          table: "sales_insurances",
          columns: "id, invoice_id, insurance_date, cover_end_date",
          filters: [...baseFilters, { op: "not", column: "status", notOp: "in", value: NOT_LIVE_STATUSES }],
          orderBy: { column: "id", ascending: true },
          label: "insurance KPI",
        }),
        pagedSelect<{ id: string; invoice_date: string }>({
          table: "sales_invoices",
          columns: "id, invoice_date",
          filters: [...baseFilters, { op: "not", column: "status", notOp: "in", value: NOT_LIVE_INVOICE_STATUSES }],
          orderBy: { column: "id", ascending: true },
          label: "insurance KPI invoices",
        }),
      ]);
      const insRows = unwrap(insRes);
      const invRows = unwrap(invRes);
      const from = d(range.from);
      const to = d(range.to);
      const done = insRows.filter((r) => r.insurance_date >= from && r.insurance_date <= to).length;
      const insured = new Set(insRows.map((r) => r.invoice_id).filter(Boolean));
      const pending = invRows.filter((i) => !insured.has(i.id)).length;
      const today = d(new Date());
      const soon = d(new Date(Date.now() + 30 * 86_400_000));
      const expiring = insRows.filter((r) => r.cover_end_date && r.cover_end_date >= today && r.cover_end_date <= soon).length;
      return { done, pending, expiring };
    },
  });
