/**
 * Shared helpers for vehicle unit stock status and ageing KPIs.
 * Ages are always calculated live (today − date) so they never go stale.
 */

export const IN_TRANSIT = "In Transit";

export function normalizeStatus(v: string | null | undefined): string {
  return (v ?? "").trim().toLowerCase();
}

/** A unit physically present at a location and not booked/sold. */
export function isReceivedAvailable(status: string | null | undefined): boolean {
  const s = normalizeStatus(status);
  if (!s) return false;
  if (s.includes("transit")) return false;
  return s === "available" || s.startsWith("received") || s === "received-ok" || s === "ok";
}

export function isInTransit(status: string | null | undefined): boolean {
  return normalizeStatus(status).includes("transit");
}

export function isBooked(status: string | null | undefined): boolean {
  return normalizeStatus(status).includes("book");
}

/**
 * Bookings are demand, taken on model / variant / colour only — they never hold
 * a unit. A unit is reserved at allocation, so stock has no "booked" state.
 * Any leftover booking marker on a unit row is ignored everywhere.
 */




/** A unit that has left stock: sold, invoiced, retailed or delivered. */
export function isSold(status: string | null | undefined): boolean {
  const s = normalizeStatus(status);
  return s.includes("sold") || s.includes("invoic") || s.includes("deliver") || s.includes("retail");
}

/** Allocated to a customer but still physically in stock until invoiced. */
export function isAllocated(status: string | null | undefined): boolean {
  return normalizeStatus(status).includes("allocat");
}

/** Physically available stock: received or allocated units on the floor. In-transit units are NOT available. */
export function isAvailable(status: string | null | undefined): boolean {
  if (isOutOfStock(status)) return false;
  return isReceivedAvailable(status) || isAllocated(status);
}

/** Units still in stock overall: available on the floor plus units in transit. */
export function isInStock(status: string | null | undefined): boolean {
  if (isOutOfStock(status)) return false;
  return isAvailable(status) || isInTransit(status);
}


export function daysSince(date: string | null | undefined): number | null {
  if (!date) return null;
  const t = new Date(date).getTime();
  if (isNaN(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / 86400000));
}

export function ageToneClass(days: number | null | undefined): string {
  if (days == null) return "bg-muted text-muted-foreground";
  if (days > 90) return "bg-destructive/10 text-destructive";
  if (days > 60) return "bg-amber-500/10 text-amber-600 dark:text-amber-400";
  if (days > 30) return "bg-sky-500/10 text-sky-600 dark:text-sky-400";
  return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";
}

export const AGE_BUCKETS = [
  { key: "0-30", label: "0-30 days", test: (d: number) => d <= 30 },
  { key: "31-60", label: "31-60 days", test: (d: number) => d > 30 && d <= 60 },
  { key: "61-90", label: "61-90 days", test: (d: number) => d > 60 && d <= 90 },
  { key: "90+", label: "90+ days", test: (d: number) => d > 90 },
] as const;

export function bucketLabel(days: number): string {
  return AGE_BUCKETS.find((b) => b.test(days))?.label ?? "";
}

/**
 * Exclusive stock bucket for a unit. Every in-stock unit belongs to exactly one
 * bucket so Available / In Transit / Allocated never double-count.
 * Bookings are demand only and never change a unit's bucket; allocation is the
 * first stage that holds a real unit, and once invoiced the unit is Sold and
 * stays Sold through insurance and registration.
 */
export type StockBucket = "transit" | "allocated" | "available" | "out";

/** Units that are not part of stock at all: written off or marked not in stock. */
export function isOutOfStock(status: string | null | undefined): boolean {
  const s = normalizeStatus(status);
  return s.includes("written off") || s.includes("writtenoff") || s.includes("write off") || s.includes("not in stock") || s.includes("transferred out");
}

type UnitLike = { vehicle_status?: string | null; booking_status?: string | null; location_id?: string | null };

/**
 * A unit is in transit until it is received at a branch — even when allocated.
 * Allocated units without a received branch stay counted as In Transit.
 * (Only applied when the caller supplied location_id.)
 */
export function isUnitInTransit(u: UnitLike): boolean {
  if (isInTransit(u.vehicle_status)) return true;
  return "location_id" in u && !u.location_id && isAllocated(u.vehicle_status);
}

export function unitBucket(u: UnitLike): StockBucket {
  if (isOutOfStock(u.vehicle_status)) return "out";
  if (isSold(u.vehicle_status)) return "out";
  if (isUnitInTransit(u)) return "transit";
  if (isAllocated(u.vehicle_status)) return "allocated";
  if (isReceivedAvailable(u.vehicle_status)) return "available";

  // A leftover "booked" marker on the unit is still physical floor stock.
  if (isBooked(u.vehicle_status)) return "available";
  return "out";
}


/**
 * Physical floor stock: the unit stands at a dealer/branch and has not been retailed.
 * Allocated and damaged units are still physical stock; in-transit units are not.
 */
export function isFloorStock(u: { vehicle_status?: string | null; booking_status?: string | null }): boolean {
  const b = unitBucket(u);
  return b === "available" || b === "allocated";
}

/** Condition defaults to Good until a unit is explicitly marked Damaged. */
export function conditionOf(u: { condition_status?: string | null }): "Good" | "Damaged" {
  return normalizeStatus(u.condition_status) === "damaged" ? "Damaged" : "Good";
}


/** Which date the ageing screens measure from. */
export type AgeBasis = "manufacturing" | "dispatch" | "mrn";

export interface AgeableUnit {
  manufacturing_date?: string | null;
  dispatch_date?: string | null;
  mrn_date?: string | null;
  created_at?: string | null;
}

/**
 * One shared ageing rule, so Aged Stock and the Stock Dashboard always place a
 * unit in the same bucket. The chosen basis wins; when it is missing we fall
 * back to MRN and finally to the date the unit was created.
 */
export function unitAge(u: AgeableUnit, basis: AgeBasis): number | null {
  const primary = basis === "manufacturing" ? u.manufacturing_date : basis === "dispatch" ? u.dispatch_date : u.mrn_date;
  return daysSince(primary ?? u.mrn_date ?? u.created_at);
}
