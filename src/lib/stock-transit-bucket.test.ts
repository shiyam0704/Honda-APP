import { describe, expect, it } from "vitest";
import { unitBucket } from "./stock-fields";

describe("allocated in-transit units", () => {
  it("stay In Transit until received", () => {
    expect(unitBucket({ vehicle_status: "allocated", location_id: null })).toBe("transit");
  });
  it("count as allocated stock once received", () => {
    expect(unitBucket({ vehicle_status: "allocated", location_id: "b1" })).toBe("allocated");
  });
});

import { unitBucket as _ub } from "./stock-fields";
describe("outside dealer transfers", () => {
  it("a unit sent to an outside dealer leaves our stock", () => {
    expect(_ub({ vehicle_status: "Transferred Out", location_id: "b1" })).toBe("out");
  });
});
