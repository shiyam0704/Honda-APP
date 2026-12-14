import { describe, expect, it } from "vitest";
import { parseRetailDate, parseRetailRows, reconcileRetail, type ReconInvoice, type RetailFileRow } from "@/lib/retail-recon";

const fileRow = (overrides: Partial<RetailFileRow> = {}): RetailFileRow => ({
  invoice_number: "INV-100",
  invoice_date: "2026-09-04",
  frame_number: "FRAME-100",
  customer_name: "CUSTOMER",
  status: "New",
  ...overrides,
});

const invoice = (overrides: Partial<ReconInvoice> = {}): ReconInvoice => ({
  id: "invoice-1",
  number: "INV-100",
  invoice_date: "2026-09-04",
  status: "invoiced",
  customer_name: "CUSTOMER",
  vehicle_unit_id: "unit-1",
  frame_number: "FRAME-100",
  ...overrides,
});

describe("parseRetailDate", () => {
  it("reads a real spreadsheet date cell", () => {
    expect(parseRetailDate(new Date(2026, 8, 1, 15, 10))).toBe("2026-09-01");
  });
  it("reads an Excel serial number", () => {
    expect(parseRetailDate(46266)).toBe("2026-09-01");
  });
  it("keeps ISO text", () => {
    expect(parseRetailDate("2026-09-01 15:10:52")).toBe("2026-09-01");
  });
  it("reads dd-mm-yyyy text day-first", () => {
    expect(parseRetailDate("01-09-2026")).toBe("2026-09-01");
  });
  it("never reads an ambiguous value month-first", () => {
    expect(parseRetailDate("9/1/2026")).toBe("2026-01-09");
  });
  it("reads a two-digit year", () => {
    expect(parseRetailDate("05-09-26")).toBe("2026-09-05");
  });
  it("trusts a day above 12 whatever the order", () => {
    expect(parseRetailDate("9/25/2026")).toBe("2026-09-25");
  });
});

describe("parseRetailRows", () => {
  it("keeps September as September from a date cell", () => {
    const rows = parseRetailRows([
      {
        "Frame #": "ME4KC407ETA201122",
        "Invoice #": "TN60000126V00883",
        "Invoice Date": new Date(2026, 8, 1),
        "Customer First Name": "ARUN",
        "Customer Last Name": "M",
        Status: "New",
      },
    ]);
    expect(rows[0].invoice_date).toBe("2026-09-01");
    expect(rows[0].customer_name).toBe("ARUN M");
  });

  it('reads a bare "Frame " heading with a trailing space', () => {
    const rows = parseRetailRows([
      { "Frame ": "ME4JC85MJTG203468", "Invoice #": "TN14000226V02528", "Invoice Date": "21-09-2026", Status: "New" },
    ]);
    expect(rows[0].frame_number).toBe("ME4JC85MJTG203468");
  });

  it("reads a Chassis heading", () => {
    const rows = parseRetailRows([{ Chassis: "FRAME-9", "Invoice #": "INV-9", Status: "New" }]);
    expect(rows[0].frame_number).toBe("FRAME-9");
  });
});

describe("fromSerial", () => {
  it("reads an afternoon serial as the same day", () => {
    expect(parseRetailDate(46266.6325462963)).toBe("2026-09-01");
  });
  it("reads an early-morning serial as the same day", () => {
    expect(parseRetailDate(46266.05)).toBe("2026-09-01");
  });
  it("reads a well-known serial", () => {
    expect(parseRetailDate(45292)).toBe("2024-01-01");
  });
});

describe("reconcileRetail", () => {
  it("matches by frame before invoice number", () => {
    const result = reconcileRetail(
      [fileRow()],
      [invoice({ number: "OLD-NUMBER" }), invoice({ id: "invoice-2", frame_number: "OTHER-FRAME" })],
    );
    expect(result.matched).toBe(1);
    const numberDiff = result.rows.find((row) => row.kind === "number");
    expect(numberDiff?.invoiceId).toBe("invoice-1");
  });

  it("falls back to invoice number when a frame is unavailable", () => {
    const result = reconcileRetail([fileRow()], [invoice({ frame_number: null })]);
    expect(result.matched).toBe(1);
    expect(result.unchanged).toBe(1);
    expect(result.rows).toHaveLength(0);
  });

  it("reports an exact match as already correct", () => {
    const result = reconcileRetail([fileRow()], [invoice()]);
    expect(result.matched).toBe(1);
    expect(result.unchanged).toBe(1);
    expect(result.rows).toHaveLength(0);
  });

  it("uses the file date as the correction after identity matching", () => {
    const result = reconcileRetail([fileRow()], [invoice({ invoice_date: "2026-09-03" })]);
    expect(result.matched).toBe(1);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].kind).toBe("date");
    expect(result.rows[0].patch).toEqual({ invoice_date: "2026-09-04" });
  });
});
