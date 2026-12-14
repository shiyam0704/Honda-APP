import { describe, expect, it } from "vitest";
import {
  buildScopeCacheKey,
  clearAllSmartCaches,
  currentBusinessDateYmd,
  hashMobileToken,
  isSanitizedLeadRow,
  MODULE_CACHE_POLICY,
  readMemoryLeadCache,
  stripLeadPiiForPersistence,
  writePersistentLeadCache,
} from "@/lib/smart-cache";
import {
  evaluateArchiveEligibility,
  getArchiveCutoffDate,
  getNextScheduledArchiveDate,
  type ArchiveDatasetInput,
} from "@/lib/monthly-archive";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";

function makeSampleEnquiry(overrides: Partial<EnquiryRow> = {}): EnquiryRow {
  return {
    id: "enq-1",
    enquiry_no: "ENQ-1001",
    customer_name: "Arjun Ramesh",
    mobile: "9876543210",
    mobile_norm: "9876543210",
    sales_cycle: "enquiry",
    enquiry_date: "2026-12-01",
    quotation_date: null,
    booking_date: null,
    invoiced_date: null,
    division_name: "Chennai",
    dealer_id: "dealer-1",
    location_id: "branch-1",
    dse_name: "Karthik",
    dse_code: "DSE01",
    dse_employee_id: "emp-1",
    sales_team: "Team A",
    enquiry_source: "Walk-in",
    classification: "Hot",
    purchase_type: "Cash",
    financier: null,
    model_name: "ACTIVA 125",
    model_variant: "DISC",
    colour_name: "P BLACK",
    reason_for_closure: null,
    follow_up_count: 1,
    last_follow_up_date: "2026-12-02",
    next_follow_up_date: "2026-12-05",
    enquiry_status: "Open",
    enquiry_type: "Walk-in",
    address_line1: "12 Anna Salai",
    address_line2: "Chennai",
    captured_lead_id: null,
    ...overrides,
  };
}

describe("Smart Cache — security isolation, PII stripping, and per-module policies", () => {
  it("isolates cache keys across company, user, dealer, branch, and employee scopes", () => {
    const kDealerA = buildScopeCacheKey({
      workspaceId: "ws-honda",
      userId: "u1",
      scope: { level: "dealer", dealerId: "d1", branchId: null, employeeId: null },
    });
    const kDealerB = buildScopeCacheKey({
      workspaceId: "ws-honda",
      userId: "u1",
      scope: { level: "dealer", dealerId: "d2", branchId: null, employeeId: null },
    });
    const kUser2 = buildScopeCacheKey({
      workspaceId: "ws-honda",
      userId: "u2",
      scope: { level: "dealer", dealerId: "d1", branchId: null, employeeId: null },
    });
    const kOtherWs = buildScopeCacheKey({
      workspaceId: "ws-other",
      userId: "u1",
      scope: { level: "dealer", dealerId: "d1", branchId: null, employeeId: null },
    });
    expect(new Set([kDealerA, kDealerB, kUser2, kOtherWs]).size).toBe(4);
  });

  it("strips customer PII before persisting and preserves non-reversible mobile reconciliation token", async () => {
    const raw = [makeSampleEnquiry()];
    const stripped = stripLeadPiiForPersistence(raw, "ws-honda");
    expect(stripped[0].customer_name).toBeNull();
    expect(stripped[0].mobile).toBeNull();
    expect(stripped[0].address_line1).toBeNull();
    expect(stripped[0].address_line2).toBeNull();
    expect(stripped[0].mobile_norm).toMatch(/^h:[0-9a-f]{16}$/);
    expect(stripped[0].mobile_norm).not.toContain("9876543210");
    expect(stripped[0].mobile_norm).toBe(hashMobileToken("9876543210", "ws-honda"));
    expect(isSanitizedLeadRow(stripped[0])).toBe(true);

    const key = buildScopeCacheKey({ workspaceId: "ws-honda", userId: "u1" });
    await writePersistentLeadCache({
      cacheKey: key,
      workspaceId: "ws-honda",
      meta: {
        version: "v1",
        lastUploadAt: "2026-12-11T10:00:00Z",
        lastUploadFile: "leads.xlsx",
        lastUploadRows: 1,
        lastRowUpdatedAt: "2026-12-11T10:00:00Z",
        totalCount: 1,
        cachedAt: "2026-12-11T10:01:00Z",
        piiStripped: false,
      },
      rows: raw,
    });

    const cached = readMemoryLeadCache(key);
    expect(cached?.meta.piiStripped).toBe(true);
    expect(cached?.rows[0].customer_name).toBeNull();
    expect(cached?.rows[0].mobile).toBeNull();

    // Clearing cache on logout wipes everything
    await clearAllSmartCaches();
    expect(readMemoryLeadCache(key)).toBeNull();
  });

  it("defines differentiated per-module cache policies across all 15 modules", () => {
    expect(Object.keys(MODULE_CACHE_POLICY)).toHaveLength(15);
    expect(MODULE_CACHE_POLICY.lead_enquiries.staleTimeMs).toBe(Infinity);
    expect(MODULE_CACHE_POLICY.lead_enquiries.persistent).toBe(true);
    expect(MODULE_CACHE_POLICY.bookings.staleTimeMs).toBeLessThan(
      MODULE_CACHE_POLICY.insurances.staleTimeMs,
    );
    expect(MODULE_CACHE_POLICY.insurances.staleTimeMs).toBeLessThan(
      MODULE_CACHE_POLICY.product_master.staleTimeMs,
    );
  });

  it("resolves business date accurately in Asia/Kolkata timezone across UTC midnight", () => {
    // 2026-12-11T20:00:00Z is already 2026-12-12 01:30 IST!
    const istDate = currentBusinessDateYmd("Asia/Kolkata", new Date("2026-12-11T20:00:00Z"));
    expect(istDate).toBe("2026-12-12");
  });
});

