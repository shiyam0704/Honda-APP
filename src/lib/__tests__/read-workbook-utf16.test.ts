import { describe, expect, it } from "vitest";
import { readSheetRowsByHeader } from "@/components/app/ImportExportBar";
import { ALIASES, parseRetailRows } from "@/lib/retail-recon";

/** HMSI portal CSV exports are UTF-16 LE with a BOM and tab-separated. */
function utf16leCsv(text: string, name: string): File {
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xff;
  bytes[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    bytes[2 + i * 2] = c & 0xff;
    bytes[3 + i * 2] = c >> 8;
  }
  return new File([bytes], name, { type: "text/csv" });
}

describe("retail upload reads UTF-16 tab-separated CSV", () => {
  it("finds the header and parses rows", async () => {
    const text = [
      ["Frame #", "Invoice Date", "Invoice #", "Customer First Name", "Status"].join("\t"),
      ['"ME4JK364FTG009396"', '"01/08/2026 04:59:04 PM"', '"TN60000126V00727"', '"MURUGESAN"', '"New"'].join("\t"),
    ].join("\r\n");
    const { rows, sheetName } = await readSheetRowsByHeader(utf16leCsv(text, "report.csv"), [
      ALIASES.frame_number,
      ALIASES.invoice_number,
    ]);
    expect(sheetName).not.toBeNull();
    const parsed = parseRetailRows(rows);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      frame_number: "ME4JK364FTG009396",
      invoice_number: "TN60000126V00727",
      invoice_date: "2026-08-01",
    });
  });
});
