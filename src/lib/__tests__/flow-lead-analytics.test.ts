import { describe, expect, it } from "vitest";
import { resolveRange, ymd } from "@/lib/dashboard";
import { DEFAULT_PRESETS } from "@/components/dashboard/DateRangeToolbar";
import { LEAD_PRESETS } from "@/lib/lead-report";
import {
  FUP_BUCKETS,
  computeLeadAnalytics,
  filterLeadDrillRecords,
  followUpBucketOf,
  normalizedFollowUpCount,
} from "@/lib/flow-lead-analytics";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";
import type { FlowFilters, FlowLookups } from "@/lib/flow-dashboard";

function makeLookups(): FlowLookups {
  return {
    locationsById: new Map([
      ["d1", { id: "d1", name: "Akshara Honda", code: "AKH", kind: "dealer", parent_id: null }],
      ["b1", { id: "b1", name: "Main Branch", code: "MAIN", kind: "branch", parent_id: "d1" }],
      ["b2", { id: "b2", name: "East Branch", code: "EAST", kind: "branch", parent_id: "d1" }],
    ]),
    employeesById: new Map([
      ["e1", { id: "e1", name: "Arun Kumar", dealer_id: "d1", location_id: "b1" }],
      ["e2", { id: "e2", name: "Priya S", dealer_id: "d1", location_id: "b2" }],
    ]),
    empBranchById: new Map([
      ["e1", "b1"],
      ["e2", "b2"],
    ]),
    leadEmployees: {
      byName: new Map([
        ["arun kumar", { id: "e1", name: "Arun Kumar", dealer_id: "d1", location_id: "b1" }],
        ["priya s", { id: "e2", name: "Priya S", dealer_id: "d1", location_id: "b2" }],
      ]),
      byId: new Map([
        ["e1", { id: "e1", name: "Arun Kumar", dealer_id: "d1", location_id: "b1" }],
        ["e2", { id: "e2", name: "Priya S", dealer_id: "d1", location_id: "b2" }],
      ]),
    },
    modelsById: new Map(),
    variantsById: new Map(),
    coloursById: new Map(),
    unitsById: new Map(),
  };
}

function enq(overrides: Partial<EnquiryRow> & { id: string }): EnquiryRow {
  return {
    enquiry_no: overrides.id.toUpperCase(),
    customer_name: "Test Customer",
    mobile: "9876543210",
    mobile_norm: "9876543210",
    sales_cycle: "enquiry",
    enquiry_date: "2026-12-02",
    quotation_date: null,
    booking_date: null,
    invoiced_date: null,
    division_name: null,
    dealer_id: "d1",
    location_id: "b1",
    dse_name: "Arun Kumar",
    dse_code: null,
    dse_employee_id: "e1",
    sales_team: null,
    enquiry_source: "Walk-in",
    classification: "Warm",
    purchase_type: null,
    financier: null,
    model_name: "ACTIVA 125",
    model_variant: "ACTIVA 125 DISC",
    colour_name: "P BLACK",
    reason_for_closure: null,
    follow_up_count: null,
    last_follow_up_date: null,
    next_follow_up_date: null,
    enquiry_status: null,
    enquiry_type: null,
    address_line1: null,
    address_line2: null,
    captured_lead_id: null,
    ...overrides,
  };
}

