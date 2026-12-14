export const REGISTRATION_STATUS_OPTIONS = [
  { value: "applied", label: "Applied" },
  { value: "plate_issued", label: "Plate Issued" },
  { value: "registered", label: "Registered" },
  { value: "cancelled", label: "Cancelled" },
];

export const DEFAULT_REGISTRATION_STATUS = "applied";

export const REGISTRATION_STATUS_HINT =
  "Applied = documents submitted to RTO · Plate Issued = permanent number received · Registered = plate fixed & RC book issued";

export function normalizeRegistrationStatus(raw?: string | null): string {
  const v = (raw ?? "").trim().toLowerCase();
  if (!v) return DEFAULT_REGISTRATION_STATUS;
  if (v === "pending" || v === "temp" || v === "temporary" || v === "applied") return "applied";
  if (v === "permanent" || v === "plate_issued" || v === "plate issued") return "plate_issued";
  if (v === "registered" || v === "completed") return "registered";
  if (v === "cancelled" || v === "canceled") return "cancelled";
  return DEFAULT_REGISTRATION_STATUS;
}

export function registrationStatusLabel(raw?: string | null): string {
  const v = normalizeRegistrationStatus(raw);
  return REGISTRATION_STATUS_OPTIONS.find((o) => o.value === v)?.label ?? v;
}
