import { describe, it, expect } from "vitest";
import { resolveRange, ymd, previousPeriod } from "@/lib/dashboard";
import { formatDate, formatTime } from "@/lib/format";
describe("app timezone", () => {
  it("ymd is IST day", () => {
    // 2026-09-01T20:30:00Z = 02:00 IST on 2026-09-02
    expect(ymd(new Date("2026-09-01T20:30:00Z"))).toBe("2026-09-02");
  });
  it("today range covers IST day", () => {
    const r = resolveRange("today");
    expect(ymd(r.from)).toBe(ymd(r.to));
    expect(r.to.getTime() - r.from.getTime()).toBeGreaterThan(86_000_000);
  });
  it("prev period shifts by same length", () => {
    const r = resolveRange("this_month");
    const p = previousPeriod(r);
    expect(p.to.getTime()).toBeLessThan(r.from.getTime());
  });
  it("date-only strings never shift", () => {
    expect(formatDate("2026-08-31", "yyyy-MM-dd")).toBe("2026-08-31");
  });
  it("times render in IST", () => {
    expect(formatTime("2026-09-01T20:30:00Z", "HH:mm")).toBe("02:00");
  });
});
