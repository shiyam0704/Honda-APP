import { describe, expect, it } from "vitest";
import { parseInsuranceSheets, reconcileInsurance, type ReconSale } from "@/lib/insurance-recon";

const sale = (o: Partial<ReconSale>): ReconSale => ({
  id: "inv1", number: "INV1", status: "invoiced", invoice_date: "2026-09-01",
  customer_name: "Yohitha Jayaraman", customer_id: null, phone: "9876543210",
  dealer_id: "d1", location_id: "l1", vehicle_unit_id: "u1", booked_by_employee_id: null,
  frame_number: "ME4JK364GTG032909", engine_number: "JK36EG4033315", ...o,
});

describe("parseInsuranceSheets", () => {
  it("reads per-insurer sheets and uses the sheet name as the agency", () => {
    const { rows, used } = parseInsuranceSheets([
      { name: "RELIANCE", rows: [{ PolicyNo: "'120122", ChassisNo: "ME4A", EngineNo: "E1", CustomerName: "Yohitha", PolicyStartDate: "01/09/2026" }] },
      { name: "BY PARTY", rows: [{ "CJUSTOMER NAME ": "Karthik", "PORTAL NAME ": "ROYAL" }] },
    ]);
    expect(used).toEqual(["RELIANCE", "BY PARTY"]);
    expect(rows[0]).toMatchObject({ agency: "RELIANCE", policy_number: "120122", insurance_date: "2026-09-01", chassis_no: "ME4A" });
    expect(rows[1]).toMatchObject({ agency: "ROYAL", customer_name: "Karthik", outside: true });
  });
});

describe("reconcileInsurance", () => {
  it("adds a missing policy matched by chassis", () => {
    const res = reconcileInsurance(
      [{ agency: "RELIANCE", policy_number: "P1", insurance_date: "2026-09-02", chassis_no: "ME4JK364GTG032909", engine_no: "", customer_name: "Yohitha", mobile: "" }],
      [sale({})],
      [],
    );
    expect(res.rows[0].kind).toBe("missing");
    expect(res.rows[0].create).toMatchObject({ invoiceId: "inv1", policy_number: "P1", status: "active" });
  });

  it("matches by name and mobile when the sheet has no chassis", () => {
    const res = reconcileInsurance(
      [{ agency: "ORIENTAL", policy_number: "P2", insurance_date: "2026-09-03", chassis_no: "", engine_no: "", customer_name: "yohitha  jayaraman", mobile: "9876543210" }],
      [sale({})],
      [],
    );
    expect(res.rows[0].kind).toBe("missing");
  });

  it("flags policy, date and agency differences", () => {
    const res = reconcileInsurance(
      [{ agency: "ORIENTAL", policy_number: "P9", insurance_date: "2026-09-05", chassis_no: "ME4JK364GTG032909", engine_no: "", customer_name: "Yohitha", mobile: "" }],
      [sale({})],
      [{ id: "ins1", invoice_id: "inv1", policy_number: "P1", insurance_date: "2026-09-01", agency_name: "RELIANCE", status: "active", customer_name: "Yohitha" }],
    );
    expect(res.rows.map((r) => r.kind).sort()).toEqual(["agency", "date", "policy"]);
  });

  it("keeps unmatched rows review-only and lists app-only policies", () => {
    const res = reconcileInsurance(
      [{ agency: "ROYAL", policy_number: "PX", insurance_date: "2026-09-04", chassis_no: "UNKNOWN", engine_no: "", customer_name: "Nobody", mobile: "" }],
      [sale({})],
      [{ id: "ins1", invoice_id: "inv1", policy_number: "P1", insurance_date: "2026-09-01", agency_name: "RELIANCE", status: "active", customer_name: "Yohitha" }],
    );
    const kinds = res.rows.map((r) => r.kind).sort();
    expect(kinds).toEqual(["extra", "nomatch"]);
    expect(res.rows.every((r) => !r.applyable)).toBe(true);
  });
});
