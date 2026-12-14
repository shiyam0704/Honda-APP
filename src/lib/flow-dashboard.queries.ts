import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  listArrivedLoadRefs,
  listEmployees,
  listLocations,
  listRetainedLoadPlansWithItems,
  pagedSelect,
  selectMany,
  unwrap,
} from "@/services/database";
import { buildEmployeeIndex, type EmployeeLite } from "@/lib/employee-match";
import { fetchInvoicedUnitIds } from "@/lib/invoiced-units";
import { fetchSharedLeadEnquiries, useLeadEnquiries } from "@/lib/lead-enquiries.query";
import { useBusinessDate, type LeadDatasetMeta } from "@/lib/smart-cache";
import { scopedFilter, scopeRows, type Scope } from "@/lib/scope";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";
import { computeLeadAnalytics, type LeadAnalyticsResult } from "@/lib/flow-lead-analytics";
import {
  buildStageDrilldown,
  cleanLabel,
  computeFlowOverview,
  normText,
  type FlowAllocationRow,
  type FlowBookingRow,
  type FlowColour,
  type FlowEmployee,
  type FlowFilters,
  type FlowFuturePlanLine,
  type FlowInsuranceRow,
  type FlowInvoiceRow,
  type FlowLocation,
  type FlowLookups,
  type FlowModel,
  type FlowOverviewResult,
  type FlowRegistrationRow,
  type FlowStageKey,
  type FlowVariant,
  type FlowVehicleUnitRow,
  type OverviewDataset,
  type StageDrilldownData,
} from "@/lib/flow-dashboard";

/* ── Shared Paging Helper ─────────────────────────────────────────────────── */

async function fetchWorkspaceTable<T>(wsId: string, table: string, columns: string): Promise<T[]> {
  return unwrap(
    await pagedSelect<T>({
      table,
      columns,
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: `flow:${table}`,
    }),
  );
}

/** Fetches retained future stock load plan lines (Sep 21, 2026+, excluding arrived load refs). */
async function fetchFuturePlanLines(wsId: string): Promise<FlowFuturePlanLine[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const all = unwrap(await listRetainedLoadPlansWithItems<any>(wsId));
  const refs = Array.from(new Set(all.map((p) => String(p.number ?? "").trim()).filter(Boolean)));
  const arrived = new Set<string>();
  if (refs.length) {
    const units = unwrap(await listArrivedLoadRefs(wsId, refs));
    for (const u of units) {
      if (u.hmsi_load_ref) arrived.add(u.hmsi_load_ref.trim().toUpperCase());
    }
  }
  const activePlans = all.filter(
    (p) =>
      !arrived.has(
        String(p.number ?? "")
          .trim()
          .toUpperCase(),
      ),
  );
  const out: FlowFuturePlanLine[] = [];
  for (const p of activePlans) {
    const items = p.load_plan_items ?? [];
    items.forEach((it: Record<string, unknown>, idx: number) => {
      const qty = Number(it.quantity ?? 0);
      if (qty <= 0) return;
      out.push({
        id: `${p.id}-${idx}`,
        planId: String(p.id),
        loadRef: String(p.number ?? ""),
        status: String(p.status ?? "draft"),
        dealerId: (p.dealer_id as string | null) ?? null,
        plannedDate: p.planned_date ? String(p.planned_date).slice(0, 10) : null,
        modelId: (it.vehicle_model_id as string | null) ?? null,
        variantId: (it.vehicle_variant_id as string | null) ?? null,
        colourId: (it.colour_id as string | null) ?? null,
        modelName: cleanLabel(it.model_name as string | null, "Unspecified"),
        variantName: cleanLabel(it.variant_name as string | null, "Unspecified"),
        colourName: cleanLabel(it.colour_name as string | null, "Unspecified"),
        quantity: qty,
      });
    });
  }
  return out;
}

/* ── Shared Master Lookups (Cached 30m & Reused Across Overview + Drill-downs) */

export interface FlowMasterCatalog {
  locations: FlowLocation[];
  employees: FlowEmployee[];
  models: FlowModel[];
  variants: FlowVariant[];
  colours: FlowColour[];
  agencyNames: Set<string>;
}

