import { describe, expect, it } from "vitest";
import { allocatedUnitStatusPatch, releasedUnitStatusPatch } from "./allocation-unit-status";

describe("allocation unit status", () => {
  it("removes an allocated unit from In Transit", () => {
    expect(allocatedUnitStatusPatch()).toEqual({
      vehicle_status: "allocated",
      physical_status: "Allocated",
    });
  });

  it("returns an unreceived released unit to In Transit", () => {
    expect(releasedUnitStatusPatch({ location_id: null })).toEqual({
      vehicle_status: "In Transit",
      physical_status: "In Transit",
    });
  });

  it("returns a received released unit to Available", () => {
    expect(releasedUnitStatusPatch({ location_id: "branch-1" })).toEqual({
      vehicle_status: "available",
      physical_status: "Available",
    });
  });
});
import { shouldReleaseUnit } from "./allocation-unit-status";
describe("shouldReleaseUnit", () => {
  it("deleting a cancelled invoice never releases the unit", () => {
    expect(shouldReleaseUnit("cancelled", false)).toBe(false);
  });
  it("a unit sold on a newer live invoice stays sold", () => {
    expect(shouldReleaseUnit("invoiced", true)).toBe(false);
  });
  it("removing the only live invoice releases the unit", () => {
    expect(shouldReleaseUnit("invoiced", false)).toBe(true);
  });
});

import { releasedUnitFullPatch as _full } from "./allocation-unit-status";
describe("releasedUnitFullPatch", () => {
  it("clears executive, customer and sale markers and returns unit to stock", () => {
    const p = _full({ location_id: "x" });
    expect(p.vehicle_status).toBe("available");
    for (const k of ["exe_employee_id", "exe_name", "customer_name", "booking_status", "booking_date", "sold_date", "sold_location_id", "sub_status"] as const) {
      expect(p[k]).toBeNull();
    }
  });
});
