import type { RangePreset } from "@/lib/dashboard";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";

/** Preset buttons offered on the lead reports (this month is the default). */
export const LEAD_PRESETS: RangePreset[] = [
  "today",
  "yesterday",
  "this_week",
  "last_week",
  "this_month",
  "last_month",
  "all",
];

export type StageKey = "enquiry" | "quotation" | "booking" | "invoiced" | "lost";

export const STAGE_KEYS: StageKey[] = ["enquiry", "quotation", "booking", "invoiced", "lost"];

export const STAGE_LABELS: Record<StageKey, string> = {
  enquiry: "Enquiry",
  quotation: "Quotation",
  booking: "Booked",
  invoiced: "Invoiced",
  lost: "Lost",
};

/** Current (mutually exclusive) stage of an imported enquiry. */
export function stageOf(r: EnquiryRow): StageKey {
  const c = (r.sales_cycle ?? "enquiry").toLowerCase();
  if (c === "lost") return "lost";
  if (c === "invoiced") return "invoiced";
  if (c === "booking" || c === "booked") return "booking";
  if (c === "quotation") return "quotation";
  return "enquiry";
}

export interface ExecStats {
  name: string;
  leads: number;
  enquiry: number;
  quotation: number;
  booking: number;
  invoiced: number;
  lost: number;
  followUps: number;
  followUpCount: number;
  overdue: number;
}

/** Per-executive current-stage counts plus follow-up discipline. */
export function execStats(rows: EnquiryRow[]): ExecStats[] {
  const map = new Map<string, ExecStats>();
  const now = new Date();
  for (const r of rows) {
    const name = r.dse_name?.trim() || "Unassigned";
    const e =
      map.get(name) ??
      {
        name, leads: 0, enquiry: 0, quotation: 0, booking: 0, invoiced: 0, lost: 0,
        followUps: 0, followUpCount: 0, overdue: 0,
      };
    e.leads++;
    e[stageOf(r)]++;
    if (r.follow_up_count != null) {
      e.followUps++;
      e.followUpCount += r.follow_up_count;
    }
    if (r.next_follow_up_date && new Date(r.next_follow_up_date) < now) e.overdue++;
    map.set(name, e);
  }
  return [...map.values()].sort((a, b) => b.leads - a.leads);
}

export const convPct = (e: ExecStats) => (e.leads ? (e.invoiced / e.leads) * 100 : 0);
export const lossPct = (e: ExecStats) => (e.leads ? (e.lost / e.leads) * 100 : 0);
export const avgFup = (e: ExecStats) => (e.followUps ? e.followUpCount / e.followUps : 0);
/** Share of an executive's open (enquiry-stage) work that is overdue. */
export const overduePct = (e: ExecStats) => (e.enquiry ? (e.overdue / e.enquiry) * 100 : 0);

/** Minimum enquiries before an executive can win a "top performer" card. */
export const TOP_MIN_LEADS = 5;

export interface TopPerformer {
  key: string;
  label: string;
  name: string | null;
  value: string;
  basis: string;
}

/** Best-in-range executive per metric; null winner when nobody clears the minimum. */
export function topPerformers(stats: ExecStats[]): TopPerformer[] {
  const pool = stats.filter((e) => e.leads >= TOP_MIN_LEADS);
  const best = (score: (e: ExecStats) => number, highest = true) =>
    pool.reduce<ExecStats | null>((acc, e) => {
      if (!acc) return e;
      return highest ? (score(e) > score(acc) ? e : acc) : score(e) < score(acc) ? e : acc;
    }, null);

  const card = (
    key: string,
    label: string,
    e: ExecStats | null,
    value: (e: ExecStats) => string,
    basis: (e: ExecStats) => string,
  ): TopPerformer => ({
    key,
    label,
    name: e?.name ?? null,
    value: e ? value(e) : "—",
    basis: e ? basis(e) : `Needs ${TOP_MIN_LEADS}+ enquiries`,
  });

  const pct = (n: number) => `${n.toFixed(1)}%`;

  return [
    card("leads", "Most enquiries", best((e) => e.leads), (e) => String(e.leads), (e) => `${e.invoiced} invoiced`),
    card("invoiced", "Most invoiced", best((e) => e.invoiced), (e) => String(e.invoiced), (e) => `of ${e.leads} enquiries`),
    card("conv", "Best conversion", best(convPct), (e) => pct(convPct(e)), (e) => `${e.invoiced} of ${e.leads} invoiced`),
    card("loss", "Lowest loss rate", best(lossPct, false), (e) => pct(lossPct(e)), (e) => `${e.lost} lost of ${e.leads}`),
    card("fup", "Most follow-ups", best(avgFup), (e) => avgFup(e).toFixed(1), (e) => `avg on ${e.followUps} enquiries`),
    card("discipline", "Best discipline", best(overduePct, false), (e) => pct(overduePct(e)), (e) => `${e.overdue} overdue of ${e.enquiry} open`),
  ];
}

