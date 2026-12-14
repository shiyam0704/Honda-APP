import { queryOptions } from "@tanstack/react-query";
import { pagedSelect, selectByIds, selectMany, unwrap } from "@/services/database";
import { NOT_LIVE_INVOICE_STATUSES, NOT_LIVE_STATUSES } from "./record-status";
import type { DateRange } from "./dashboard";
import { ymd } from "./dashboard";

/**
 * Personal ("My Dashboard") data: every read is narrowed server-side to the
 * records the signed-in employee owns, so an executive never pulls company data.
 */

export interface MyLead {
  id: string; name: string; contact: string | null; created_at: string;
  stage: string | null; sales_cycle: string | null; follow_up_date: string | null;
  customer_id: string | null; vehicle_model_id: string | null; vehicle_variant_id: string | null;
  dealer_id: string | null; location_id: string | null;
}
export interface MyBooking {
  id: string; number: string | null; booking_date: string; customer_name: string;
  customer_phone: string | null; customer_id: string | null; lead_id: string | null; status: string | null;
}
export interface MyAllocation {
  id: string; number: string | null; allocation_date: string; customer_name: string;
  customer_phone: string | null; customer_id: string | null; booking_id: string | null;
  status: string | null; vehicle_model_id: string | null;
}
export interface MyInvoice {
  id: string; number: string | null; invoice_date: string; customer_name: string;
  customer_phone: string | null; customer_id: string | null; booking_id: string | null;
  allocation_id: string | null; status: string | null; vehicle_unit_id: string | null;
}
export interface MyInsurance {
  id: string; insurance_date: string; invoice_id: string | null; customer_id: string | null;
  customer_name: string; status: string | null;
}
export interface MyRegistration {
  id: string; registration_date: string; invoice_id: string | null; customer_id: string | null;
  customer_name: string; status: string | null;
}

export interface MyDashboardData {
  leads: MyLead[];
  bookings: MyBooking[];
  allocations: MyAllocation[];
  invoices: MyInvoice[];
  insurances: MyInsurance[];
  registrations: MyRegistration[];
  /** vehicle_unit_id -> model / variant label, for invoiced units. */
  unitModel: Record<string, { model: string; variant: string | null }>;
}

const day = ymd;

interface Args {
  wsId: string | undefined;
  employeeId: string | null | undefined;
  /** Widest window to fetch: current period start-of-previous-period → current end. */
  from: Date;
  to: Date;
}

export const myDashboardQuery = ({ wsId, employeeId, from, to }: Args) =>
  queryOptions({
    queryKey: ["my-dash", wsId, employeeId, day(from), day(to)],
    enabled: !!wsId && !!employeeId,
    staleTime: 60_000,
    queryFn: async (): Promise<MyDashboardData> => {
      const ws = wsId!;
      const emp = employeeId!;
      const f = day(from);
      const t = day(to);

      // NOTE: the API caps a response at 1000 rows — page through with pagedSelect.
      const owned = async <T,>(table: string, columns: string, dateCol: string, ownerCol: string) =>
        unwrap(
          await pagedSelect<T>({
            table,
            columns,
            filters: [
              { op: "eq", column: "workspace_id", value: ws },
              {
                op: "not",
                column: "status",
                notOp: "in",
                value: table === "sales_invoices" ? NOT_LIVE_INVOICE_STATUSES : NOT_LIVE_STATUSES,
              },
              { op: "eq", column: ownerCol, value: emp },
              { op: "gte", column: dateCol, value: dateCol === "created_at" ? from.toISOString() : f },
              { op: "lte", column: dateCol, value: dateCol === "created_at" ? to.toISOString() : `${t}T23:59:59.999Z` },
            ],
            orderBy: { column: "id", ascending: true },
            label: table,
          }),
        );

      const [leads, bookings, allocations, invoices, insurances, registrations] = await Promise.all([
        pagedSelect<MyLead>({
          table: "leads",
          columns: "id, name, contact, created_at, stage, sales_cycle, follow_up_date, customer_id, vehicle_model_id, vehicle_variant_id, dealer_id, location_id",
          filters: [
            { op: "eq", column: "workspace_id", value: ws },
            { op: "or", value: `executive_employee_id.eq.${emp},sales_team_employee_id.eq.${emp}` },
            { op: "gte", column: "created_at", value: from.toISOString() },
            { op: "lte", column: "created_at", value: to.toISOString() },
          ],
          orderBy: { column: "id", ascending: true },
          label: "leads",
        }).then(unwrap),
        owned<MyBooking>("sales_bookings", "id, number, booking_date, customer_name, customer_phone, customer_id, lead_id, status", "booking_date", "booked_by_employee_id"),
        owned<MyAllocation>("sales_allocations", "id, number, allocation_date, customer_name, customer_phone, customer_id, booking_id, status, vehicle_model_id", "allocation_date", "booked_by_employee_id"),
        owned<MyInvoice>("sales_invoices", "id, number, invoice_date, customer_name, customer_phone, customer_id, booking_id, allocation_id, status, vehicle_unit_id", "invoice_date", "booked_by_employee_id"),
        owned<MyInsurance>("sales_insurances", "id, insurance_date, invoice_id, customer_id, customer_name, status", "insurance_date", "booked_by_employee_id"),
        owned<MyRegistration>("sales_registrations", "id, registration_date, invoice_id, customer_id, customer_name, status", "registration_date", "booked_by_employee_id"),
      ]);

      const unitIds = Array.from(new Set(invoices.map((i) => i.vehicle_unit_id).filter(Boolean))) as string[];
      const unitModel: MyDashboardData["unitModel"] = {};
      if (unitIds.length) {
        const unitsRes = await selectByIds<{ id: string; model_name: string | null; model_variant: string | null }>({
          table: "vehicle_units",
          columns: "id, model_name, model_variant",
          column: "id",
          ids: unitIds,
          chunkSize: 500,
        });
        for (const u of unitsRes.data ?? []) {
          unitModel[u.id] = { model: u.model_name ?? "—", variant: u.model_variant };
        }
      }

      return { leads, bookings, allocations, invoices, insurances, registrations, unitModel };

    },
  });

