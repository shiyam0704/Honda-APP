/**
 * One customer = one stage.
 *
 * A deal moves Lead -> Booking -> Allocation -> Invoice -> Registration.
 * A record only "counts" at a stage while nothing downstream exists for the
 * same deal. Deals are matched on the explicit links stored on the rows
 * (booking.lead_id, allocation.booking_id, invoice.allocation_id/booking_id,
 * registration.invoice_id) and, where a link is missing, on the customer
 * (customer_id, else normalised mobile number).
 */
import { isCancelledStatus } from "@/lib/record-status";

export const PIPELINE_STAGES = ["lead", "booking", "allocation", "invoice", "insurance", "registration"] as const;
export type StageKey = (typeof PIPELINE_STAGES)[number];

export const STAGE_LABEL: Record<StageKey, string> = {
  lead: "Lead",
  booking: "Booked",
  allocation: "Allocated",
  invoice: "Invoiced",
  insurance: "Insured",
  registration: "Registered",
};

const STAGE_INDEX: Record<StageKey, number> = {
  lead: 0,
  booking: 1,
  allocation: 2,
  invoice: 3,
  insurance: 4,
  registration: 5,
};

export interface PipelineLead {
  id: string;
  customer_id?: string | null;
  contact?: string | null;
  sales_cycle?: string | null;
  stage?: string | null;
}
export interface PipelineBooking {
  id: string;
  lead_id?: string | null;
  vehicle_unit_id?: string | null;
  customer_id?: string | null;
  customer_phone?: string | null;
  status?: string | null;
}
export interface PipelineAllocation {
  id: string;
  booking_id?: string | null;
  vehicle_unit_id?: string | null;
  customer_id?: string | null;
  customer_phone?: string | null;
  status?: string | null;
}
export interface PipelineInvoice {
  id: string;
  booking_id?: string | null;
  vehicle_unit_id?: string | null;
  allocation_id?: string | null;
  customer_id?: string | null;
  customer_phone?: string | null;
  status?: string | null;
}
export interface PipelineInsurance {
  id: string;
  invoice_id?: string | null;
  customer_id?: string | null;
  status?: string | null;
}
export interface PipelineRegistration {
  id: string;
  invoice_id?: string | null;
  customer_id?: string | null;
  status?: string | null;
}

export interface PipelineInput {
  leads: PipelineLead[];
  bookings: PipelineBooking[];
  allocations: PipelineAllocation[];
  invoices: PipelineInvoice[];
  insurances?: PipelineInsurance[];
  registrations: PipelineRegistration[];
}

export interface PipelineStages {
  /** record id -> the later stage that took the deal over. */
  movedTo: Map<string, StageKey>;
  /** true when the record is still the current step of its deal. */
  isCurrent: (id: string) => boolean;
  /** the exact stage the deal moved on to, or null when the record is current. */
  movedStage: (id: string) => StageKey | null;
  /** label such as "Invoiced", or null when the record is current. */
  movedLabel: (id: string) => string | null;
  /** stable key identifying the customer/deal behind a record id. */
  dealKey: (id: string) => string;
}


function normPhone(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const digits = v.replace(/\D/g, "");
  if (digits.length < 6) return null;
  return digits.slice(-10);
}

function customerKeys(customerId?: string | null, phone?: string | null): string[] {
  const keys: string[] = [];
  if (customerId) keys.push(`c:${customerId}`);
  const p = normPhone(phone);
  if (p) keys.push(`p:${p}`);
  return keys;
}

/** One shared cancelled/void test for the whole app. */
const isCancelled = isCancelledStatus;

type Entry = { id: string; stage: StageKey; keys: string[]; active: boolean };

