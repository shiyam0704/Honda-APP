import { writeWorkbook } from "@/components/app/ImportExportBar";
import { ymd } from "@/lib/dashboard";

export interface LeadExportRow extends Record<string, unknown> {
  "Created date": string;
  "Enquiry no.": string;
  Customer: string;
  Mobile: string;
  Model: string;
  Variant: string;
  Colour: string;
  Executive: string;
  Dealer: string;
  Branch: string;
  Stage: string;
  Source: string;
  "Next follow-up": string;
  Status: string;
}

export const LEAD_COLUMNS: string[] = [
  "Created date", "Enquiry no.", "Customer", "Mobile", "Model", "Variant", "Colour",
  "Executive", "Dealer", "Branch", "Stage", "Source", "Next follow-up", "Status",
];

export function downloadLeadsXlsx(rows: LeadExportRow[]) {
  writeWorkbook(`leads-${ymd(new Date())}.xlsx`, [{ name: "Leads", rows, header: LEAD_COLUMNS }]);
}

export interface BookingExportRow extends Record<string, unknown> {
  "Booking date": string;
  "Expected delivery date": string;
  "Booking no.": string;
  Customer: string;
  Mobile: string;
  Model: string;
  Variant: string;
  Colour: string;
  Executive: string;
  Dealer: string;
  Branch: string;
  Status: string;
  "Allocated frame no.": string;
  "Allocation status": string;
}

export const BOOKING_COLUMNS: string[] = [
  "Booking date", "Expected delivery date", "Booking no.", "Customer", "Mobile", "Model", "Variant", "Colour",
  "Executive", "Dealer", "Branch", "Status", "Allocated frame no.", "Allocation status",
];

export function downloadBookingsXlsx(rows: BookingExportRow[]) {
  writeWorkbook(`bookings-${ymd(new Date())}.xlsx`, [{ name: "Bookings", rows, header: BOOKING_COLUMNS }]);
}

export interface AllocationExportRow extends Record<string, unknown> {
  "Allocation date": string;
  "Allocation no.": string;
  Customer: string;
  Mobile: string;
  Model: string;
  Variant: string;
  Colour: string;
  "Frame no.": string;
  "Engine no.": string;
  Executive: string;
  Dealer: string;
  Branch: string;
  Status: string;
  "Customer engagement": string;
}

export const ALLOCATION_COLUMNS: string[] = [
  "Allocation date", "Allocation no.", "Customer", "Mobile", "Model", "Variant", "Colour",
  "Frame no.", "Engine no.", "Executive", "Dealer", "Branch", "Status", "Customer engagement",
];

export function downloadAllocationsXlsx(rows: AllocationExportRow[]) {
  writeWorkbook(`allocations-${ymd(new Date())}.xlsx`, [
    { name: "Allocations", rows, header: ALLOCATION_COLUMNS },
  ]);
}
