export type LeadRecord = {
  id: string;
  name: string;
  contact: string | null;
  email: string | null;
  source: string | null;
  stage: string;
  owner: string | null;
  notes: string | null;
  follow_up_date: string | null;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  customer_id?: string | null;
  executive_employee_id?: string | null;
  sales_team_employee_id?: string | null;
  enquiry_no?: string | null;
  sales_cycle?: string | null;
  classification?: string | null;
  buying_time_frame?: string | null;
  purchase_type?: string | null;
  financier?: string | null;
  closure_reason?: string | null;
  customer_type?: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  demo_done?: boolean | null;
  quotation_date?: string | null;
  booking_date?: string | null;
  invoiced_date?: string | null;
  lost_date?: string | null;
};

/** Full label map — booking/invoiced are set automatically, kept for display. */
export const SALES_CYCLES = [
  { value: "enquiry", label: "Enquiry" },
  { value: "quotation", label: "Quotation" },
  { value: "booking", label: "Booking" },
  { value: "invoiced", label: "Invoiced" },
  { value: "lost", label: "Lost" },
];

/** Stages a user may pick by hand. */
export const SELECTABLE_SALES_CYCLES = SALES_CYCLES.filter(
  (c) => c.value !== "booking" && c.value !== "invoiced",
);

/** Selectable stages, plus the record's current stage when it is an automatic one. */
export function cycleOptions(current?: string | null) {
  if (current && !SELECTABLE_SALES_CYCLES.some((c) => c.value === current)) {
    const legacy = SALES_CYCLES.find((c) => c.value === current);
    if (legacy) return [...SELECTABLE_SALES_CYCLES, legacy];
  }
  return SELECTABLE_SALES_CYCLES;
}

/** leads.stage kept in sync with the sales cycle so the Kanban keeps working. */
export function stageForCycle(cycle: string): string {
  switch (cycle) {
    case "quotation":
      return "qualified";
    case "booking":
    case "invoiced":
      return "won";
    case "lost":
      return "lost";
    default:
      return "new";
  }
}
