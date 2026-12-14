import { describe, expect, it } from "vitest";
import type { SupplierRow } from "@/lib/supplier-import";
import { reconcileStock, stockImportIdentifierIssues, type ReconUnit } from "@/lib/stock-recon";
import { buildUnitRow } from "@/lib/stock-sync";
import { normalizeOperationalLocation } from "@/lib/operational-locations";

const supplierRow = (overrides: Partial<SupplierRow> = {}): SupplierRow => ({
  frame_number: "FRAME-1",
  engine_number: "ENGINE-1",
  product_name: "ACTIVA-BLACK",
  model_name: "ACTIVA",
  model_category: "SCOOTER",
  model_variant: "DLX",
  colour_name: "BLACK",
  model_code: "",
  type_code: "",
  colour_code: "",
  mtoc: "",
  hsn_code: "",
  key_no: "",
  vehicle_status: "Available",
  physical_status: "Available",
  manufacturing_date: "2026-08-01",
  mrn_date: "2026-09-04",
  dispatch_date: "",
  actual_delivery_date: "",
  hmsi_load_ref: "",
  hmsi_invoice_no: "",
  truck_number: "",
  transporter_code: "",
  transporter_name: "",
  plant_code: "",
  selling_dealer_code: "",
  selling_dealer_name: "",
  inventory_location: "",
  emission_norms: "",
  reference_no: "",
  purchase_order_no: "",
  gr_no: "",
  gr_date: "",
  exe_name: "",
  customer_name: "",
  fitting_status: "",
  booking_date: "",
  booking_status: "",
  sub_status: "",
  sold_date: "",
  location_text: "MAIN",
  raw: {},
  ...overrides,
});

const product = {
  id: "product-1",
  vehicle_model_id: "model-1",
  vehicle_variant_id: "variant-1",
  colour_id: "colour-1",
};

describe("stockImportIdentifierIssues", () => {
  it("blocks a missing engine number", () => {
    const issues = stockImportIdentifierIssues([supplierRow({ engine_number: "" })], []);
    expect(issues.get("frame1")).toBe("Engine number is missing in the file");
  });

  it("blocks duplicate engines in the selected file", () => {
    const issues = stockImportIdentifierIssues([
      supplierRow(),
      supplierRow({ frame_number: "FRAME-2" }),
    ], []);
    expect(issues.get("frame1")).toContain("Duplicate engine");
    expect(issues.get("frame2")).toContain("Duplicate engine");
  });

  it("blocks an engine already used by another app unit", () => {
    const issues = stockImportIdentifierIssues(
      [supplierRow()],
      [{ frame_number: "OTHER-FRAME", engine_number: "ENGINE-1" }],
    );
    expect(issues.get("frame1")).toContain("already belongs");
  });

  it("allows a unique frame and engine", () => {
    expect(stockImportIdentifierIssues([supplierRow()], []).size).toBe(0);
  });
});

describe("buildUnitRow reconciliation creation", () => {
  it("keeps a received unit at its mapped branch", () => {
    const row = buildUnitRow(supplierRow(), {
      workspaceId: "workspace-1", dealerId: "dealer-1", purchaseId: null,
      product, transit: false, locationId: "branch-1", exeEmployeeId: null,
    });
    expect(row.vehicle_status).toBe("Available");
    expect(row.location_id).toBe("branch-1");
  });

  it("keeps a transit unit without a branch", () => {
    const row = buildUnitRow(supplierRow({ vehicle_status: "In Transit" }), {
      workspaceId: "workspace-1", dealerId: "dealer-1", purchaseId: null,
      product, transit: true, locationId: "branch-1", exeEmployeeId: null,
    });
    expect(row.vehicle_status).toBe("In Transit");
    expect(row.location_id).toBeNull();
    expect(row.received_date).toBeNull();
  });

  it("normalizes an imported operational location", () => {
    const row = buildUnitRow(supplierRow({ inventory_location: "SHOWROOM TESTDRIVE" }), {
      workspaceId: "workspace-1", dealerId: "dealer-1", purchaseId: null,
      product, transit: false, locationId: "branch-1", exeEmployeeId: null,
    });
    expect(row.inventory_location).toBe("Showroom Test Drive");
  });

  it("does not save branch names as operational locations", () => {
    const row = buildUnitRow(supplierRow({ inventory_location: "MAINLOCATION" }), {
      workspaceId: "workspace-1", dealerId: "dealer-1", purchaseId: null,
      product, transit: false, locationId: "branch-1", exeEmployeeId: null,
    });
    expect(row.inventory_location).toBeNull();
  });
});