export function useFlowMasterCatalog(wsId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["flow-dash", "masters", wsId],
    enabled: !!wsId && enabled,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    queryFn: async (): Promise<FlowMasterCatalog> => {
      const ws = wsId!;
      const [locsRes, empsRes, modelsRes, variantsRes, coloursRes, agenciesRes] = await Promise.all(
        [
          listLocations<FlowLocation>(ws, {
            columns: "id, name, code, kind, parent_id",
          }),
          listEmployees<FlowEmployee>(ws, {
            columns: "id, name, dealer_id, location_id",
          }),
          selectMany<FlowModel>({
            table: "vehicle_models",
            columns: "id, name",
            filters: [{ op: "eq", column: "workspace_id", value: ws }],
            orderBy: { column: "name", ascending: true },
          }),
          selectMany<FlowVariant>({
            table: "vehicle_variants",
            columns: "id, vehicle_model_id, name",
            filters: [{ op: "eq", column: "workspace_id", value: ws }],
            orderBy: { column: "name", ascending: true },
          }),
          selectMany<FlowColour>({
            table: "colours",
            columns: "id, name",
            filters: [{ op: "eq", column: "workspace_id", value: ws }],
            orderBy: { column: "name", ascending: true },
          }),
          selectMany<{ id: string; name: string }>({
            table: "insurance_agencies",
            columns: "id, name",
            filters: [{ op: "eq", column: "workspace_id", value: ws }],
          }),
        ],
      );

      return {
        locations: locsRes.data ?? [],
        employees: empsRes.data ?? [],
        models: modelsRes.data ?? [],
        variants: variantsRes.data ?? [],
        colours: coloursRes.data ?? [],
        agencyNames: new Set((agenciesRes.data ?? []).map((a) => normText(a.name)).filter(Boolean)),
      };
    },
  });
}

function buildLookups(masters: FlowMasterCatalog, units: FlowVehicleUnitRow[]): FlowLookups {
  const empLites: EmployeeLite[] = masters.employees.map((e) => ({
    id: e.id,
    name: e.name,
    dealer_id: e.dealer_id,
    location_id: e.location_id,
  }));
  return {
    locationsById: new Map(masters.locations.map((l) => [l.id, l])),
    employeesById: new Map(masters.employees.map((e) => [e.id, e])),
    empBranchById: new Map(masters.employees.map((e) => [e.id, e.location_id ?? null])),
    leadEmployees: {
      byName: buildEmployeeIndex(empLites),
      byId: new Map(
        masters.employees.map((e) => [
          e.id,
          { id: e.id, name: e.name, dealer_id: e.dealer_id, location_id: e.location_id },
        ]),
      ),
    },
    modelsById: new Map(masters.models.map((m) => [m.id, m])),
    variantsById: new Map(masters.variants.map((v) => [v.id, v])),
    coloursById: new Map(masters.colours.map((c) => [c.id, c])),
    unitsById: new Map(units.map((u) => [u.id, u])),
    agencyNames: masters.agencyNames,
  };
}

function effectiveFlowFilters(filters: FlowFilters, scope: Scope | null | undefined): FlowFilters {
  const eff = scopedFilter(scope, filters.dealerId, filters.branchId);
  return {
    ...filters,
    dealerId: eff.dealerId ?? undefined,
    branchId: eff.branchId ?? undefined,
  };
}

/* ── 1. Optimised Overview Query (Shared Persistent Lead Cache + Filter-Free Raw Fetch) ── */

export interface FlowQueryContext {
  wsId: string | undefined;
  userId?: string | null;
  timezone?: string | null;
  filters: FlowFilters;
  scope: Scope | null | undefined;
  canSales: boolean;
  canStocks: boolean;
  canLeads: boolean;
  masters: FlowMasterCatalog | undefined;
  enabled?: boolean;
}

interface FlowRawOperationalData {
  bookings: FlowBookingRow[];
  allocations: FlowAllocationRow[];
  invoices: FlowInvoiceRow[];
  insurances: FlowInsuranceRow[];
  registrations: FlowRegistrationRow[];
  units: FlowVehicleUnitRow[];
  invoicedUnitIds: Set<string>;
  futurePlans: FlowFuturePlanLine[];
}

