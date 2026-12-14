/**
 * Journey-based counting for the Sales Dashboard.
 *
 * A "journey" is one customer deal that walks
 * Lead -> Booking -> Allocation -> Invoice -> Insurance -> Registration.
 *
 * Two rules drive every number on the dashboard:
 *  1. A stage is counted on its own date (booking date, invoice date, ...).
 *  2. A journey counts at EVERY stage it has passed, not only the stage it
 *     currently sits at. When an earlier record is missing (common for
 *     imported historical data) the stage is implied and dated from the
 *     earliest later step that does exist.
 *
 * Records are matched into a journey through the explicit links stored on the
 * rows (booking.lead_id, allocation.booking_id, invoice.allocation_id /
 * booking_id, insurance.invoice_id, registration.invoice_id) and, where a link
 * is missing, on the customer (customer_id, else normalised mobile number).
 */
import { isCancelledStatus } from "@/lib/record-status";

import { differenceInCalendarDays, parseISO } from "date-fns";
import { PIPELINE_STAGES, STAGE_LABEL, type StageKey } from "@/lib/pipeline-stage";

export type { StageKey };
export { PIPELINE_STAGES, STAGE_LABEL };

const STAGE_INDEX: Record<StageKey, number> = {
  lead: 0,
  booking: 1,
  allocation: 2,
  invoice: 3,
  insurance: 4,
  registration: 5,
};

export const stageIndex = (s: StageKey) => STAGE_INDEX[s];

export const dayKey = (s: string | null | undefined) => (s ? s.slice(0, 10) : null);

export function gapDays(a: string | null | undefined, b: string | null | undefined) {
  const x = dayKey(a),
    y = dayKey(b);
  if (!x || !y) return null;
  const d = differenceInCalendarDays(parseISO(y), parseISO(x));
  return d >= 0 ? d : null;
}