/** Leads owned by the employee whose follow-up is due today or overdue. */
export const myFollowUpsQuery = ({ wsId, employeeId }: { wsId: string | undefined; employeeId: string | null | undefined }) =>
  queryOptions({
    queryKey: ["my-dash", "followups", wsId, employeeId],
    enabled: !!wsId && !!employeeId,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await selectMany<{
        id: string; name: string; contact: string | null; stage: string | null;
        sales_cycle: string | null; follow_up_date: string | null;
      }>({
        table: "leads",
        columns: "id, name, contact, stage, sales_cycle, follow_up_date",
        filters: [
          { op: "eq", column: "workspace_id", value: wsId! },
          { op: "or", value: `executive_employee_id.eq.${employeeId},sales_team_employee_id.eq.${employeeId}` },
          { op: "not", column: "follow_up_date", notOp: "is", value: null },
          { op: "lte", column: "follow_up_date", value: ymd(new Date()) },
        ],
        orderBy: { column: "follow_up_date", ascending: true },
        limit: 50,
      });
      const rows = res.data ?? [];
      return rows.filter((r) => {
        const s = `${r.stage ?? ""} ${r.sales_cycle ?? ""}`.toLowerCase();
        return !s.includes("lost") && !s.includes("converted") && !s.includes("invoiced");
      });
    },
  });

export function inRange(value: string | null | undefined, r: DateRange): boolean {
  if (!value) return false;
  const d = new Date(value.length <= 10 ? `${value}T00:00:00` : value);
  return d >= r.from && d <= r.to;
}

/* ------------------------------------------------------------------ *
 * Redesigned personal dashboard: action queue + peer standing
 * ------------------------------------------------------------------ */

/** Every open record the employee owns, regardless of date, for the action queue. */
export const myPendingQuery = ({ wsId, employeeId }: { wsId: string | undefined; employeeId: string | null | undefined }) =>
  queryOptions({
    queryKey: ["my-dash", "pending", wsId, employeeId],
    enabled: !!wsId && !!employeeId,
    staleTime: 60_000,
    queryFn: async (): Promise<Omit<MyDashboardData, "unitModel">> => {
      const ws = wsId!;
      const emp = employeeId!;
      const owned = async <T,>(table: string, columns: string, ownerCol: string) =>
        unwrap(
          await pagedSelect<T>({
            table,
            columns,
            filters: [
              { op: "eq", column: "workspace_id", value: ws },
              { op: "eq", column: ownerCol, value: emp },
            ],
            orderBy: { column: "id", ascending: true },
            label: table,
          }),
        );

      const [leads, bookings, allocations, invoices, insurances, registrations] = await Promise.all([
        pagedSelect<MyLead>({
          table: "leads",
          columns: "id, name, contact, created_at, stage, sales_cycle, follow_up_date, customer_id, vehicle_model_id, vehicle_variant_id, dealer_id, location_id",
          filters: [
            { op: "eq", column: "workspace_id", value: ws },
            { op: "or", value: `executive_employee_id.eq.${emp},sales_team_employee_id.eq.${emp}` },
          ],
          orderBy: { column: "id", ascending: true },
          label: "leads",
        }).then(unwrap),
        owned<MyBooking>("sales_bookings", "id, number, booking_date, customer_name, customer_phone, customer_id, lead_id, status", "booked_by_employee_id"),
        owned<MyAllocation>("sales_allocations", "id, number, allocation_date, customer_name, customer_phone, customer_id, booking_id, status, vehicle_model_id", "booked_by_employee_id"),
        owned<MyInvoice>("sales_invoices", "id, number, invoice_date, customer_name, customer_phone, customer_id, booking_id, allocation_id, status, vehicle_unit_id", "booked_by_employee_id"),
        owned<MyInsurance>("sales_insurances", "id, insurance_date, invoice_id, customer_id, customer_name, status", "booked_by_employee_id"),
        owned<MyRegistration>("sales_registrations", "id, registration_date, invoice_id, customer_id, customer_name, status", "booked_by_employee_id"),
      ]);

      return { leads, bookings, allocations, invoices, insurances, registrations };
    },
  });

export interface PeerInvoice {
  id: string;
  invoice_date: string;
  status: string | null;
  booked_by_employee_id: string | null;
}

/** Workspace invoices in the period, used to rank the executive against peers. */
export const peerInvoicesQuery = ({ wsId, from, to }: { wsId: string | undefined; from: Date; to: Date }) =>
  queryOptions({
    queryKey: ["my-dash", "peers", wsId, day(from), day(to)],
    enabled: !!wsId,
    staleTime: 60_000,
    queryFn: async (): Promise<PeerInvoice[]> =>
      unwrap(
        await pagedSelect<PeerInvoice>({
          table: "sales_invoices",
          columns: "id, invoice_date, status, booked_by_employee_id",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "not", column: "status", notOp: "in", value: NOT_LIVE_INVOICE_STATUSES },
            { op: "gte", column: "invoice_date", value: day(from) },
            { op: "lte", column: "invoice_date", value: day(to) },
          ],
          orderBy: { column: "id", ascending: true },
          label: "peer-invoices",
        }),
      ),
  });
