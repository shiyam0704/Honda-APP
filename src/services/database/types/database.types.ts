export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface AuthUser {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface AuthSession {
  access_token: string;
  refresh_token?: string;
  user: AuthUser;
  [key: string]: unknown;
}

export interface DbError {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
}

export class DbServiceError extends Error {
  readonly code?: string;
  readonly details?: string;
  readonly hint?: string;

  constructor(err: DbError | string) {
    const normalized: DbError = typeof err === "string" ? { message: err } : err;
    super(normalized.message);
    this.name = "DbServiceError";
    this.code = normalized.code;
    this.details = normalized.details;
    this.hint = normalized.hint;
  }
}

export interface ServiceResult<T> {
  ok: boolean;
  data: T | null;
  error: DbError | null;
  count?: number | null;
}

export type MutationResult<T = null> = ServiceResult<T>;

export type FilterOp =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "like"
  | "ilike"
  | "is"
  | "in"
  | "contains"
  | "containedBy"
  | "overlaps"
  | "not"
  | "or";

export interface QueryFilter {
  op: FilterOp;
  column?: string;
  value?: unknown;
  /** Used with `op: "not"` (e.g., operator = "is" | "in" | "eq") */
  notOp?: string;
}

export interface OrderSpec {
  column: string;
  ascending?: boolean;
  nullsFirst?: boolean;
  referencedTable?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface DbResult<T = any> {
  data: T | null;
  error: DbError | null;
  count?: number | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface DbQueryBuilder<T = any> extends PromiseLike<DbResult<T>> {
  select: (columns?: string, options?: Record<string, unknown>) => DbQueryBuilder<T>;
  insert: (values: unknown, options?: Record<string, unknown>) => DbQueryBuilder<T>;
  update: (values: unknown, options?: Record<string, unknown>) => DbQueryBuilder<T>;
  upsert: (values: unknown, options?: Record<string, unknown>) => DbQueryBuilder<T>;
  delete: (options?: Record<string, unknown>) => DbQueryBuilder<T>;
  eq: (column: string, value: unknown) => DbQueryBuilder<T>;
  neq: (column: string, value: unknown) => DbQueryBuilder<T>;
  gt: (column: string, value: unknown) => DbQueryBuilder<T>;
  gte: (column: string, value: unknown) => DbQueryBuilder<T>;
  lt: (column: string, value: unknown) => DbQueryBuilder<T>;
  lte: (column: string, value: unknown) => DbQueryBuilder<T>;
  like: (column: string, pattern: string) => DbQueryBuilder<T>;
  ilike: (column: string, pattern: string) => DbQueryBuilder<T>;
  is: (column: string, value: unknown) => DbQueryBuilder<T>;
  in: (column: string, values: readonly unknown[]) => DbQueryBuilder<T>;
  contains: (column: string, value: unknown) => DbQueryBuilder<T>;
  containedBy: (column: string, value: unknown) => DbQueryBuilder<T>;
  range: (from: number, to: number) => DbQueryBuilder<T>;
  overlaps: (column: string, value: unknown) => DbQueryBuilder<T>;
  textSearch: (column: string, query: string, options?: Record<string, unknown>) => DbQueryBuilder<T>;
  match: (query: Record<string, unknown>) => DbQueryBuilder<T>;
  not: (column: string, operator: string, value: unknown) => DbQueryBuilder<T>;
  or: (filters: string, options?: Record<string, unknown>) => DbQueryBuilder<T>;
  filter: (column: string, operator: string, value: unknown) => DbQueryBuilder<T>;
  order: (
    column: string,
    options?: { ascending?: boolean; nullsFirst?: boolean; referencedTable?: string },
  ) => DbQueryBuilder<T>;
  limit: (count: number, options?: Record<string, unknown>) => DbQueryBuilder<T>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  single: () => Promise<DbResult<any>>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  maybeSingle: () => Promise<DbResult<any>>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [method: string]: any;
}

export interface StorageBucketClient {
  upload: (
    path: string,
    file: unknown,
    options?: Record<string, unknown>,
  ) => Promise<{ data: { path: string } | null; error: DbError | null }>;
  download: (path: string) => Promise<{ data: Blob | null; error: DbError | null }>;
  remove: (paths: string[]) => Promise<{ data: unknown[] | null; error: DbError | null }>;
  createSignedUrl: (
    path: string,
    expiresIn: number,
  ) => Promise<{ data: { signedUrl: string } | null; error: DbError | null }>;
  createSignedUrls: (
    paths: string[],
    expiresIn: number,
  ) => Promise<{
    data: { path: string | null; signedUrl: string; error?: string | null }[] | null;
    error: DbError | null;
  }>;
  getPublicUrl: (path: string) => { data: { publicUrl: string } };
}

export interface AuthAdminClient {
  createUser: (
    attributes: Record<string, unknown>,
  ) => Promise<{ data: { user: AuthUser | null }; error: DbError | null }>;
  getUserById: (uid: string) => Promise<{ data: { user: AuthUser | null }; error: DbError | null }>;
  listUsers: (params?: {
    page?: number;
    perPage?: number;
  }) => Promise<{ data: { users: AuthUser[] }; error: DbError | null }>;
  updateUserById: (
    uid: string,
    attributes: Record<string, unknown>,
  ) => Promise<{ data: { user: AuthUser | null }; error: DbError | null }>;
}

export interface AuthClient {
  getSession: () => Promise<{ data: { session: AuthSession | null }; error: DbError | null }>;
  getUser: (token?: string) => Promise<{ data: { user: AuthUser | null }; error: DbError | null }>;
  signInWithPassword: (credentials: {
    email: string;
    password: string;
  }) => Promise<{ data: { user: AuthUser | null; session: AuthSession | null }; error: DbError | null }>;
  signOut: () => Promise<{ error: DbError | null }>;
  onAuthStateChange: (
    callback: (event: string, session: AuthSession | null) => void,
  ) => { data: { subscription: { unsubscribe: () => void } } };
  startAutoRefresh: () => void;
  stopAutoRefresh: () => void;
  admin: AuthAdminClient;
}

export interface DbClient {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => DbQueryBuilder<any[]>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc: (fn: string, params?: Record<string, unknown>) => DbQueryBuilder<any>;
  auth: AuthClient;
  storage: {
    from: (bucket: string) => StorageBucketClient;
  };
}

/**
 * Explicit column projections for every active Honda App table.
 * Eliminates `SELECT *` across generic CRUD pages, document views, and entity lookups.
 */
export const TABLE_COLUMNS = {
  workspaces:
    "id, name, slug, timezone, is_active, logo_url, logo_path, logo_updated_at, date_format, time_format, theme, color_mode, high_contrast, color_system, created_at, updated_at",
  workspace_members: "workspace_id, user_id, role, created_at",
  workspace_modules: "workspace_id, module_key, enabled",
  role_permissions: "workspace_id, role, permission_key, allowed",
  user_roles: "id, user_id, role",
  profiles: "id, full_name, avatar_url, created_at, updated_at",
  locations: "id, workspace_id, name, code, kind, parent_id, address, active, created_at",
  operational_locations: "id, workspace_id, name, sort_order, active, created_at, updated_at",
  external_dealers: "id, workspace_id, name, is_active, created_at, updated_at",
  departments: "id, workspace_id, name, head, created_at",
  employees:
    "id, workspace_id, name, email, phone, designation, department_id, dealer_id, location_id, joined_at, active, created_at",
  categories: "id, workspace_id, code, name, active, created_at, updated_at",
  vehicle_models: "id, workspace_id, category_id, name, image_url, description, active, created_at, updated_at",
  vehicle_variants: "id, workspace_id, vehicle_model_id, name, active, created_at, updated_at",
  colour_groups: "id, workspace_id, name, active, created_at, updated_at",
  colours: "id, workspace_id, colour_group_id, name, hex, active, created_at, updated_at",
  products:
    "id, workspace_id, sku, name, category, category_id, vehicle_model_id, vehicle_variant_id, colour_group_id, colour_id, unit, photo_url, active, created_at",
  product_offers:
    "id, workspace_id, title, offer_type, benefit_detail, model_ids, discount_amount, start_date, end_date, notes, active, created_at, updated_at",
  product_usps: "id, workspace_id, vehicle_model_id, title, detail, sort_order, created_at, updated_at",
  vehicle_units:
    "id, workspace_id, dealer_id, location_id, sold_location_id, purchase_id, product_id, vehicle_model_id, vehicle_variant_id, colour_id, frame_number, engine_number, battery_number, model_name, model_category, model_variant, colour_name, model_code, type_code, colour_code, mtoc, hsn_code, key_no, vehicle_status, physical_status, sub_status, fitting_status, condition_status, damage_note, manufacturing_date, mrn_date, dispatch_date, received_date, actual_delivery_date, booking_date, booking_status, sold_date, exe_employee_id, exe_name, customer_name, hmsi_load_ref, hmsi_invoice_no, truck_number, transporter_code, transporter_name, plant_code, selling_dealer_code, selling_dealer_name, inventory_location, emission_norms, reference_no, purchase_order_no, gr_no, gr_date, archived_at, created_at, updated_at",
  stock_transfers:
    "id, workspace_id, number, transfer_date, from_dealer_id, from_location_id, to_dealer_id, to_location_id, to_external_dealer_id, status, dispatched_at, dispatched_by, received_at, received_by, note, created_by, created_at, updated_at",
  stock_transfer_items:
    "id, workspace_id, transfer_id, vehicle_unit_id, product_id, quantity, created_at",
  purchase_requests:
    "id, workspace_id, dealer_id, number, period, date, status, remark, created_by, approved_by, approved_at, created_at, updated_at",
  purchase_request_items:
    "id, request_id, workspace_id, product_id, vehicle_model_id, vehicle_variant_id, colour_id, quantity, note, created_at",
  purchase_orders:
    "id, workspace_id, dealer_id, purchase_request_id, load_plan_id, number, supplier, date, status, remark, created_by, approved_by, approved_at, created_at, updated_at",
  purchase_order_items:
    "id, order_id, workspace_id, product_id, vehicle_model_id, vehicle_variant_id, colour_id, quantity, note, created_at",
  load_plans:
    "id, workspace_id, dealer_id, purchase_request_id, purchase_order_id, number, planned_date, plan_group, source_file, carrier, status, remark, created_by, approved_by, approved_at, created_at, updated_at",
  load_plan_items:
    "id, load_plan_id, workspace_id, product_id, vehicle_model_id, vehicle_variant_id, colour_id, option_code, model_name, variant_name, colour_name, quantity, note, created_at",
  purchases:
    "id, workspace_id, dealer_id, location_id, load_plan_id, purchase_order_id, number, reference, supplier, date, status, received_at, notes, created_by, created_at, updated_at",
  purchase_items:
    "id, purchase_id, workspace_id, product_id, vehicle_model_id, vehicle_variant_id, colour_id, quantity, note, created_at",
  purchase_number_config:
    "id, workspace_id, dealer_id, doc_type, prefix, next_seq, created_at, updated_at",
  purchase_approval_config:
    "id, workspace_id, dealer_id, doc_type, approver_roles, created_at, updated_at",
  customers:
    "id, workspace_id, dealer_id, name, mobile, alt_mobile, email, gender, date_of_birth, marriage_date, relative_name, relation, customer_category, address_line1, address_line2, city, state, zip, country, temp_address_line1, temp_address_line2, temp_city, temp_state, temp_zip, notes, created_at, updated_at",
  financiers: "id, workspace_id, name, contact_name, phone, active, created_at, updated_at",
  hypothecations: "id, workspace_id, name, contact_name, phone, active, created_at, updated_at",
  insurance_agencies: "id, workspace_id, name, contact_name, phone, active, created_at, updated_at",
  leads:
    "id, workspace_id, name, contact, email, source, stage, notes, dealer_id, location_id, customer_id, executive_employee_id, vehicle_model_id, vehicle_variant_id, colour_id, created_at",
  lead_enquiries:
    "id, workspace_id, enquiry_no, lead_id, dealer_id, location_id, executive_employee_id, enquiry_date, enquiry_status, enquiry_category, customer_name, mobile, model_name, variant_name, colour_name, source, executive_name, next_followup_date, followup_count, last_followup_date, raw, created_at, updated_at",
  lead_enquiry_imports: "id, workspace_id, file_name, row_count, summary, created_by, created_at",
  call_record_uploads:
    "id, workspace_id, file_name, file_size, rows_read, rows_inserted, rows_skipped, rows_invalid, date_from, date_to, status, error_message, uploaded_by, created_at",
  call_records:
    "id, workspace_id, upload_id, unique_id, call_date, call_date_ymd, salesperson_name, salesperson_code, salesperson_phone, employee_id, customer_name, customer_phone, customer_phone_norm, call_type, call_status, duration_seconds, recording_url, notes, raw, created_at",
  sales_bookings:
    "id, workspace_id, number, booking_date, expected_delivery_date, customer_id, customer_name, customer_phone, customer_email, lead_id, dealer_id, location_id, vehicle_variant_id, colour_id, vehicle_unit_id, status, notes, booked_by, booked_by_employee_id, archived_at, created_at, updated_at",
  sales_allocations:
    "id, workspace_id, number, allocation_date, booking_id, vehicle_unit_id, customer_id, customer_name, customer_phone, customer_engagement, dealer_id, location_id, vehicle_model_id, vehicle_variant_id, colour_id, frame_number, engine_number, status, notes, created_by, booked_by_employee_id, archived_at, created_at, updated_at",
  sales_invoices:
    "id, workspace_id, number, invoice_date, booking_id, allocation_id, customer_id, customer_name, customer_phone, customer_email, dealer_id, location_id, vehicle_unit_id, purchase_type, financier, hypothecation, reference_no, booklet_number, pdsa_given, riding_trainer_experienced, area_incharge, division_area, network_name, insurance_name, insurance_start_date, insurance_end_date, exe_name, booked_by_employee_id, credit_status, status, notes, archived_at, created_at, updated_at",
  sales_insurances:
    "id, workspace_id, number, policy_number, insurance_date, cover_start_date, cover_end_date, agency_name, agent_name, agent_phone, premium_amount, policy_type, invoice_id, vehicle_unit_id, customer_id, customer_name, dealer_id, location_id, chassis_no, engine_no, booked_by_employee_id, status, notes, archived_at, created_at, updated_at",
  sales_registrations:
    "id, workspace_id, number, registration_date, invoice_id, customer_id, customer_name, dealer_id, location_id, vehicle_unit_id, chassis_no, engine_no, temp_reg_no, permanent_reg_no, rto_office, status, notes, booked_by_employee_id, archived_at, created_at, updated_at",
  tasks:
    "id, workspace_id, title, description, priority, status, due_date, due_time, recurrence, department_id, assigned_to, assigned_by, created_by, completed_at, created_at, updated_at",
  task_subtasks: "id, task_id, title, is_completed, sort_order, completed_at, created_at, updated_at",
  audit_events:
    "id, workspace_id, entity_type, entity_id, action, actor_id, actor_email, before_data, after_data, summary, created_at",
} as const;

export type KnownTable = keyof typeof TABLE_COLUMNS;

export function columnsForTable(table: string): string {
  if (table in TABLE_COLUMNS) {
    return TABLE_COLUMNS[table as KnownTable];
  }
  return "id, workspace_id, created_at";
}
