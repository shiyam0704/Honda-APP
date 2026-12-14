import { describe, it, expect } from "vitest";
import { capRegistrationStatus } from "./registration-insurance";
describe("capRegistrationStatus", () => {
  it("keeps registration as applied when insurance is missing", () => {
    expect(capRegistrationStatus("registered", false)).toBe("applied");
    expect(capRegistrationStatus("plate_issued", false)).toBe("applied");
  });
  it("allows completion once insured", () => {
    expect(capRegistrationStatus("registered", true)).toBe("registered");
  });
});
