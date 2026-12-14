import { describe, it, expect } from "vitest";
import { computePipelineStages } from "./pipeline-stage";

describe("repeat customer", () => {
  it("a new booking on the same mobile stays pending after an earlier linked invoice", () => {
    const p = computePipelineStages({
      leads: [],
      bookings: [
        { id: "b1", customer_phone: "9894986415", status: "converted" },
        { id: "b2", customer_phone: "9894986415", status: "confirmed" },
      ],
      allocations: [{ id: "a1", booking_id: "b1", vehicle_unit_id: "u1", customer_phone: "9894986415" }],
      invoices: [{ id: "i1", allocation_id: "a1", vehicle_unit_id: "u1", customer_phone: "9894986415" }],
      registrations: [],
    });
    expect(p.movedStage("b1")).toBe("invoice");
    expect(p.isCurrent("b2")).toBe(true);
  });
});