/**
 * Fetches minimal overview columns ONCE per workspace+scope (NOT per filter change!).
 * Switching Date Range, Dealer, Branch, Model, Variant, Colour, or Executive recomputes
 * entirely in memory (<15ms) with ZERO additional Supabase queries.
 * Lead data comes strictly from the shared persistent `useLeadEnquiries` cache (zero duplicate Lead fetches).
 */
export function useFlowOverview(ctx: FlowQueryContext) {
  const effFilters = useMemo(
    () => effectiveFlowFilters(ctx.filters, ctx.scope),
    [ctx.filters, ctx.scope],
  );
  const todayYmd = useBusinessDate(ctx.timezone);
  const needLeads = ctx.canLeads || ctx.canSales;

  // Shared persistent PII-stripped Lead cache (shared with Leads Dashboard / Executive / Duration)
  const leadsQ = useLeadEnquiries(needLeads && (ctx.enabled ?? true) ? ctx.wsId : undefined, {
    includePii: false,
  });

  // Operational Sales + Stock overview raw tables (keyed ONLY by workspace + scope, NEVER by filters!)
  const rawQ = useQuery<FlowRawOperationalData>({
    queryKey: [
      "flow-dash",
      "raw",
      ctx.wsId,
      ctx.scope?.level ?? "all",
      ctx.scope?.dealerId ?? "",
      ctx.scope?.branchId ?? "",
      ctx.scope?.employeeId ?? "",
      ctx.canSales,
      ctx.canStocks,
    ],
    enabled: !!ctx.wsId && !!ctx.masters && (ctx.enabled ?? true),
    staleTime: 2 * 60_000,
    gcTime: 15 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<FlowRawOperationalData> => {
      const ws = ctx.wsId!;
      const needSales = ctx.canSales;
      const needStocks = ctx.canStocks;

      const [
        bookings,
        allocations,
        invoices,
        insurances,
        registrations,
        units,
        invoicedUnitIds,
        futurePlans,
      ] = await Promise.all([
        needSales
          ? fetchWorkspaceTable<FlowBookingRow>(
              ws,
              "sales_bookings",
              "id, booking_date, expected_delivery_date, lead_id, customer_id, customer_phone, dealer_id, location_id, vehicle_variant_id, colour_id, vehicle_unit_id, status, booked_by, booked_by_employee_id, created_at",
            )
          : Promise.resolve([] as FlowBookingRow[]),
        needSales
          ? fetchWorkspaceTable<FlowAllocationRow>(
              ws,
              "sales_allocations",
              "id, allocation_date, booking_id, vehicle_unit_id, customer_id, customer_phone, dealer_id, location_id, vehicle_model_id, vehicle_variant_id, colour_id, status, booked_by_employee_id, created_at",
            )
          : Promise.resolve([] as FlowAllocationRow[]),
        needSales
          ? fetchWorkspaceTable<FlowInvoiceRow>(
              ws,
              "sales_invoices",
              "id, invoice_date, booking_id, allocation_id, customer_id, customer_phone, dealer_id, location_id, vehicle_unit_id, exe_name, booked_by_employee_id, status, created_at",
            )
          : Promise.resolve([] as FlowInvoiceRow[]),
        needSales
          ? fetchWorkspaceTable<FlowInsuranceRow>(
              ws,
              "sales_insurances",
              "id, insurance_date, invoice_id, vehicle_unit_id, customer_id, dealer_id, location_id, booked_by_employee_id, status",
            )
          : Promise.resolve([] as FlowInsuranceRow[]),
        needSales
          ? fetchWorkspaceTable<FlowRegistrationRow>(
              ws,
              "sales_registrations",
              "id, registration_date, invoice_id, customer_id, dealer_id, location_id, vehicle_unit_id, booked_by_employee_id, status",
            )
          : Promise.resolve([] as FlowRegistrationRow[]),
        needStocks || needSales
          ? fetchWorkspaceTable<FlowVehicleUnitRow>(
              ws,
              "vehicle_units",
              "id, dealer_id, location_id, vehicle_model_id, vehicle_variant_id, colour_id, model_name, model_variant, colour_name, vehicle_status, fitting_status, manufacturing_date, mrn_date, dispatch_date",
            )
          : Promise.resolve([] as FlowVehicleUnitRow[]),
        needStocks ? fetchInvoicedUnitIds(ws) : Promise.resolve(new Set<string>()),
        needStocks ? fetchFuturePlanLines(ws) : Promise.resolve([] as FlowFuturePlanLine[]),
      ]);

      return {
        bookings: scopeRows(
          bookings as unknown as Record<string, unknown>[],
          ctx.scope,
        ) as unknown as FlowBookingRow[],
        allocations: scopeRows(
          allocations as unknown as Record<string, unknown>[],
          ctx.scope,
        ) as unknown as FlowAllocationRow[],
        invoices: scopeRows(
          invoices as unknown as Record<string, unknown>[],
          ctx.scope,
        ) as unknown as FlowInvoiceRow[],
        insurances: scopeRows(
          insurances as unknown as Record<string, unknown>[],
          ctx.scope,
        ) as unknown as FlowInsuranceRow[],
        registrations: scopeRows(
          registrations as unknown as Record<string, unknown>[],
          ctx.scope,
        ) as unknown as FlowRegistrationRow[],
        units,
        invoicedUnitIds,
        futurePlans,
      };
    },
  });

  const data = useMemo<FlowOverviewResult | undefined>(() => {
    if (!ctx.masters || !rawQ.data) return undefined;
    const lookups = buildLookups(ctx.masters, rawQ.data.units);
    const dataset: OverviewDataset = {
      enquiries: needLeads ? (leadsQ.data ?? []) : [],
      ...rawQ.data,
      lookups,
      scope: ctx.scope,
      todayYmd,
    };
    return computeFlowOverview(dataset, effFilters);
  }, [ctx.masters, rawQ.data, needLeads, leadsQ.data, ctx.scope, todayYmd, effFilters]);

  return {
    data,
    leadMeta: leadsQ.meta as LeadDatasetMeta | null,
    refreshLeads: leadsQ.refreshNow,
    isLoading:
      !data && (rawQ.isLoading || (needLeads && !leadsQ.hasCachedData && leadsQ.isLoading)),
    isFetching: rawQ.isFetching || leadsQ.isFetching,
    isError: rawQ.isError || (needLeads && !leadsQ.hasCachedData && leadsQ.isError),
    error: rawQ.error ?? leadsQ.error,
    dataUpdatedAt: Math.max(rawQ.dataUpdatedAt, leadsQ.dataUpdatedAt),
    refetch: async () => {
      await Promise.all([rawQ.refetch(), needLeads ? leadsQ.refreshNow() : Promise.resolve()]);
    },
  };
}

