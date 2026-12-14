import { differenceInCalendarDays, differenceInDays, parseISO, subDays, format } from "date-fns";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";
import { stageOf } from "@/lib/lead-report";

/** Same-length window immediately before [from, to] (yyyy-MM-dd). */
export function previousRange(from: string, to: string): { from: string; to: string } {
  const f = parseISO(from);
  const t = parseISO(to);
  const days = differenceInCalendarDays(t, f) + 1;
  const pTo = subDays(f, 1);
  const pFrom = subDays(f, days);
  return { from: format(pFrom, "yyyy-MM-dd"), to: format(pTo, "yyyy-MM-dd") };
}

export interface LeadMetrics {
  enquiries: number;
  open: number;
  booked: number;
  invoiced: number;
  lost: number;
  bookingRate: number | null;
  conversion: number | null;
  lossRate: number | null;
  avgFup: number | null;
  coverage: number | null;
  overdue: number;
  enqToBooking: number | null;
  bookingToInvoice: number | null;
}

const pct = (n: number, d: number) => (d ? (n / d) * 100 : null);

export function leadMetrics(rows: EnquiryRow[]): LeadMetrics {
  let open = 0, booked = 0, invoiced = 0, lost = 0, fupTotal = 0, covered = 0, overdue = 0;
  let e2b = 0, e2bN = 0, b2i = 0, b2iN = 0;
  const now = new Date();
  for (const r of rows) {
    const s = stageOf(r);
    if (s === "lost") lost++;
    else {
      if (s === "enquiry" || s === "quotation") open++;
      if (s === "booking" || s === "invoiced") booked++;
      if (s === "invoiced") invoiced++;
    }
    const n = Math.max(0, r.follow_up_count ?? 0);
    fupTotal += n;
    if (n > 0) covered++;
    if (r.next_follow_up_date && new Date(r.next_follow_up_date) < now && s === "enquiry") overdue++;
    if ((s === "booking" || s === "invoiced") && r.enquiry_date && r.booking_date) {
      const d = differenceInDays(parseISO(r.booking_date), parseISO(r.enquiry_date));
      if (d >= 0) { e2b += d; e2bN++; }
    }
    if (s === "invoiced" && r.booking_date && r.invoiced_date) {
      const d = differenceInDays(parseISO(r.invoiced_date), parseISO(r.booking_date));
      if (d >= 0) { b2i += d; b2iN++; }
    }
  }
  const total = rows.length;
  return {
    enquiries: total, open, booked, invoiced, lost,
    bookingRate: pct(booked, total),
    conversion: pct(invoiced, total),
    lossRate: pct(lost, total),
    avgFup: total ? fupTotal / total : null,
    coverage: pct(covered, total),
    overdue,
    enqToBooking: e2bN ? e2b / e2bN : null,
    bookingToInvoice: b2iN ? b2i / b2iN : null,
  };
}

export const isCancelled = (status: string | null | undefined) => /cancel|void/i.test(status ?? "");
