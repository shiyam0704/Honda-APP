import { describe, it, expect } from "vitest";
import { buildForecast } from "../demand-forecast";

const base = { today: "2026-09-10", monthStart: "2026-09-01", monthEnd: "2026-09-30" };

describe("buildForecast", () => {
  it("flags oversold when bookings exceed stock plus planned", () => {
    const r = buildForecast({ ...base, freeStock: 2, openBookings: 10, bookingDates: [], arrivals: [{ date: "2026-09-20", qty: 3 }] });
    expect(r.oversold).toBe(5);
    expect(r.firstShortDate).toBe("2026-09-10");
  });
  it("no shortage when stock covers bookings", () => {
    const r = buildForecast({ ...base, freeStock: 20, openBookings: 2, bookingDates: [], arrivals: [] });
    expect(r.oversold).toBe(0);
    expect(r.firstShortDate).toBeNull();
    expect(r.days).toHaveLength(30);
  });
  it("projects bookings before next load", () => {
    const dates = Array.from({ length: 10 }, (_, k) => `2026-09-${String(k + 1).padStart(2, "0")}`);
    const r = buildForecast({ ...base, freeStock: 5, openBookings: 3, bookingDates: dates, arrivals: [{ date: "2026-09-15", qty: 10 }] });
    expect(r.dailyRate).toBe(1);
    expect(r.nextLoadDate).toBe("2026-09-15");
    expect(r.beforeNextLoad).toBe(3); // 3 + 5 - 5
  });
  it("moves overdue arrivals to today", () => {
    const r = buildForecast({ ...base, freeStock: 0, openBookings: 0, bookingDates: [], arrivals: [{ date: "2026-09-02", qty: 4 }] });
    expect(r.days.find((d) => d.date === "2026-09-10")?.arrivals).toBe(4);
  });
});