describe("Last Month date preset across all dashboards", () => {
  it("includes last_month in DEFAULT_PRESETS and LEAD_PRESETS", () => {
    expect(DEFAULT_PRESETS).toContain("last_month");
    expect(LEAD_PRESETS).toContain("last_month");
    expect(DEFAULT_PRESETS).toEqual([
      "today",
      "yesterday",
      "this_week",
      "last_week",
      "this_month",
      "last_month",
    ]);
  });

  it("resolves complete previous calendar month for leap year, non-leap year, month-end, and year-end", () => {
    // Leap year: March 31, 2024 -> Feb 1–29, 2024
    const leap = resolveRange("last_month", undefined, undefined, new Date(2024, 2, 31, 12, 0, 0));
    expect(ymd(leap.from)).toBe("2024-02-01");
    expect(ymd(leap.to)).toBe("2024-02-29");

    // Non-leap year month-end: March 31, 2025 -> Feb 1–28, 2025
    const nonLeap = resolveRange("last_month", undefined, undefined, new Date(2025, 2, 31, 12, 0, 0));
    expect(ymd(nonLeap.from)).toBe("2025-02-01");
    expect(ymd(nonLeap.to)).toBe("2025-02-28");

    // Year-end rollover: Jan 15, 2027 -> Dec 1–31, 2026
    const yearEnd = resolveRange("last_month", undefined, undefined, new Date(2027, 0, 15, 12, 0, 0));
    expect(ymd(yearEnd.from)).toBe("2026-12-01");
    expect(ymd(yearEnd.to)).toBe("2026-12-31");

    // Standard 30-day month: Dec 11, 2026 -> Nov 1–30, 2026 (NOT 30 rolling days)
    const nov = resolveRange("last_month", undefined, undefined, new Date(2026, 11, 11, 12, 0, 0));
    expect(ymd(nov.from)).toBe("2026-11-01");
    expect(ymd(nov.to)).toBe("2026-11-30");
  });
});