describe("normalizeOperationalLocation", () => {
  it.each([
    ["SHOWROOM DISPLAY", "Showroom Display"],
    ["showroom outside", "Showroom Outside"],
    ["SHOWROOM TESTDRIVE", "Showroom Test Drive"],
    ["damage", "PDI Damage"],
    ["BigWing", "Bigwing"],
    ["DEMO VAN", "Demo Van"],
    ["WORKSHOP", null],
  ])("normalizes %s", (input, expected) => {
    expect(normalizeOperationalLocation(input)).toBe(expected);
  });
});

describe("reconcileStock colour, dates and invoiced units", () => {
  const unit = (o: Partial<ReconUnit> = {}): ReconUnit => ({
    id: "unit-1", frame_number: "FRAME-1", engine_number: "ENGINE-1",
    model_name: "ACTIVA", model_variant: "DLX", colour_name: "RED",
    colour_id: "colour-red", manufacturing_date: "2026-07-01", dispatch_date: "2026-08-20",
    location_id: "branch-1", vehicle_status: "Available", physical_status: "Available",
    received_date: "2026-08-21", hmsi_load_ref: "", ...o,
  });
  const ctx = {
    resolveLocation: () => "branch-1",
    locationLabel: () => "MAIN",
    committedReason: () => null,
    resolveColour: (n: string) => (n.toUpperCase() === "BLACK" ? "colour-black" : null),
  };

  it("reports colour and date differences with patches", () => {
    const res = reconcileStock([supplierRow({ dispatch_date: "2026-08-25" })], [unit()], ctx);
    const colour = res.rows.find((r) => r.kind === "colour")!;
    expect(colour.patch).toMatchObject({ colour_name: "BLACK", colour_id: "colour-black" });
    expect(res.rows.find((r) => r.kind === "mfg")!.patch).toEqual({ manufacturing_date: "2026-08-01" });
    expect(res.rows.find((r) => r.kind === "dispatch")!.patch).toEqual({ dispatch_date: "2026-08-25" });
  });

  it("hides an invoiced unit that the file no longer lists", () => {
    const res = reconcileStock([], [unit()], { ...ctx, hasLiveInvoice: () => true });
    expect(res.rows).toHaveLength(0);
  });
});

describe("operational spot reconciliation", () => {
  const unit = (overrides: Partial<ReconUnit> = {}): ReconUnit => ({
    id: "u1",
    frame_number: "FRAME-1",
    engine_number: "ENGINE-1",
    model_name: "ACTIVA",
    model_variant: "DLX",
    colour_name: "BLACK",
    manufacturing_date: "2026-08-01",
    location_id: "branch-main",
    inventory_location: null,
    vehicle_status: "Available",
    physical_status: "Available",
    received_date: "2026-09-04",
    ...overrides,
  });

  const ctx = {
    resolveLocation: (t: string) => (t.trim().toUpperCase() === "MAIN" ? "branch-main" : null),
    locationLabel: (id: string | null) => id ?? "—",
    committedReason: () => null,
    resolveSpot: (t: string) => {
      const k = t.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (k === "showroomtestdrive" || k === "testdrive") return "Showroom Test Drive";
      if (k === "damage" || k === "pdidamage") return "PDI Damage";
      return null;
    },
  };

  it("flags a spot from the file's inventory location", () => {
    const res = reconcileStock(
      [supplierRow({ location_text: "MAIN", inventory_location: "SHOWROOM TESTDRIVE" })],
      [unit()],
      ctx,
    );
    const spot = res.rows.find((r) => r.kind === "spot");
    expect(spot?.patch).toEqual({ inventory_location: "Showroom Test Drive" });
  });

  it("clears the spot when the file lists a branch name there", () => {
    const res = reconcileStock(
      [supplierRow({ location_text: "MAIN", inventory_location: "MAIN" })],
      [unit({ inventory_location: "Old Free Text" })],
      ctx,
    );
    const spot = res.rows.find((r) => r.kind === "spot");
    expect(spot?.patch).toEqual({ inventory_location: null });
  });

  it("reports no difference when the spot already matches", () => {
    const res = reconcileStock(
      [supplierRow({ location_text: "MAIN", inventory_location: "DAMAGE" })],
      [unit({ inventory_location: "PDI Damage" })],
      ctx,
    );
    expect(res.rows).toHaveLength(0);
    expect(res.unchanged).toBe(1);
  });
});
