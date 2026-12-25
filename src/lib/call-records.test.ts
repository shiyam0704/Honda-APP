import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  detectCallColumnMap,
  parseCallDateValue,
  parseCallReportBuffer,
  parseDurationSeconds,
  prepareCallRows,
} from "./call-records";

describe("call-records parser and validator", () => {
  it("detects standard Periodic Call History headers", () => {
    const map = detectCallColumnMap([
      "UniqueId",
      "Call Date",
      "Salesperson",
      "Customer Name",
      "Customer Phone",
      "Call Type",
      "Status",
      "Duration",
    ]);
    expect(map.uniqueId).toBe("UniqueId");
    expect(map.callDate).toBe("Call Date");
    expect(map.salesperson).toBe("Salesperson");
    expect(map.customerName).toBe("Customer Name");
    expect(map.customerPhone).toBe("Customer Phone");
    expect(map.callType).toBe("Call Type");
    expect(map.callStatus).toBe("Status");
    expect(map.duration).toBe("Duration");
  });

  it("preserves large UniqueIds as exact strings and deduplicates within file", () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ["UniqueId", "Call Date", "Salesperson", "Customer Phone", "Duration"],
      ["1766543210987654321", "24/12/2026 10:15:00", "Rahul", "+91 98765 43210", "01:25"],
      ["1766543210987654321", "24/12/2026 10:15:00", "Rahul", "+91 98765 43210", "01:25"],
      ["", "24/12/2026 10:20:00", "Rahul", "9876543211", "30"],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, "Calls");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;

    const parsed = parseCallReportBuffer(buf);
    const prepared = prepareCallRows(parsed.rawRows, parsed.detectedMap);

    expect(prepared.validRows).toHaveLength(1);
    expect(prepared.validRows[0].unique_id).toBe("1766543210987654321");
    expect(prepared.validRows[0].customer_phone_norm).toBe("9876543210");
    expect(prepared.validRows[0].duration_seconds).toBe(85);
    expect(prepared.validRows[0].call_date_ymd).toBe("2026-12-24");
    expect(prepared.inFileDuplicates).toBe(1);
    expect(prepared.invalidRows).toBe(1);
  });

  it("parses DD/MM/YYYY and duration formats accurately", () => {
    expect(parseCallDateValue("24/12/2026 02:30 PM").ymd).toBe("2026-12-24");
    expect(parseDurationSeconds("02:10")).toBe(130);
    expect(parseDurationSeconds("1m 15s")).toBe(75);
  });
});
