const CATEGORY_ALIASES: Record<string, string> = {
  mc: "Motorcycle",
  motorcycle: "Motorcycle",
  motorcycles: "Motorcycle",
  mh: "Motorcycle",
  sc: "Scooter",
  scooter: "Scooter",
  scooters: "Scooter",
  ev: "Electric Vehicle",
  "electric vehicle": "Electric Vehicle",
  "electric vehicles": "Electric Vehicle",
};

/**
 * Converts factory option codes and catalogue labels to one display value.
 * Unknown legacy values are retained rather than assigned to the wrong type.
 */
export function normalizeVehicleCategory(value: string | null | undefined): string {
  const original = (value ?? "").trim();
  if (!original) return "";
  return CATEGORY_ALIASES[original.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ")] ?? original;
}