describe("Flow Lead Analytics (lead_enquiries only)", () => {
  const lookups = makeLookups();
  const filters: FlowFilters = { preset: "range", from: "2026-12-01", to: "2026-12-31" };
  const today = "2026-12-11";

  const rows: EnquiryRow[] = [
    // 1. Open, null follow_up_count (-> 0), no last_follow_up_date, created 9d ago (not touched 7+), no next date
    enq({
      id: "e-1",
      enquiry_date: "2026-12-02",
      sales_cycle: "enquiry",
      enquiry_status: "Open",
      enquiry_source: "Walk-in",
      follow_up_count: null,
      last_follow_up_date: null,
      next_follow_up_date: null,
    }),
    // 2. Open, 1 follow-up, overdue (next_follow_up_date = Dec 08 -> 3d overdue), last touch Dec 03 (8d ago -> untouched 7+)
    enq({
      id: "e-2",
      enquiry_date: "2026-12-01",
      sales_cycle: "enquiry",
      enquiry_status: "Open",
      enquiry_source: "Digital",
      follow_up_count: 1,
      last_follow_up_date: "2026-12-03",
      next_follow_up_date: "2026-12-08",
    }),
    // 3. Open, 2 follow-ups, due today (Dec 11), touched 2 days ago
    enq({
      id: "e-3",
      enquiry_date: "2026-12-05",
      sales_cycle: "enquiry",
      enquiry_status: "Open",
      enquiry_source: "Walk-in",
      follow_up_count: 2,
      last_follow_up_date: "2026-12-09",
      next_follow_up_date: "2026-12-11",
    }),
    // 4. Open, 3 follow-ups, upcoming (Dec 15), touched 1 day ago, blank source (-> Unspecified)
    enq({
      id: "e-4",
      enquiry_date: "2026-12-06",
      sales_cycle: "enquiry",
      enquiry_status: "Open",
      enquiry_source: null,
      follow_up_count: 3,
      last_follow_up_date: "2026-12-10",
      next_follow_up_date: "2026-12-15",
    }),
    // 5. Closed (booked), 4 follow-ups, branch resolved from executive Priya S (b2) even though row location_id is b1!
    enq({
      id: "e-5",
      enquiry_date: "2026-12-03",
      sales_cycle: "booking",
      enquiry_status: "Booked",
      enquiry_source: "Referral",
      dse_name: "Priya S",
      dse_employee_id: "e2",
      location_id: "b1",
      follow_up_count: 4,
      last_follow_up_date: "2026-12-04",
      next_follow_up_date: "2026-12-05", // closed -> must NOT count as overdue!
    }),
    // 6. Closed (lost), 7 follow-ups (-> 5+ bucket)
    enq({
      id: "e-6",
      enquiry_date: "2026-12-04",
      sales_cycle: "lost",
      enquiry_status: "Lost",
      enquiry_source: "Digital",
      follow_up_count: 7,
      reason_for_closure: "Bought competitor",
    }),
    // 7. Duplicate ID of e-1 -> must be deduplicated!
    enq({
      id: "e-1",
      enquiry_date: "2026-12-02",
    }),
  ];

  it("handles null follow-up counts and exclusive buckets accurately", () => {
    expect(normalizedFollowUpCount(null)).toBe(0);
    expect(normalizedFollowUpCount(-2)).toBe(0);
    expect(followUpBucketOf(0)).toBe("0");
    expect(followUpBucketOf(5)).toBe("5+");
    expect(followUpBucketOf(9)).toBe("5+");
  });

  it("reconciles total, open, closed, follow-up count matrix, and pivot matrices to the exact enquiry total", () => {
    const res = computeLeadAnalytics(rows, lookups, filters, { todayYmd: today });

    // Deduplicated total = 6
    expect(res.totalEnquiries).toBe(6);
    expect(res.openEnquiries).toBe(4);
    expect(res.closedEnquiries).toBe(2);
    expect(res.openEnquiries + res.closedEnquiries).toBe(res.totalEnquiries);

    // Count matrix sums to 6 and 100%
    const sumBuckets = res.countMatrix.reduce((s, r) => s + r.count, 0);
    const sumOpen = res.countMatrix.reduce((s, r) => s + r.open, 0);
    const sumClosed = res.countMatrix.reduce((s, r) => s + r.closed, 0);
    expect(sumBuckets).toBe(6);
    expect(sumOpen).toBe(4);
    expect(sumClosed).toBe(2);
    expect(res.countMatrix.find((r) => r.bucket === "0")?.open).toBe(1);
    expect(res.countMatrix.find((r) => r.bucket === "5+")?.closed).toBe(1);

    // Follow-up Discipline metrics
    expect(res.discipline.overdue).toBe(1); // e-2 only (closed e-5 excluded!)
    expect(res.discipline.dueToday).toBe(1); // e-3
    expect(res.discipline.upcoming).toBe(1); // e-4
    expect(res.discipline.notTouched7Plus).toBe(2); // e-1 (enquiry_date 9d ago) + e-2 (last_follow_up 8d ago)
    expect(res.discipline.noNextFollowUp).toBe(1); // e-1
    // Average follow-ups = (0 + 1 + 2 + 3 + 4 + 7) / 6 = 17 / 6 = 2.8333...
    expect(res.discipline.totalFollowUps).toBe(17);
    expect(res.discipline.averageFollowUps.toFixed(2)).toBe("2.83");

    // Status pivot reconciles to 6
    expect(res.byStatus.grandTotal).toBe(6);
    const statusColSum = FUP_BUCKETS.reduce((s, b) => s + res.byStatus.columnTotals[b], 0);
    expect(statusColSum).toBe(6);

    // Source pivot reconciles to 6 and handles missing source as Unspecified
    expect(res.bySource.grandTotal).toBe(6);
    expect(res.bySource.rows.find((r) => r.label === "Unspecified")?.total).toBe(1);
  });

  it("attributes branch using executive's own branch (matching Leads Dashboard)", () => {
    const branch2 = computeLeadAnalytics(rows, lookups, { ...filters, branchId: "b2" }, { todayYmd: today });
    // e-5 has location_id="b1" in raw row, but executive Priya S is at b2 -> credited to b2!
    expect(branch2.totalEnquiries).toBe(1);
    expect(branch2.records[0].id).toBe("e-5");
  });

  it("filters enquiry drill-down records accurately for every matrix cell and discipline card", () => {
    const res = computeLeadAnalytics(rows, lookups, filters, { todayYmd: today });

    const zeroOpen = filterLeadDrillRecords(
      res.records,
      { kind: "bucket", bucket: "0", state: "open", label: "0 Open" },
      "",
    );
    expect(zeroOpen.map((r) => r.id)).toEqual(["e-1"]);

    const overdue = filterLeadDrillRecords(
      res.records,
      { kind: "discipline", metric: "overdue", label: "Overdue" },
      "",
    );
    expect(overdue.map((r) => r.id)).toEqual(["e-2"]);
    expect(overdue[0].overdueDays).toBe(3);

    const digital5Plus = filterLeadDrillRecords(
      res.records,
      { kind: "source", source: "Digital", bucket: "5+", label: "Digital 5+" },
      "",
    );
    expect(digital5Plus.map((r) => r.id)).toEqual(["e-6"]);
  });
});
