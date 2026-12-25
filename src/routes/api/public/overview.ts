import { createFileRoute } from "@tanstack/react-router";
import { getWorkspaceBySlug, pagedSelect, unwrap, type QueryFilter } from "@/services/database";
import { resolveRange, ymd } from "@/lib/dashboard";
import { currentBusinessDateYmd } from "@/lib/smart-cache";
import { isCancelledStatus, NOT_LIVE_INVOICE_STATUSES } from "@/lib/record-status";
import { computePipelineStages } from "@/lib/pipeline-stage";
import { isSold, unitBucket } from "@/lib/stock-fields";
import { isEnquiryOpen } from "@/lib/flow-lead-analytics";

export interface PublicOverviewResponse {
  ok: boolean;
  sales: number;
  bookings: number;
  activeLeads: number;
  overdueFollowUps: number;
  availableStock: number;
  updatedAt: string;
}

const DEFAULT_WORKSPACE_SLUG = "honda";

/**
 * Public aggregate Business Overview endpoint for the landing page.
 * Uses the server-side admin client to compute ONLY the four aggregate counts
 * for the Smart Honda workspace — never exposing PII, customer rows, or secrets.
 */
export const Route = createFileRoute("/api/public/overview")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { supabaseAdmin } = await import("@/services/database/server");

          const wsRes = await getWorkspaceBySlug<{
            id: string;
            slug: string;
            timezone: string | null;
            is_active: boolean;
          }>(DEFAULT_WORKSPACE_SLUG, {
            columns: "id, slug, timezone, is_active",
            client: supabaseAdmin,
          });

          const ws = wsRes.data;
          if (!ws || ws.is_active === false) {
            return Response.json(
              { ok: false, error: "Unavailable" },
              { status: 404, headers: { "Cache-Control": "no-store" } },
            );
          }

          const wsId = ws.id;
          const thisMonth = resolveRange("this_month");
          const fromYmd = ymd(thisMonth.from);
          const toYmd = ymd(thisMonth.to);
          const todayYmd = currentBusinessDateYmd(ws.timezone);

          const invMonthFilters: QueryFilter[] = [
            { op: "eq", column: "workspace_id", value: wsId },
            { op: "not", column: "status", notOp: "in", value: NOT_LIVE_INVOICE_STATUSES },
            { op: "gte", column: "invoice_date", value: fromYmd },
            { op: "lte", column: "invoice_date", value: toYmd },
          ];

          const [
            monthInvoices,
            allLiveInvoices,
            bookings,
            allocations,
            insurances,
            registrations,
            units,
            enquiries,
          ] = await Promise.all([
            pagedSelect<{ id: string }>({
              table: "sales_invoices",
              columns: "id",
              filters: invMonthFilters,
              orderBy: { column: "id", ascending: true },
              label: "public-overview-month-invoices",
              client: supabaseAdmin,
            }).then(unwrap),
            pagedSelect<{
              id: string;
              booking_id: string | null;
              allocation_id: string | null;
              vehicle_unit_id: string | null;
              customer_id: string | null;
              customer_phone: string | null;
              status: string | null;
            }>({
              table: "sales_invoices",
              columns:
                "id, booking_id, allocation_id, vehicle_unit_id, customer_id, customer_phone, status",
              filters: [{ op: "eq", column: "workspace_id", value: wsId }],
              orderBy: { column: "id", ascending: true },
              label: "public-overview-all-invoices",
              client: supabaseAdmin,
            }).then(unwrap),
            pagedSelect<{
              id: string;
              status: string | null;
              lead_id: string | null;
              customer_id: string | null;
              customer_phone: string | null;
            }>({
              table: "sales_bookings",
              columns: "id, status, lead_id, customer_id, customer_phone",
              filters: [{ op: "eq", column: "workspace_id", value: wsId }],
              orderBy: { column: "id", ascending: true },
              label: "public-overview-bookings",
              client: supabaseAdmin,
            }).then(unwrap),
            pagedSelect<{
              id: string;
              booking_id: string | null;
              vehicle_unit_id: string | null;
              customer_id: string | null;
              customer_phone: string | null;
              status: string | null;
            }>({
              table: "sales_allocations",
              columns: "id, booking_id, vehicle_unit_id, customer_id, customer_phone, status",
              filters: [{ op: "eq", column: "workspace_id", value: wsId }],
              orderBy: { column: "id", ascending: true },
              label: "public-overview-allocations",
              client: supabaseAdmin,
            }).then(unwrap),
            pagedSelect<{
              id: string;
              invoice_id: string | null;
              customer_id: string | null;
              status: string | null;
            }>({
              table: "sales_insurances",
              columns: "id, invoice_id, customer_id, status",
              filters: [{ op: "eq", column: "workspace_id", value: wsId }],
              orderBy: { column: "id", ascending: true },
              label: "public-overview-insurances",
              client: supabaseAdmin,
            }).then(unwrap),
            pagedSelect<{
              id: string;
              invoice_id: string | null;
              customer_id: string | null;
              status: string | null;
            }>({
              table: "sales_registrations",
              columns: "id, invoice_id, customer_id, status",
              filters: [{ op: "eq", column: "workspace_id", value: wsId }],
              orderBy: { column: "id", ascending: true },
              label: "public-overview-registrations",
              client: supabaseAdmin,
            }).then(unwrap),
            pagedSelect<{
              id: string;
              vehicle_status: string | null;
              booking_status: string | null;
            }>({
              table: "vehicle_units",
              columns: "id, vehicle_status, booking_status",
              filters: [{ op: "eq", column: "workspace_id", value: wsId }],
              orderBy: { column: "id", ascending: true },
              label: "public-overview-units",
              client: supabaseAdmin,
            }).then(unwrap),
            pagedSelect<{
              id: string;
              sales_cycle: string | null;
              next_follow_up_date: string | null;
            }>({
              table: "lead_enquiries",
              columns: "id, sales_cycle, next_follow_up_date",
              filters: [{ op: "eq", column: "workspace_id", value: wsId }],
              orderBy: { column: "id", ascending: true },
              label: "public-overview-enquiries",
              client: supabaseAdmin,
            }).then(unwrap),
          ]);

          // 1. Sales (total vehicles invoiced during current month)
          const sales = monthInvoices.length;

          // 2. Bookings (active bookings pending allocation — identical to fetchPendingBookings)
          const pipeline = computePipelineStages({
            leads: [],
            bookings,
            allocations,
            invoices: allLiveInvoices,
            insurances,
            registrations,
          });
          let pendingBookingsCount = 0;
          for (const b of bookings) {
            if (!isCancelledStatus(b.status) && pipeline.isCurrent(b.id)) {
              pendingBookingsCount++;
            }
          }

          // 3. Active Leads (open enquiries with scheduled follow-ups)
          let activeLeads = 0;
          let overdueFollowUps = 0;
          for (const e of enquiries) {
            if (!isEnquiryOpen(e)) continue;
            const nextDate = (e.next_follow_up_date ?? "").trim().slice(0, 10);
            if (!nextDate) continue;
            activeLeads++;
            if (nextDate < todayYmd) overdueFollowUps++;
          }

          // 4. Available Stock (identical to stockKpiQuery available count)
          const invoicedUnitIds = new Set<string>();
          for (const inv of allLiveInvoices) {
            if (isCancelledStatus(inv.status)) continue;
            if (inv.vehicle_unit_id) invoicedUnitIds.add(inv.vehicle_unit_id);
          }
          let availableStock = 0;
          for (const u of units) {
            if (isSold(u.vehicle_status) || invoicedUnitIds.has(u.id)) continue;
            const bucket = unitBucket(u);
            if (bucket === "out" || bucket === "transit") continue;
            availableStock++;
          }

          const payload: PublicOverviewResponse = {
            ok: true,
            sales,
            bookings: pendingBookingsCount,
            activeLeads,
            overdueFollowUps,
            availableStock,
            updatedAt: new Date().toISOString(),
          };

          return Response.json(payload, {
            status: 200,
            headers: {
              "Cache-Control": "public, max-age=15, stale-while-revalidate=15",
            },
          });
        } catch (err) {
          console.error("[/api/public/overview]", err);
          return Response.json(
            { ok: false, error: "Unavailable" },
            { status: 500, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