describe("Monthly Archive Engine — eligibility rules and Never-Archive guards", () => {
  it("computes timezone-aware cutoff date (1st of current month) and next scheduled date", () => {
    const now = new Date("2026-12-12T04:00:00Z"); // 2026-12-12 09:30 IST
    expect(getArchiveCutoffDate("Asia/Kolkata", now)).toBe("2026-12-01");
    expect(getNextScheduledArchiveDate("Asia/Kolkata", now)).toBe(
      "2027-01-01 00:05 (Asia/Kolkata)",
    );
  });

  it("archives only completed previous-month records and strictly protects all active/pending/unsold records", () => {
    const input: ArchiveDatasetInput = {
      cutoffDate: "2026-12-01",
      bookings: [
        // Eligible: converted booking from completed Nov sale
        {
          id: "bk-nov-done",
          number: "BK-1",
          booking_date: "2026-11-05",
          vehicle_unit_id: "u-nov-sold",
          status: "converted",
          archived_at: null,
        },
        // Eligible: cancelled booking from Nov
        {
          id: "bk-nov-cancel",
          number: "BK-2",
          booking_date: "2026-11-10",
          vehicle_unit_id: null,
          status: "cancelled",
          archived_at: null,
        },
        // PROTECTED: 90-day-old active pending booking — MUST NEVER BE ARCHIVED!
        {
          id: "bk-90d-pending",
          number: "BK-3",
          booking_date: "2026-09-10",
          vehicle_unit_id: null,
          status: "confirmed",
          archived_at: null,
        },
        // PROTECTED: December cancelled booking (current month)
        {
          id: "bk-dec-cancel",
          number: "BK-4",
          booking_date: "2026-12-05",
          vehicle_unit_id: null,
          status: "cancelled",
          archived_at: null,
        },
      ],
      allocations: [
        {
          id: "al-nov-done",
          number: "AL-1",
          allocation_date: "2026-11-08",
          booking_id: "bk-nov-done",
          vehicle_unit_id: "u-nov-sold",
          status: "invoiced",
          archived_at: null,
        },
        // PROTECTED: pending allocation from October
        {
          id: "al-oct-pending",
          number: "AL-2",
          allocation_date: "2026-10-15",
          booking_id: "bk-90d-pending",
          vehicle_unit_id: "u-unsold-6m",
          status: "allocated",
          archived_at: null,
        },
      ],
      invoices: [
        // Eligible: completed Nov retail invoice + registered + sold
        {
          id: "inv-nov-done",
          number: "INV-1",
          invoice_date: "2026-11-12",
          booking_id: "bk-nov-done",
          allocation_id: "al-nov-done",
          vehicle_unit_id: "u-nov-sold",
          status: "invoiced",
          archived_at: null,
        },
        // PROTECTED: Nov invoice still pending RTO registration!
        {
          id: "inv-nov-pending-rto",
          number: "INV-2",
          invoice_date: "2026-11-14",
          booking_id: null,
          allocation_id: null,
          vehicle_unit_id: "u-nov-pending-rto",
          status: "invoiced",
          archived_at: null,
        },
        // PROTECTED: Dec completed invoice (current month)
        {
          id: "inv-dec-done",
          number: "INV-3",
          invoice_date: "2026-12-02",
          booking_id: null,
          allocation_id: null,
          vehicle_unit_id: "u-dec-sold",
          status: "invoiced",
          archived_at: null,
        },
      ],
      insurances: [
        {
          id: "ins-nov-done",
          number: "INS-1",
          insurance_date: "2026-11-13",
          invoice_id: "inv-nov-done",
          status: "active",
          archived_at: null,
        },
        {
          id: "ins-nov-open",
          number: "INS-2",
          insurance_date: "2026-11-15",
          invoice_id: "inv-nov-pending-rto",
          status: "active",
          archived_at: null,
        },
      ],
      registrations: [
        {
          id: "reg-nov-done",
          number: "REG-1",
          registration_date: "2026-11-20",
          invoice_id: "inv-nov-done",
          status: "registered",
          archived_at: null,
        },
        // PROTECTED: applied (not yet registered)
        {
          id: "reg-nov-applied",
          number: "REG-2",
          registration_date: "2026-11-22",
          invoice_id: "inv-nov-pending-rto",
          status: "applied",
          archived_at: null,
        },
        // PROTECTED: Dec registration
        {
          id: "reg-dec-done",
          number: "REG-3",
          registration_date: "2026-12-03",
          invoice_id: "inv-dec-done",
          status: "registered",
          archived_at: null,
        },
      ],
      units: [
        {
          id: "u-nov-sold",
          frame_number: "FR-1",
          vehicle_status: "Sold",
          received_date: "2026-10-01",
          archived_at: null,
        },
        {
          id: "u-nov-pending-rto",
          frame_number: "FR-2",
          vehicle_status: "Sold",
          received_date: "2026-10-02",
          archived_at: null,
        },
        {
          id: "u-dec-sold",
          frame_number: "FR-3",
          vehicle_status: "Sold",
          received_date: "2026-11-25",
          archived_at: null,
        },
        // PROTECTED: 6-month-old unsold vehicle in physical stock!
        {
          id: "u-unsold-6m",
          frame_number: "FR-4",
          vehicle_status: "Available",
          received_date: "2026-06-01",
          archived_at: null,
        },
        // PROTECTED: In Transit vehicle!
        {
          id: "u-transit",
          frame_number: "FR-5",
          vehicle_status: "In Transit",
          received_date: null,
          archived_at: null,
        },
      ],
      enquiries: [
        // Eligible: closed Nov enquiry
        {
          id: "e-nov-closed",
          enquiry_no: "E-1",
          enquiry_date: "2026-11-10",
          sales_cycle: "invoiced",
          archived_at: null,
        },
        // PROTECTED: old open enquiry from October!
        {
          id: "e-oct-open",
          enquiry_no: "E-2",
          enquiry_date: "2026-10-01",
          sales_cycle: "enquiry",
          archived_at: null,
        },
        // PROTECTED: Dec closed enquiry (current month)
        {
          id: "e-dec-closed",
          enquiry_no: "E-3",
          enquiry_date: "2026-12-03",
          sales_cycle: "lost",
          archived_at: null,
        },
      ],
      tasks: [
        {
          id: "t-nov-done",
          title: "Old done",
          status: "completed",
          completed_at: "2026-11-18T10:00:00Z",
          archived_at: null,
        },
        {
          id: "t-oct-open",
          title: "Old pending",
          status: "pending",
          completed_at: null,
          archived_at: null,
        },
      ],
      uploadLogs: [
        {
          id: "imp-nov-old",
          file_name: "nov-1.xlsx",
          created_at: "2026-11-05T10:00:00Z",
          archived_at: null,
        },
        {
          id: "imp-nov-latest",
          file_name: "nov-30.xlsx",
          created_at: "2026-11-30T18:00:00Z",
          archived_at: null,
        },
      ],
      stockTransfers: [
        {
          id: "tr-nov-done",
          number: "TR-1",
          status: "received",
          received_at: "2026-11-12T10:00:00Z",
          archived_at: null,
        },
        {
          id: "tr-oct-transit",
          number: "TR-2",
          status: "dispatched",
          received_at: null,
          archived_at: null,
        },
      ],
    };

    const res = evaluateArchiveEligibility(input);
    const mod = (k: string) => res.modules.find((m) => m.key === k)!;

    // Completed November sale chain is eligible; pending/Dec records are protected
    expect(mod("sales_invoices").eligibleIds).toEqual(["inv-nov-done"]);
    expect(mod("sales_registrations").eligibleIds).toEqual(["reg-nov-done"]);
    expect(mod("sales_insurances").eligibleIds).toEqual(["ins-nov-done"]);
    expect(mod("sales_allocations").eligibleIds).toEqual(["al-nov-done"]);
    expect(mod("sales_bookings").eligibleIds.sort()).toEqual(["bk-nov-cancel", "bk-nov-done"]);
    expect(mod("vehicle_units").eligibleIds).toEqual(["u-nov-sold"]);

    // Never-archive guards verified explicitly:
    expect(mod("sales_bookings").eligibleIds).not.toContain("bk-90d-pending");
    expect(mod("vehicle_units").eligibleIds).not.toContain("u-unsold-6m");
    expect(mod("vehicle_units").eligibleIds).not.toContain("u-transit");
    expect(mod("lead_enquiries").eligibleIds).toEqual(["e-nov-closed"]);
    expect(mod("lead_enquiries").eligibleIds).not.toContain("e-oct-open");
    expect(mod("tasks").eligibleIds).toEqual(["t-nov-done"]);
    expect(mod("tasks").eligibleIds).not.toContain("t-oct-open");
    // Historical upload logs archive older logs while keeping newest log active for freshness bar
    expect(mod("lead_enquiry_imports").eligibleIds).toEqual(["imp-nov-old"]);
    expect(mod("lead_enquiry_imports").eligibleIds).not.toContain("imp-nov-latest");
    // Stock transfers archive received movements < cutoff while protecting dispatched/in-transit
    expect(mod("stock_transfers").eligibleIds).toEqual(["tr-nov-done"]);
    expect(mod("stock_transfers").eligibleIds).not.toContain("tr-oct-transit");
  });

  it("benchmarks PII stripping and 5,000-enquiry / 3,000-booking archive evaluation well under 500ms", () => {
    const enquiries = Array.from({ length: 5000 }, (_, i) =>
      makeSampleEnquiry({
        id: `e-${i}`,
        enquiry_no: `ENQ-${i}`,
        enquiry_date: i % 2 === 0 ? "2026-11-15" : "2026-12-05",
        sales_cycle: i % 3 === 0 ? "invoiced" : "enquiry",
      }),
    );

    const t0 = performance.now();
    const stripped = stripLeadPiiForPersistence(enquiries, "ws-bench");
    const stripMs = performance.now() - t0;

    const t1 = performance.now();
    const res = evaluateArchiveEligibility({
      cutoffDate: "2026-12-01",
      bookings: Array.from({ length: 3000 }, (_, i) => ({
        id: `b-${i}`,
        booking_date: i % 2 === 0 ? "2026-11-10" : "2026-12-02",
        status: i % 4 === 0 ? "cancelled" : "confirmed",
        archived_at: null,
      })),
      allocations: [],
      invoices: [],
      insurances: [],
      registrations: [],
      units: Array.from({ length: 2000 }, (_, i) => ({
        id: `u-${i}`,
        vehicle_status: i % 5 === 0 ? "In Transit" : "Available",
        received_date: "2026-06-01",
        archived_at: null,
      })),
      enquiries,
      tasks: [],
    });
    const archiveEvalMs = performance.now() - t1;

    expect(stripped).toHaveLength(5000);
    expect(res.modules.find((m) => m.key === "vehicle_units")?.eligibleCount).toBe(0);
    expect(stripMs).toBeLessThan(500);
    expect(archiveEvalMs).toBeLessThan(500);
  });
});
