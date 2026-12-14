import { describe, expect, it } from "vitest";
import { formatRegNo, parseRegistrationRows, reconcileRegistrations, type RegSale } from "./registration-recon";

const sale = (id: string, frame: string): RegSale => ({
  id, number: `INV${id}`, status: "active", invoice_date: "2026-08-10", customer_name: "A", frame_number: frame,
});

describe("registration recon", () => {
  it("formats plates", () => {
    expect(formatRegNo("tn49dv8179")).toBe("TN 49 DV 8179");
  });

  it("parses REG and UNREG rows", () => {
    const rows = parseRegistrationRows([
      { "Frame  ": "F1", "REG DATE": "01-09-2026", "VEHICLE NO": "TN 49 DV 8179", LOCATION: "PATTUKKOTTAI", "UPDATE ": "REG" },
      { "Frame  ": "F2", "REG DATE": "", "VEHICLE NO": "", LOCATION: "", "UPDATE ": "UNREG" },
    ]);
    expect(rows[0].registered).toBe(true);
    expect(rows[0].reg_no).toBe("TN 49 DV 8179");
    expect(rows[1].registered).toBe(false);
  });

  it("classifies missing, pending, now registered and no match", () => {
    const res = reconcileRegistrations(
      [
        { frame: "F1", invoice_number: "", customer_name: "", registration_date: "2026-09-01", reg_no: "TN 49 DV 1", rto_office: "X", registered: true },
        { frame: "F2", invoice_number: "", customer_name: "", registration_date: "", reg_no: "", rto_office: "", registered: false },
        { frame: "F3", invoice_number: "", customer_name: "", registration_date: "2026-09-02", reg_no: "TN 49 DV 3", rto_office: "X", registered: true },
        { frame: "F9", invoice_number: "", customer_name: "", registration_date: "", reg_no: "", rto_office: "", registered: false },
      ],
      [sale("1", "F1"), sale("2", "F2"), sale("3", "F3")],
      [{ id: "r3", invoice_id: "3", vehicle_unit_id: null, permanent_reg_no: null, registration_date: "2026-08-12", rto_office: null, status: "applied", customer_name: "A", chassis_no: "F3" }],
    );
    const kinds = res.rows.map((r) => r.kind).sort();
    expect(kinds).toEqual(["missing", "nomatch", "nowreg", "pending"]);
  });
});
