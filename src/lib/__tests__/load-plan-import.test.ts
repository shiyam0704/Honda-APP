import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { parseLoadPlanFile, buildNameLookup, toYmd, comboKey } from "../load-plan-import";
import { normalizeVehicleCategory } from "../vehicle-category";

const HEADERS = [
  "Model", "Model Name", "Veh Model name", "Type", "Variant", "Veh variant name",
  "Color code", "Group Color", "Vehicle colour", "Option", "Quantity",
  "Load Reference. No:", "Dispatch Plan Date:", "Payment Plan Date:", "Load value", "STATUS", "Plan",
];

function row(o: {
  model: string; variant: string; colour: string; option: string; qty: number;
  ref: string; dispatch: string; status?: string; plan?: string;
}) {
  return [
    "M1", o.model, o.model, "T", "V", o.variant,
    "C1", "GRP", o.colour, o.option, o.qty,
    o.ref, o.dispatch, "14-09-2026", 123456, o.status ?? "", o.plan ?? "Plan 14-09-2026",
  ];
}

function makeFile(rows: unknown[][], sheet = "OVERALL PLAN DATA"): File {
  const ws = XLSX.utils.aoa_to_sheet([HEADERS, ...rows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new File([buf], "plan.xlsx");
}

function makeWideFile(): File {
  const rows: unknown[][] = [
    ["VEHICLE LOAD PLAN: 25.09.2026", null, null, null, "PHYSICAL STOCK", "RETAIL REPORT",
      "2608-3F-03345  17.08.2026  19.08.2026  2967102.74",
      "2609-3F-02064  03.09.2026  05.09.2026  3254416.30",
      "2610-DH-00031  01.10.2026  03.10.2026  3446443.21", "TOTAL SUM OF QUANTITY"],
    ["Payment Plan Date :"], ["Dispatch Plan Date :"], ["Load Reference No"], ["Load value"],
    ["Option", "Veh.Name", "Veh Variant", "Veh.colour", null, null, "RECEIVED", "INTRANSIT"],
    ["MC", "SHINE", "SHINE DISC", "P BLACK", 6, 9, 12, 20, 20, 52],
    [null, null, null, "RED", 4, 2, 28, 20, 20, 68],
    [null, "SHINE TOTAL", null, null, 10, 11, 40, 40, 40, 120],
    [null, "DIO", "DIO STD", "BLUE", 0, 0, 0, 0, 0, 0],
    ["GRAND TOTAL", null, null, null, 10, 11, 40, 40, 40, 120],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Sheet1");
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new File([buf], "wide.xlsx");
}

describe("toYmd", () => {
  it("reads DD-MM-YYYY", () => expect(toYmd("14-09-2026")).toBe("2026-09-14"));
  it("reads ISO", () => expect(toYmd("2026-09-14")).toBe("2026-09-14"));
  it("ignores blanks", () => expect(toYmd("")).toBeNull());
});

describe("parseLoadPlanFile", () => {
  it("reads wide load columns without stock, retail, summary rows or money", async () => {
    const result = await parseLoadPlanFile(makeWideFile());
    expect(result.layout).toBe("wide");
    expect(result.plans).toHaveLength(3);
    expect(result.plans.map((p) => p.totalQty)).toEqual([40, 40, 40]);
    expect(result.plans[0].dispatchDate).toBe("2026-08-19");
    expect(result.plans[1].dispatchDate).toBe("2026-09-05");
    expect(result.plans[2].dispatchDate).toBe("2026-10-03");
    expect(result.plans.filter((p) => p.dispatchDate && p.dispatchDate >= "2026-09-01")).toHaveLength(2);
    expect(result.plans[0].status).toBe("RECEIVED");
    expect(result.plans[1].status).toBe("INTRANSIT");
    expect(result.plans[2].status).toBeNull();
    expect(result.plans[1].lines[1]).toMatchObject({ modelName: "SHINE", variantName: "SHINE DISC", colourName: "RED", option: "Motorcycle", quantity: 20 });
    expect(JSON.stringify(result.plans)).not.toContain("3254416");
  });

  it("rejects an unrecognized sheet rather than importing arbitrary numbers", async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Item", "Amount"], ["A", 40]]), "Sheet1");
    const file = new File([XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer], "wrong.xlsx");
    await expect(parseLoadPlanFile(file)).rejects.toThrow("No load plan found");
  });

  it("groups rows by load reference and totals units", async () => {
    const file = makeFile([
      row({ model: "SHINE", variant: "DISC", colour: "BLACK", option: "MC", qty: 5, ref: "2609-3F-05021", dispatch: "14-09-2026", status: "DISPATCH" }),
      row({ model: "SHINE", variant: "DRUM", colour: "RED", option: "MC", qty: 3, ref: "2609-3F-05021", dispatch: "14-09-2026", status: "DISPATCH" }),
      row({ model: "DIO", variant: "STD", colour: "BLUE", option: "SC", qty: 7, ref: "2609-A4-03560", dispatch: "20-09-2026" }),
    ]);
    const { plans, layout } = await parseLoadPlanFile(file);
    expect(layout).toBe("flat");
    expect(plans).toHaveLength(2);
    const first = plans.find((p) => p.loadRef === "2609-3F-05021")!;
    expect(first.dispatchDate).toBe("2026-09-14");
    expect(first.totalQty).toBe(8);
    expect(first.lines).toHaveLength(2);
    expect(first.status).toBe("DISPATCH");
    expect(first.planGroup).toBe("Plan 14-09-2026");
  });

  it("merges repeated model/variant/colour rows inside one load", async () => {
    const file = makeFile([
      row({ model: "SHINE", variant: "DISC", colour: "BLACK", option: "MC", qty: 2, ref: "L1", dispatch: "14-09-2026" }),
      row({ model: "shine", variant: "disc", colour: "black", option: "MC", qty: 4, ref: "L1", dispatch: "14-09-2026" }),
    ]);
    const { plans } = await parseLoadPlanFile(file);
    expect(plans[0].lines).toHaveLength(1);
    expect(plans[0].lines[0].quantity).toBe(6);
    expect(plans[0].totalQty).toBe(6);
  });

  it("skips rows without a load reference or quantity", async () => {
    const file = makeFile([
      row({ model: "SHINE", variant: "DISC", colour: "BLACK", option: "MC", qty: 0, ref: "L1", dispatch: "14-09-2026" }),
      row({ model: "SHINE", variant: "DISC", colour: "BLACK", option: "MC", qty: 5, ref: "L2", dispatch: "14-09-2026" }),
    ]);
    const { plans, skippedRows } = await parseLoadPlanFile(file);
    expect(plans).toHaveLength(1);
    expect(skippedRows).toBe(1);
  });

  it("never exposes money columns", async () => {
    const file = makeFile([row({ model: "SHINE", variant: "DISC", colour: "BLACK", option: "MC", qty: 1, ref: "L1", dispatch: "14-09-2026" })]);
    const { plans } = await parseLoadPlanFile(file);
    expect(JSON.stringify(plans)).not.toContain("123456");
  });
});

describe("buildNameLookup", () => {
  const lookup = buildNameLookup([
    { id: "c1", name: "PEARL DEEP GROUND GRAY" },
    { id: "c2", name: "IMPERIAL RED METALLIC" },
  ]);

  it("matches exactly, ignoring case and spacing", () => {
    expect(lookup("imperial red metallic")).toBe("c2");
  });

  it("matches a colour name truncated by the plan sheet", () => {
    expect(lookup("PEARL DEEP GROUND GR")).toBe("c1");
  });

  it("returns nothing for an unknown name", () => {
    expect(lookup("MATTE AXIS GRAY")).toBeNull();
  });

  it("refuses an ambiguous prefix", () => {
    const amb = buildNameLookup([
      { id: "a", name: "PEARL NIGHT STAR BLACK" },
      { id: "b", name: "PEARL NIGHT STAR BLUE" },
    ]);
    expect(amb("PEARL NIGHT STAR")).toBeNull();
  });
});

describe("comboKey", () => {
  it("normalises case and punctuation", () => {
    expect(comboKey("Shine", "DISC-BS6", "Black")).toBe(comboKey("SHINE", "disc bs6", "BLACK"));
  });
});

describe("normalizeVehicleCategory", () => {
  it.each([
    ["MC", "Motorcycle"], ["Motorcycle", "Motorcycle"], ["motorcycles", "Motorcycle"],
    ["SC", "Scooter"], ["Scooter", "Scooter"], ["Scooters", "Scooter"],
    ["EV", "Electric Vehicle"], ["Electric Vehicle", "Electric Vehicle"],
  ])("maps %s to %s", (input, expected) => {
    expect(normalizeVehicleCategory(input)).toBe(expected);
  });

  it("keeps an unknown legacy code unchanged", () => {
    expect(normalizeVehicleCategory("MSC")).toBe("MSC");
  });

  it("normalizes category codes while parsing a load plan", async () => {
    const file = makeFile([row({ model: "DIO", variant: "STD", colour: "BLUE", option: "SC", qty: 1, ref: "L1", dispatch: "14-09-2026" })]);
    const { plans } = await parseLoadPlanFile(file);
    expect(plans[0].lines[0].option).toBe("Scooter");
  });
});
