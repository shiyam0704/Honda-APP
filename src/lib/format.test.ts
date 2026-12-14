import { describe, it, expect } from "vitest";
import { formatDate, formatTime, DATE_FORMAT_OPTIONS, TIMEZONE_OPTIONS } from "./format";

// Fixed UTC instant: 2026-01-15 08:30:00 UTC
const INSTANT = new Date(Date.UTC(2026, 0, 15, 8, 30, 0));

describe("formatDate", () => {
  it("formats DD-MM-YYYY", () => {
    // date-fns formats in the host TZ; the calendar date matches UTC for all
    // TZs whose offset keeps 08:30 UTC on the same date (all 5 of ours do).
    expect(formatDate(INSTANT, "dd-MM-yyyy")).toBe("15-01-2026");
  });

  it("supports every listed date format option without throwing", () => {
    for (const opt of DATE_FORMAT_OPTIONS) {
      expect(() => formatDate(INSTANT, opt.value)).not.toThrow();
      expect(formatDate(INSTANT, opt.value)).toBeTruthy();
    }
  });

  it("dd-MM-yyyy option is present", () => {
    expect(DATE_FORMAT_OPTIONS.map((o) => o.value)).toContain("dd-MM-yyyy");
  });

  it("returns empty string for nullish input", () => {
    expect(formatDate(null)).toBe("");
    expect(formatDate(undefined)).toBe("");
    expect(formatDate("")).toBe("");
  });
});

describe("formatTime", () => {
  it("formats 24h and 12h patterns in India time", () => {
    // 09:00 UTC = 14:30 IST, whatever the device timezone is
    const t = new Date(Date.UTC(2026, 0, 15, 9, 0, 0));
    expect(formatTime(t, "HH:mm")).toBe("14:30");
    expect(formatTime(t, "hh:mm a")).toMatch(/02:30\s?(PM|pm)/);
  });
});


/**
 * Verify each of the 5 TIMEZONE_OPTIONS is a valid IANA zone and produces
 * the expected local hour for a known UTC instant. This is what any
 * timezone-aware renderer (Intl.DateTimeFormat / date-fns-tz) relies on.
 *
 * INSTANT = 2026-01-15T08:30:00Z (winter — no DST in any of the 5 zones on this date)
 * Expected local hours:
 *   UTC              → 08
 *   Europe/London    → 08 (GMT, no BST in January)
 *   Asia/Dubai       → 12 (+04:00)
 *   Asia/Kolkata     → 14 (+05:30)  minute becomes 00
 *   America/New_York → 03 (-05:00, EST)
 */
describe("TIMEZONE_OPTIONS", () => {
  it("contains exactly the 5 curated zones incl. India", () => {
    const values = TIMEZONE_OPTIONS.map((o) => o.value);
    expect(values).toEqual([
      "Asia/Kolkata",
      "Asia/Dubai",
      "UTC",
      "Europe/London",
      "America/New_York",
    ]);
  });

  const cases: Array<{ tz: string; hour: string; minute: string }> = [
    { tz: "Asia/Kolkata", hour: "14", minute: "00" },
    { tz: "Asia/Dubai", hour: "12", minute: "30" },
    { tz: "UTC", hour: "08", minute: "30" },
    { tz: "Europe/London", hour: "08", minute: "30" },
    { tz: "America/New_York", hour: "03", minute: "30" },
  ];

  for (const { tz, hour, minute } of cases) {
    it(`${tz} converts 2026-01-15T08:30Z → ${hour}:${minute}`, () => {
      const fmt = new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      const parts = Object.fromEntries(fmt.formatToParts(INSTANT).map((p) => [p.type, p.value]));
      // Some engines emit "24" instead of "00" for midnight; normalize.
      const h = parts.hour === "24" ? "00" : parts.hour;
      expect(h).toBe(hour);
      expect(parts.minute).toBe(minute);
    });
  }

  it("all 5 zone IDs are recognized by Intl (no RangeError)", () => {
    for (const { value } of TIMEZONE_OPTIONS) {
      expect(() => new Intl.DateTimeFormat("en-GB", { timeZone: value }).format(INSTANT)).not.toThrow();
    }
  });
});
