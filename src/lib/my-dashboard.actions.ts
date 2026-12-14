/**
 * "What needs action today" for one executive.
 *
 * Every bucket is derived from the one-customer-one-stage pipeline, so a deal
 * that has already moved on never shows up as pending, and a deal appears in
 * exactly one bucket.
 */
import { differenceInDays, parseISO } from "date-fns";
import { computePipelineStages } from "@/lib/pipeline-stage";
import type {
  MyAllocation, MyBooking, MyInsurance, MyInvoice, MyLead, MyRegistration,
} from "@/lib/my-dashboard.queries";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";
import { ymd } from "@/lib/dashboard";

export interface ActionItem {
  id: string;
  customer: string;
  detail: string;
  /** ISO date the pending record was created at its stage. */
  date: string | null;
  ageDays: number | null;
  phone: string | null;
}

export interface ActionBucket {
  key: string;
  label: string;
  /** Short hint shown under the bucket title. */
  hint: string;
  items: ActionItem[];
}

export interface ActionInput {
  leads: MyLead[];
  bookings: MyBooking[];
  allocations: MyAllocation[];
  invoices: MyInvoice[];
  insurances: MyInsurance[];
  registrations: MyRegistration[];
  /** Imported lead-app enquiries credited to this executive. */
  enquiries: EnquiryRow[];
}

const dayOf = (v: string | null | undefined): string | null => (v ? v.slice(0, 10) : null);

function age(v: string | null | undefined): number | null {
  const d = dayOf(v);
  if (!d) return null;
  const days = differenceInDays(new Date(), parseISO(d));
  return Number.isFinite(days) ? Math.max(0, days) : null;
}

const isCancelled = (s: string | null | undefined) => {
  const v = (s ?? "").toLowerCase();
  return v === "cancelled" || v === "canceled" || v === "void";
};

const byAgeDesc = (a: ActionItem, b: ActionItem) => (b.ageDays ?? -1) - (a.ageDays ?? -1);

export function buildActionQueue(input: ActionInput): ActionBucket[] {
  const stages = computePipelineStages({
    leads: input.leads,
    bookings: input.bookings,
    allocations: input.allocations,
    invoices: input.invoices,
    insurances: input.insurances,
    registrations: input.registrations,
  });

  const today = ymd(new Date());

  const followUp: ActionItem[] = input.leads
    .filter((l) => {
      const s = `${l.stage ?? ""} ${l.sales_cycle ?? ""}`.toLowerCase();
      if (s.includes("lost") || s.includes("converted") || s.includes("invoiced")) return false;
      if (!stages.isCurrent(l.id)) return false;
      return !!l.follow_up_date && dayOf(l.follow_up_date)! <= today;
    })
    .map((l) => ({
      id: l.id,
      customer: l.name,
      detail: l.stage ?? "Lead",
      date: dayOf(l.follow_up_date),
      ageDays: age(l.follow_up_date),
      phone: l.contact,
    }))
    .sort(byAgeDesc);

  const untouched: ActionItem[] = input.enquiries
    .filter((e) => {
      const cycle = (e.sales_cycle ?? "enquiry").toLowerCase();
      if (cycle === "invoiced" || cycle === "lost") return false;
      const last = age(e.last_follow_up_date);
      return last == null || last > 7;
    })
    .map((e) => ({
      id: e.id,
      customer: e.customer_name ?? e.enquiry_no,
      detail: [e.model_name, `${e.follow_up_count ?? 0} follow-ups`].filter(Boolean).join(" · "),
      date: dayOf(e.last_follow_up_date ?? e.enquiry_date),
      ageDays: age(e.last_follow_up_date ?? e.enquiry_date),
      phone: e.mobile,
    }))
    .sort(byAgeDesc);

  const current = <T extends { id: string; status?: string | null }>(rows: T[]) =>
    rows.filter((r) => !isCancelled(r.status) && stages.isCurrent(r.id));

  const bookings: ActionItem[] = current(input.bookings)
    .map((b) => ({
      id: b.id,
      customer: b.customer_name,
      detail: b.number ?? "Booking",
      date: dayOf(b.booking_date),
      ageDays: age(b.booking_date),
      phone: b.customer_phone,
    }))
    .sort(byAgeDesc);

  const allocations: ActionItem[] = current(input.allocations)
    .map((a) => ({
      id: a.id,
      customer: a.customer_name,
      detail: a.number ?? "Allocation",
      date: dayOf(a.allocation_date),
      ageDays: age(a.allocation_date),
      phone: a.customer_phone,
    }))
    .sort(byAgeDesc);

  const invoices: ActionItem[] = current(input.invoices)
    .map((i) => ({
      id: i.id,
      customer: i.customer_name,
      detail: i.number ?? "Invoice",
      date: dayOf(i.invoice_date),
      ageDays: age(i.invoice_date),
      phone: i.customer_phone,
    }))
    .sort(byAgeDesc);

  const insurances: ActionItem[] = current(input.insurances)
    .map((n) => ({
      id: n.id,
      customer: n.customer_name,
      detail: "Insured",
      date: dayOf(n.insurance_date),
      ageDays: age(n.insurance_date),
      phone: null,
    }))
    .sort(byAgeDesc);

  return [
    { key: "follow_up", label: "Follow-up due", hint: "My app leads due today or overdue", items: followUp },
    { key: "untouched", label: "Untouched 7+ days", hint: "Open lead-app enquiries with no recent follow-up", items: untouched },
    { key: "booking", label: "Booking → allocation", hint: "Booked, no unit allocated yet", items: bookings },
    { key: "allocation", label: "Allocation → invoice", hint: "Unit allocated, invoice pending", items: allocations },
    { key: "invoice", label: "Invoice → insurance", hint: "Invoiced, insurance pending", items: invoices },
    { key: "insurance", label: "Insurance → registration", hint: "Insured, registration pending", items: insurances },
  ];
}