export function avgDays(list: (number | null)[]) {
  const v = list.filter((n): n is number => n != null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0;
}

function normPhone(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const digits = v.replace(/\D/g, "");
  if (digits.length < 6) return null;
  return digits.slice(-10);
}

/** One shared cancelled/void test for the whole app. */
const isCancelled = isCancelledStatus;

/* ── input shapes (only what the counting needs) ───────────────────────── */

export interface JLead {
  id: string;
  created_at?: string | null;
  customer_id?: string | null;
  contact?: string | null;
  stage?: string | null;
  sales_cycle?: string | null;
}
export interface JBooking {
  id: string;
  booking_date?: string | null;
  lead_id?: string | null;
  customer_id?: string | null;
  customer_phone?: string | null;
  status?: string | null;
}
export interface JAllocation {
  id: string;
  allocation_date?: string | null;
  booking_id?: string | null;
  customer_id?: string | null;
  customer_phone?: string | null;
  status?: string | null;
}
export interface JInvoice {
  id: string;
  invoice_date?: string | null;
  booking_id?: string | null;
  allocation_id?: string | null;
  customer_id?: string | null;
  customer_phone?: string | null;
  status?: string | null;
}
export interface JInsurance {
  id: string;
  insurance_date?: string | null;
  invoice_id?: string | null;
  customer_id?: string | null;
  status?: string | null;
}
export interface JRegistration {
  id: string;
  registration_date?: string | null;
  invoice_id?: string | null;
  customer_id?: string | null;
  status?: string | null;
}

export interface JourneyInput {
  leads: JLead[];
  bookings: JBooking[];
  allocations: JAllocation[];
  invoices: JInvoice[];
  insurances: JInsurance[];
  registrations: JRegistration[];
}

export interface JourneyStep {
  id: string;
  date: string | null;
}

export interface Journey {
  key: string;
  /** real records present on this journey, by stage */
  steps: Partial<Record<StageKey, JourneyStep>>;
  /** date used when counting each stage — real date, or implied from a later step */
  dates: Partial<Record<StageKey, string | null>>;
  /** highest stage index the journey reached */
  reached: number;
}

export interface Journeys {
  list: Journey[];
  /** record id -> its journey */
  byRecord: Map<string, Journey>;
}

type Entry = { id: string; stage: StageKey; date: string | null; keys: string[] };

function customerKeys(customerId?: string | null, phone?: string | null): string[] {
  const keys: string[] = [];
  if (customerId) keys.push(`c:${customerId}`);
  const p = normPhone(phone);
  if (p) keys.push(`p:${p}`);
  return keys;
}

export function buildJourneys(input: JourneyInput): Journeys {
  const entries: Entry[] = [];

  for (const l of input.leads) {
    entries.push({
      id: l.id,
      stage: "lead",
      date: l.created_at ?? null,
      keys: [`l:${l.id}`, ...customerKeys(l.customer_id, l.contact)],
    });
  }
  for (const b of input.bookings) {
    if (isCancelled(b.status)) continue;
    entries.push({
      id: b.id,
      stage: "booking",
      date: b.booking_date ?? null,
      keys: [
        `b:${b.id}`,
        ...(b.lead_id ? [`l:${b.lead_id}`] : []),
        ...customerKeys(b.customer_id, b.customer_phone),
      ],
    });
  }
  for (const a of input.allocations) {
    if (isCancelled(a.status)) continue;
    entries.push({
      id: a.id,
      stage: "allocation",
      date: a.allocation_date ?? null,
      keys: [
        `a:${a.id}`,
        ...(a.booking_id ? [`b:${a.booking_id}`] : []),
        ...customerKeys(a.customer_id, a.customer_phone),
      ],
    });
  }
  for (const i of input.invoices) {
    if (isCancelled(i.status)) continue;
    entries.push({
      id: i.id,
      stage: "invoice",
      date: i.invoice_date ?? null,
      keys: [
        `i:${i.id}`,
        ...(i.allocation_id ? [`a:${i.allocation_id}`] : []),
        ...(i.booking_id ? [`b:${i.booking_id}`] : []),
        ...customerKeys(i.customer_id, i.customer_phone),
      ],
    });
  }
  for (const n of input.insurances) {
    if (isCancelled(n.status)) continue;
    entries.push({
      id: n.id,
      stage: "insurance",
      date: n.insurance_date ?? null,
      keys: [
        `n:${n.id}`,
        ...(n.invoice_id ? [`i:${n.invoice_id}`] : []),
        ...customerKeys(n.customer_id, null),
      ],
    });
  }
  for (const r of input.registrations) {
    if (isCancelled(r.status)) continue;
    entries.push({
      id: r.id,
      stage: "registration",
      date: r.registration_date ?? null,
      keys: [
        `r:${r.id}`,
        ...(r.invoice_id ? [`i:${r.invoice_id}`] : []),
        ...customerKeys(r.customer_id, null),
      ],
    });
  }

  // Union-find over the keys so linked records collapse into one journey.
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let root = parent.get(k);
    if (root === undefined) {
      parent.set(k, k);
      return k;
    }
    if (root !== k) {
      root = find(root);
      parent.set(k, root);
    }
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a),
      rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  for (const e of entries) {
    for (const k of e.keys) find(k);
    for (let i = 1; i < e.keys.length; i++) union(e.keys[0], e.keys[i]);
  }

  const byRoot = new Map<string, Journey>();
  const byRecord = new Map<string, Journey>();

  for (const e of entries) {
    const root = find(e.keys[0]);
    let j = byRoot.get(root);
    if (!j) {
      j = { key: root, steps: {}, dates: {}, reached: -1 };
      byRoot.set(root, j);
    }
    const existing = j.steps[e.stage];
    // keep the earliest dated record for a stage
    if (!existing || (e.date && (!existing.date || e.date < existing.date))) {
      j.steps[e.stage] = { id: e.id, date: e.date };
    }
    j.reached = Math.max(j.reached, STAGE_INDEX[e.stage]);
    byRecord.set(e.id, j);
  }

  // Fill implied stage dates: walk backwards, an implied stage inherits the
  // date of the earliest later step that exists.
  for (const j of byRoot.values()) {
    let carry: string | null = null;
    for (let i = PIPELINE_STAGES.length - 1; i >= 0; i--) {
      const stage = PIPELINE_STAGES[i];
      const step = j.steps[stage];
      if (step) {
        j.dates[stage] = step.date;
        if (step.date) carry = step.date;
      } else if (i <= j.reached) {
        j.dates[stage] = carry;
      }
    }
  }

  return { list: Array.from(byRoot.values()), byRecord };
}

export type InRange = (date: string | null | undefined) => boolean;

/** Journeys that had passed `stage`, dated on that stage, inside the range. */
export function stageCount(journeys: Journey[], stage: StageKey, inRange: InRange): number {
  const idx = STAGE_INDEX[stage];
  let n = 0;
  for (const j of journeys) {
    if (j.reached < idx) continue;
    if (inRange(j.dates[stage])) n++;
  }
  return n;
}

/** Journeys sitting exactly at `stage` (nothing later happened yet). */
export function openAtStage(journeys: Journey[], stage: StageKey): Journey[] {
  const idx = STAGE_INDEX[stage];
  return journeys.filter((j) => j.reached === idx);
}

export const AGE_BUCKETS = ["0-7 days", "8-15 days", "16-30 days", "30+ days"] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number];

export function ageBucket(days: number): AgeBucket {
  if (days <= 7) return "0-7 days";
  if (days <= 15) return "8-15 days";
  if (days <= 30) return "16-30 days";
  return "30+ days";
}

export const AGE_BUCKET_COLORS: Record<AgeBucket, string> = {
  "0-7 days": "var(--chart-7)",
  "8-15 days": "var(--chart-6)",
  "16-30 days": "var(--chart-3)",
  "30+ days": "var(--chart-4)",
};
