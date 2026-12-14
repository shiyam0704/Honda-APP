export type AllocationUnitLocation = {
  location_id?: string | null;
};

/** An allocated unit is no longer part of the In Transit quantity. */
export function allocatedUnitStatusPatch() {
  return {
    vehicle_status: "allocated",
    physical_status: "Allocated",
  } as const;
}

/** Releasing an allocation restores the unit to its physical stock stage. */
export function releasedUnitStatusPatch(unit: AllocationUnitLocation) {
  const received = Boolean(unit.location_id);
  return received
    ? { vehicle_status: "available", physical_status: "Available" } as const
    : { vehicle_status: "In Transit", physical_status: "In Transit" } as const;
}

/** Full release: stock stage plus no executive, customer, booking or sold marker left. */
export function releasedUnitFullPatch(unit: AllocationUnitLocation) {
  return {
    ...releasedUnitStatusPatch(unit),
    sub_status: null,
    sold_date: null,
    sold_location_id: null,
    exe_employee_id: null,
    exe_name: null,
    customer_name: null,
    booking_status: null,
    booking_date: null,
  };
}

/** Every stock surface that must update immediately after allocation changes. */
export const STOCK_QUERY_KEYS: readonly unknown[][] = [
  ["vehicle_units"],
  ["vehicle_units-stock"],
  ["stock-dash-units"],
  ["dashboard-counts"],
  ["dash"],
];
const DEAD = ["cancelled", "canceled", "void", "voided"];

/**
 * Removing a record may only return its vehicle to stock when the record was
 * still live and nothing else (another live invoice/allocation) holds the unit.
 * Deleting an old, already-cancelled invoice must never un-sell a vehicle.
 */
export function shouldReleaseUnit(recordStatus: string | null | undefined, unitHeldElsewhere: boolean): boolean {
  if (unitHeldElsewhere) return false;
  if (recordStatus === undefined) return true; // status unknown: caller already validated it was live
  return !DEAD.includes((recordStatus ?? "").trim().toLowerCase());
}
