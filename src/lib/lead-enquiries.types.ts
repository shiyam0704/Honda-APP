/** Shape of an imported enquiry row as read by the Leads pages. */
export interface EnquiryRow {
  id: string;
  enquiry_no: string;
  customer_name: string | null;
  mobile: string | null;
  mobile_norm: string | null;
  sales_cycle: string | null;
  enquiry_date: string | null;
  quotation_date: string | null;
  booking_date: string | null;
  invoiced_date: string | null;
  division_name: string | null;
  dealer_id: string | null;
  location_id: string | null;
  dse_name: string | null;
  dse_code: string | null;
  dse_employee_id: string | null;
  sales_team: string | null;
  enquiry_source: string | null;
  classification: string | null;
  purchase_type: string | null;
  financier: string | null;
  model_name: string | null;
  model_variant: string | null;
  colour_name: string | null;
  reason_for_closure: string | null;
  follow_up_count: number | null;
  last_follow_up_date: string | null;
  next_follow_up_date: string | null;
  enquiry_status: string | null;
  enquiry_type: string | null;
  address_line1: string | null;
  address_line2: string | null;
  captured_lead_id: string | null;
}