export function computePipelineStages(input: PipelineInput): PipelineStages {
  const entries: Entry[] = [];

  for (const l of input.leads) {
    const cycle = (l.sales_cycle ?? "").toLowerCase();
    entries.push({
      id: l.id,
      stage: "lead",
      keys: [`l:${l.id}`, ...customerKeys(l.customer_id, l.contact)],
      active: cycle !== "lost" && (l.stage ?? "").toLowerCase() !== "lost",
    });
  }
  for (const b of input.bookings) {
    entries.push({
      id: b.id,
      stage: "booking",
      keys: [
        `b:${b.id}`,
        ...(b.lead_id ? [`l:${b.lead_id}`] : []),
        ...(b.vehicle_unit_id ? [`u:${b.vehicle_unit_id}`] : []),
        ...customerKeys(b.customer_id, b.customer_phone),
      ],
      active: !isCancelled(b.status),
    });
  }
  for (const a of input.allocations) {
    entries.push({
      id: a.id,
      stage: "allocation",
      keys: [
        `a:${a.id}`,
        ...(a.booking_id ? [`b:${a.booking_id}`] : []),
        ...(a.vehicle_unit_id ? [`u:${a.vehicle_unit_id}`] : []),
        ...customerKeys(a.customer_id, a.customer_phone),
      ],
      active: !isCancelled(a.status),
    });
  }
  for (const i of input.invoices) {
    entries.push({
      id: i.id,
      stage: "invoice",
      keys: [
        `i:${i.id}`,
        ...(i.allocation_id ? [`a:${i.allocation_id}`] : []),
        ...(i.vehicle_unit_id ? [`u:${i.vehicle_unit_id}`] : []),
        ...(i.booking_id ? [`b:${i.booking_id}`] : []),
        ...customerKeys(i.customer_id, i.customer_phone),
      ],
      active: !isCancelled(i.status),
    });
  }
  for (const n of input.insurances ?? []) {
    entries.push({
      id: n.id,
      stage: "insurance",
      keys: [`n:${n.id}`, ...(n.invoice_id ? [`i:${n.invoice_id}`] : []), ...customerKeys(n.customer_id, null)],
      active: !isCancelled(n.status),
    });
  }
  for (const r of input.registrations) {
    entries.push({
      id: r.id,
      stage: "registration",
      keys: [`r:${r.id}`, ...(r.invoice_id ? [`i:${r.invoice_id}`] : []), ...customerKeys(r.customer_id, null)],
      active: !isCancelled(r.status),
    });
  }

  // Highest stage seen for each deal key (active records only).
  // Repeat buyers: a record that carries an explicit upstream link (booking,
  // allocation, unit, invoice) only advances its own linked deal — it never
  // pushes other bookings of the same customer/mobile forward. Customer /
  // mobile matching is only a fallback for legacy rows with no links.
  const isLinked = (e: Entry) =>
    e.stage !== "lead" &&
    e.keys.some((k) => /^[lbaiu]:/.test(k) && !k.startsWith(`${k[0]}:${e.id}`));
  const maxStage = new Map<string, number>();
  for (const e of entries) {
    if (!e.active) continue;
    const idx = STAGE_INDEX[e.stage];
    const linked = isLinked(e);
    for (const k of e.keys) {
      if (linked && (k.startsWith("c:") || k.startsWith("p:"))) continue;
      if ((maxStage.get(k) ?? -1) < idx) maxStage.set(k, idx);
    }
  }
  // Carry the furthest stage back along explicit links (invoice -> allocation
  // -> booking -> lead) without spreading over shared customer/mobile keys.
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    for (const e of entries) {
      if (!e.active) continue;
      const linkKeys = e.keys.filter((k) => !k.startsWith("c:") && !k.startsWith("p:"));
      let best = -1;
      for (const k of linkKeys) best = Math.max(best, maxStage.get(k) ?? -1);
      for (const k of linkKeys) {
        if ((maxStage.get(k) ?? -1) < best) {
          maxStage.set(k, best);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }


  const movedTo = new Map<string, StageKey>();
  for (const e of entries) {
    const own = STAGE_INDEX[e.stage];
    let best = own;
    for (const k of e.keys) {
      const m = maxStage.get(k) ?? -1;
      if (m > best) best = m;
    }
    if (best > own) movedTo.set(e.id, PIPELINE_STAGES[best]);
  }

  // One key per record that identifies the customer behind it, so counts can
  // be de-duplicated across stages.
  const dealKeyById = new Map<string, string>();
  for (const e of entries) {
    const customerKey = e.keys.find((k) => k.startsWith("c:")) ?? e.keys.find((k) => k.startsWith("p:"));
    dealKeyById.set(e.id, customerKey ?? `id:${e.id}`);
  }

  return {
    movedTo,
    isCurrent: (id: string) => !movedTo.has(id),
    movedStage: (id: string) => movedTo.get(id) ?? null,
    movedLabel: (id: string) => {
      const s = movedTo.get(id);
      return s ? STAGE_LABEL[s] : null;
    },

    dealKey: (id: string) => dealKeyById.get(id) ?? `id:${id}`,
  };
}