/* ── 2. Lazy Lead Analytics (Reuses Shared Persistent Lead Cache + Reactive Date) ── */

export function useFlowLeadAnalytics(enabled: boolean, ctx: FlowQueryContext) {
  const effFilters = useMemo(
    () => effectiveFlowFilters(ctx.filters, ctx.scope),
    [ctx.filters, ctx.scope],
  );
  const todayYmd = useBusinessDate(ctx.timezone);

  // Hydrates full customer rows in session RAM only when the Lead drawer is opened (NEVER writes PII to disk!)
  const leadsQ = useLeadEnquiries(enabled && (ctx.enabled ?? true) ? ctx.wsId : undefined, {
    includePii: true,
  });

  const data = useMemo<LeadAnalyticsResult | undefined>(() => {
    if (!enabled || !ctx.masters || !leadsQ.data) return undefined;
    const lookups = buildLookups(ctx.masters, []);
    return computeLeadAnalytics(leadsQ.data, lookups, effFilters, {
      scope: ctx.scope,
      todayYmd,
    });
  }, [enabled, ctx.masters, leadsQ.data, effFilters, ctx.scope, todayYmd]);

  return {
    data,
    meta: leadsQ.meta as LeadDatasetMeta | null,
    refreshNow: leadsQ.refreshNow,
    isLoading: enabled && !data && leadsQ.isLoading,
    isFetching: leadsQ.isFetching,
    isRefreshing: leadsQ.isRefreshing,
    isError: leadsQ.isError && !data,
    error: leadsQ.error,
    refetch: leadsQ.refreshNow,
  };
}

