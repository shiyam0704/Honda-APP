import { describe, expect, it } from "vitest";
import { buildEmployeeIndex, matchEmployee } from "./employee-match";

describe("employee matching", () => {
  it("distinguishes employees who share a name but have different initials", () => {
    const index = buildEmployeeIndex([
      { id: "c", name: "ARUNKUMAR C", dealer_id: "dealer", location_id: "branch" },
      { id: "nk", name: "ARUNKUMAR N K", dealer_id: "dealer", location_id: "branch" },
    ]);

    expect(matchEmployee("ARUNKUMAR C", index)?.id).toBe("c");
    expect(matchEmployee("ARUNKUMAR N K", index)?.id).toBe("nk");
    expect(matchEmployee("ARUNKUMAR", index)).toBeNull();
  });

  it("matches punctuation noise without losing the staff assignment", () => {
    const index = buildEmployeeIndex([
      { id: "ajmal", name: "AJMAL IMRAN", dealer_id: "dealer", location_id: "branch" },
    ]);

    expect(matchEmployee("AJMAL IMRAN .", index)).toMatchObject({
      id: "ajmal",
      dealer_id: "dealer",
      location_id: "branch",
    });
  });
});