/* ── 3. Lazy Stage Drill-Down Query (Fetched Only When User Clicks a Box) ─── */

export function useFlowStageDetail(stage: FlowStageKey | null, ctx: FlowQueryContext) {
  const effFilters = useMemo(
    () => effectiveFlowFilters(ctx.filters, ctx.scope),
    [ctx.filters, ctx.scope],
  );
  const todayYmd = useBusinessDate(ctx.timezone);

  // Fetch stage detail tables ONCE per workspace+stage+scope (NOT per filter change!)
  // Re-filtering runs synchronously in useMemo (<10ms, 0 extra Supabase calls).
  const rawDetailQ = useQuery<{
    enquiries: EnquiryRow[];
    bookings: FlowBookingRow[];
    allocations: FlowAllocationRow[];
    invoices: FlowInvoiceRow[];
    insurances: FlowInsuranceRow[];
    registrations: FlowRegistrationRow[];
    units: FlowVehicleUnitRow[];
    invoicedUnitIds: Set<string>;
    futurePlans: FlowFuturePlanLine[];
  }>({
    queryKey: [
      "flow-dash",
      "detail-raw",
      stage,
      ctx.wsId,
      ctx.scope?.level ?? "all",
      ctx.scope?.dealerId ?? "",
      ctx.scope?.branchId ?? "",
      ctx.scope?.employeeId ?? "",
    ],
    enabled: !!ctx.wsId && !!ctx.masters && !!stage && (ctx.enabled ?? true),
    staleTime: stage === "future_stock" ? 5 * 60_000 : 2 * 60_000,
    gcTime: 15 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const ws = ctx.wsId!;
      const st = stage!;

      // Fetch ONLY the tables required for the selected stage!
      const needPipeline = st === "booking" || st === "allocation" || st === "future_stock";
      const needUnits =
        st === "allocation" ||
        st === "invoice" ||
        st === "insurance" ||
        st === "registration" ||
        st === "full_fit" ||
        st === "total_stock" ||
        st === "in_transit";
      const needInvoicedIds =
        st === "allocation" || st === "full_fit" || st === "total_stock" || st === "in_transit";

      const [
        leadPayload,
        bookings,
        allocations,
        invoices,
        insurances,
        registrations,
        units,
        invoicedUnitIds,
        futurePlans,
      ] = await Promise.all([
        st === "lead"
          ? fetchSharedLeadEnquiries(ws, {
              userId: ctx.userId,
              scope: ctx.scope,
              includePii: true,
            })
          : Promise.resolve(null),
        st === "booking" || needPipeline
          ? fetchWorkspaceTable<FlowBookingRow>(
              ws,
              "sales_bookings",
              st === "booking"
                ? "id, number, booking_date, expected_delivery_date, customer_id, customer_name, customer_phone, lead_id, dealer_id, location_id, vehicle_variant_id, colour_id, vehicle_unit_id, status, notes, booked_by, booked_by_employee_id, created_at"
                : "id, number, booking_date, lead_id, customer_id, customer_phone, dealer_id, location_id, vehicle_variant_id, colour_id, vehicle_unit_id, status, booked_by, booked_by_employee_id",
            )
          : Promise.resolve([] as FlowBookingRow[]),
        st === "allocation" || st === "full_fit" || needPipeline
          ? fetchWorkspaceTable<FlowAllocationRow>(
              ws,
              "sales_allocations",
              st === "allocation"
                ? "id, number, allocation_date, booking_id, vehicle_unit_id, customer_id, customer_name, customer_phone, dealer_id, location_id, vehicle_model_id, vehicle_variant_id, colour_id, frame_number, engine_number, status, booked_by_employee_id, created_at"
                : st === "full_fit"
                  ? "id, allocation_date, booking_id, vehicle_unit_id, customer_name, frame_number, status, created_at"
                  : "id, booking_id, vehicle_unit_id, customer_id, customer_phone, status",
            )
          : Promise.resolve([] as FlowAllocationRow[]),
        st === "invoice" ||
        st === "insurance" ||
        st === "registration" ||
        st === "total_stock" ||
        needPipeline
          ? fetchWorkspaceTable<FlowInvoiceRow>(
              ws,
              "sales_invoices",
              st === "invoice" || st === "insurance" || st === "registration"
                ? "id, number, invoice_date, booking_id, allocation_id, customer_id, customer_name, customer_phone, dealer_id, location_id, vehicle_unit_id, purchase_type, financier, hypothecation, insurance_name, exe_name, booked_by_employee_id, status, created_at"
                : "id, invoice_date, booking_id, allocation_id, vehicle_unit_id, customer_id, customer_phone, status",
            )
          : Promise.resolve([] as FlowInvoiceRow[]),
        st === "insurance" || needPipeline
          ? fetchWorkspaceTable<FlowInsuranceRow>(
              ws,
              "sales_insurances",
              st === "insurance"
                ? "id, number, policy_number, insurance_date, cover_start_date, cover_end_date, agency_name, agent_name, premium_amount, policy_type, invoice_id, vehicle_unit_id, customer_id, customer_name, dealer_id, location_id, chassis_no, engine_no, booked_by_employee_id, status"
                : "id, invoice_id, customer_id, status",
            )
          : Promise.resolve([] as FlowInsuranceRow[]),
        st === "registration" || needPipeline
          ? fetchWorkspaceTable<FlowRegistrationRow>(
              ws,
              "sales_registrations",
              st === "registration"
                ? "id, number, registration_date, invoice_id, customer_id, customer_name, dealer_id, location_id, vehicle_unit_id, chassis_no, engine_no, temp_reg_no, permanent_reg_no, rto_office, status, booked_by_employee_id"
                : "id, invoice_id, customer_id, status",
            )
          : Promise.resolve([] as FlowRegistrationRow[]),
        needUnits
          ? fetchWorkspaceTable<FlowVehicleUnitRow>(
              ws,
              "vehicle_units",
              "id, dealer_id, location_id, vehicle_model_id, vehicle_variant_id, colour_id, frame_number, engine_number, model_name, model_variant, colour_name, vehicle_status, fitting_status, condition_status, manufacturing_date, mrn_date, dispatch_date, received_date, hmsi_load_ref, truck_number, transporter_name, customer_name, exe_employee_id, exe_name",
            )
          : Promise.resolve([] as FlowVehicleUnitRow[]),
        needInvoicedIds ? fetchInvoicedUnitIds(ws) : Promise.resolve(new Set<string>()),
        st === "future_stock"
          ? fetchFuturePlanLines(ws)
          : Promise.resolve([] as FlowFuturePlanLine[]),
      ]);

      return {
        enquiries: leadPayload?.rows ?? [],
        bookings: scopeRows(
          bookings as unknown as Record<string, unknown>[],
          ctx.scope,
        ) as unknown as FlowBookingRow[],
        allocations: scopeRows(
          allocations as unknown as Record<string, unknown>[],
          ctx.scope,
        ) as unknown as FlowAllocationRow[],
        invoices: scopeRows(
          invoices as unknown as Record<string, unknown>[],
          ctx.scope,
        ) as unknown as FlowInvoiceRow[],
        insurances: scopeRows(
          insurances as unknown as Record<string, unknown>[],
          ctx.scope,
        ) as unknown as FlowInsuranceRow[],
        registrations: scopeRows(
          registrations as unknown as Record<string, unknown>[],
          ctx.scope,
        ) as unknown as FlowRegistrationRow[],
        units,
        invoicedUnitIds,
        futurePlans,
      };
    },
  });

  const data = useMemo<StageDrilldownData | undefined>(() => {
    if (!stage || !ctx.masters || !rawDetailQ.data) return undefined;
    const lookups = buildLookups(ctx.masters, rawDetailQ.data.units);
    const dataset: OverviewDataset = {
      ...rawDetailQ.data,
      lookups,
      scope: ctx.scope,
      todayYmd,
    };
    return buildStageDrilldown(stage, dataset, effFilters);
  }, [stage, ctx.masters, rawDetailQ.data, ctx.scope, todayYmd, effFilters]);

  return {
    data,
    isLoading: !!stage && !data && rawDetailQ.isLoading,
    isFetching: rawDetailQ.isFetching,
    isError: rawDetailQ.isError && !data,
    error: rawDetailQ.error,
    refetch: rawDetailQ.refetch,
  };
}
