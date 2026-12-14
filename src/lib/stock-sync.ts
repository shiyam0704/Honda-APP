import type { SupplierRow } from "@/lib/supplier-import";
import { ymd } from "@/lib/dashboard";
import { describeUnmatchedProduct } from "@/lib/product-match";
import { normalizeOperationalLocation } from "@/lib/operational-locations";

/** Shape of a vehicle unit already stored in the app, as read for a sync. */
export interface ExistingUnit {
  id: string;
  frame_number: string | null;
  engine_number: string | null;
  location_id: string | null;
  dealer_id: string | null;
  vehicle_status: string | null;
  booking_date: string | null;
  booking_status: string | null;
  exe_name: string | null;
  exe_employee_id: string | null;
  customer_name: string | null;
  sub_status: string | null;
  sold_date: string | null;
  mrn_date: string | null;
  dispatch_date: string | null;
  manufacturing_date: string | null;
  hmsi_load_ref: string | null;
  received_date: string | null;
  fitting_status?: string | null;
  physical_status?: string | null;
}

export interface ProductLike {
  id: string;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
}

export interface SyncContext {
  /** Every unit in the file goes to In Transit when the user picked that branch option. */
  forceTransit: boolean;
  /** Fallback branch uuid when the file's LOCATION cannot be matched. */
  branchUuid: string | null;
  locationNames: Map<string, string>;
  /** Matches an uploaded row to a catalogue product (model + variant + colour). */
  resolveProduct: (row: SupplierRow) => ProductLike | undefined;
  resolveLocation: (locationText: string) => string | null;
  resolveEmployee: (name: string) => string | null;
}

export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

export interface UpdatedUnit {
  unit: ExistingUnit;
  row: SupplierRow;
  changes: FieldChange[];
  patch: Record<string, unknown>;
}

export interface SyncDiff {
  created: SupplierRow[];
  updated: UpdatedUnit[];
  unchanged: number;
  missing: ExistingUnit[];
  problems: { row: SupplierRow; reason: string }[];
  /** How many rows in the file land as In Transit (no branch yet). */
  inTransit: number;
}

export const normKey = (s: string) =>
  (s ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");

export const normName = (s: string) =>
  (s ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function isTransitRow(r: SupplierRow, forceTransit: boolean): boolean {
  // HMSI exports keep the real movement state in "Physical Status"; "Vehicle Status"
  // stays "Available" until the unit is sold, so it must not decide transit alone.
  return (
    forceTransit ||
    /transit/i.test(r.physical_status ?? "") ||
    /transit/i.test(r.vehicle_status ?? "") ||
    /transit/i.test(r.location_text ?? "")
  );
}

/**
 * A sold date may only come from a row that actually says the bike is sold.
 * HMSI stock exports carry their own dispatch "Invoice Date", which used to be
 * read as the sale date and stamped brand-new in-transit bikes as sold.
 */
export function soldDateFor(r: SupplierRow, transit: boolean): string | null {
  if (transit) return null;
  const says = `${r.vehicle_status ?? ""} ${r.booking_status ?? ""} ${r.sub_status ?? ""}`;
  if (!/sold|retail|deliver/i.test(says)) return null;
  return r.sold_date || null;
}

const eq = (a: unknown, b: unknown) => {
  const na = a == null || a === "" ? null : String(a).trim();
  const nb = b == null || b === "" ? null : String(b).trim();
  return na === nb;
};

/**
 * Compare an uploaded opening-stock file against the units already stored.
 * Matching is by frame number (engine number as fallback). Nothing is written
 * here — the caller applies the returned `created` / `updated` sets.
 */
export function diffStockFile(
  rows: SupplierRow[],
  existing: ExistingUnit[],
  ctx: SyncContext,
): SyncDiff {
  const byFrame = new Map<string, ExistingUnit>();
  const byEngine = new Map<string, ExistingUnit>();
  existing.forEach((u) => {
    if (u.frame_number) byFrame.set(normKey(u.frame_number), u);
    if (u.engine_number) byEngine.set(normKey(u.engine_number), u);
  });

  const created: SupplierRow[] = [];
  const updated: UpdatedUnit[] = [];
  const problems: { row: SupplierRow; reason: string }[] = [];
  const seenInFile = new Set<string>();
  const matchedIds = new Set<string>();
  let unchanged = 0;
  let inTransit = 0;

  const locLabel = (id: string | null) =>
    id ? ctx.locationNames.get(id) ?? "Unknown branch" : "In Transit";

  for (const r of rows) {
    const frameKey = normKey(r.frame_number);
    if (!frameKey) { problems.push({ row: r, reason: "No frame number" }); continue; }
    if (seenInFile.has(frameKey)) { problems.push({ row: r, reason: "Duplicate frame number within the file" }); continue; }
    seenInFile.add(frameKey);

    const match = byFrame.get(frameKey) ?? (r.engine_number ? byEngine.get(normKey(r.engine_number)) : undefined);
    const flaggedTransit = isTransitRow(r, ctx.forceTransit);
    const mappedLoc = !flaggedTransit && r.location_text ? ctx.resolveLocation(r.location_text) : null;
    const targetLoc = flaggedTransit ? null : mappedLoc ?? ctx.branchUuid ?? null;
    // No branch to land in means the unit is still on the road, whatever the file's status column says.
    const transit = flaggedTransit || targetLoc == null;
    const exeId = r.exe_name ? ctx.resolveEmployee(r.exe_name) : null;
    if (transit) inTransit += 1;

    if (!match) {
      if (!ctx.resolveProduct(r)) {
        problems.push({ row: r, reason: `No product for "${describeUnmatchedProduct(r)}" — add it in Products first` });
        continue;
      }
      created.push(r);
      continue;
    }

    matchedIds.add(match.id);

    const changes: FieldChange[] = [];
    const patch: Record<string, unknown> = {};
    const put = (field: string, label: string, from: unknown, to: unknown, fmt?: (v: unknown) => string) => {
      if (eq(from, to)) return;
      const f = fmt ?? ((v: unknown) => (v == null || v === "" ? "—" : String(v)));
      changes.push({ field: label, from: f(from), to: f(to) });
      patch[field] = to === "" ? null : to;
    };

    put("location_id", "Location", match.location_id, targetLoc, (v) => locLabel((v as string | null) ?? null));
    put("vehicle_status", "Vehicle status", match.vehicle_status, transit ? "In Transit" : "Available");
    if (transit) put("physical_status", "Physical status", match.physical_status ?? null, "In Transit");
    put("booking_date", "Booking date", match.booking_date, r.booking_date || null);
    put("booking_status", "Booking status", match.booking_status, r.booking_status || null);
    put("customer_name", "Customer", match.customer_name, r.customer_name || null);
    put("sub_status", "Sub status", match.sub_status, r.sub_status || null);
    if (r.fitting_status) put("fitting_status", "Fitting", match.fitting_status ?? null, r.fitting_status);
    put("sold_date", "Sold date", match.sold_date, soldDateFor(r, transit) ?? match.sold_date ?? null);
    // Dispatch/load details are stamped once. A later file may fill a blank, but it
    // never silently re-writes a value the unit already carries — differences are
    // surfaced in Stock Reconciliation instead.
    put("mrn_date", "MRN date", match.mrn_date, match.mrn_date || r.mrn_date || null);
    put("dispatch_date", "Dispatch date", match.dispatch_date, match.dispatch_date || r.dispatch_date || null);
    put("manufacturing_date", "Manufacturing date", match.manufacturing_date, match.manufacturing_date || r.manufacturing_date || null);
    put("hmsi_load_ref", "Load reference", match.hmsi_load_ref, match.hmsi_load_ref || r.hmsi_load_ref || null);

    if (r.exe_name) {
      put("exe_name", "Executive", match.exe_name, r.exe_name);
      if (exeId) put("exe_employee_id", "Executive link", match.exe_employee_id, exeId, () => "linked employee");
    }
    if (r.engine_number) put("engine_number", "Engine number", match.engine_number, r.engine_number);

    // Leaving In Transit stamps a received date when the file does not carry one.
    if (!transit && match.location_id == null && targetLoc && !match.received_date) {
      patch["received_date"] = r.mrn_date || ymd(new Date());
      changes.push({ field: "Received date", from: "—", to: String(patch["received_date"]) });
    }
    // Going back on the road clears the received stamp.
    if (transit && match.received_date) {
      patch["received_date"] = null;
      changes.push({ field: "Received date", from: String(match.received_date), to: "—" });
    }

    if (changes.length === 0) unchanged += 1;
    else updated.push({ unit: match, row: r, changes, patch });
  }

  const missing = existing.filter((u) => !matchedIds.has(u.id));

  return { created, updated, unchanged, missing, problems, inTransit };
}

/** Row payload for inserting one vehicle unit — shared by the importer and the sync. */
export function buildUnitRow(
  r: SupplierRow,
  opts: {
    workspaceId: string;
    dealerId: string;
    purchaseId: string | null;
    product: ProductLike;
    transit: boolean;
    locationId: string | null;
    exeEmployeeId: string | null;
    /** Catalogue colour matching the file's colour name; wins over the product's colour. */
    colourId?: string | null;
  },
) {
  const { workspaceId, dealerId, purchaseId, product, transit, locationId, exeEmployeeId } = opts;
  return {
    workspace_id: workspaceId,
    dealer_id: dealerId,
    location_id: transit ? null : locationId,
    purchase_id: purchaseId,
    product_id: product.id,
    vehicle_model_id: product.vehicle_model_id,
    vehicle_variant_id: product.vehicle_variant_id,
    // The file's colour is the truth; the product's colour is only a fallback.
    colour_id: opts.colourId ?? product.colour_id,


    frame_number: r.frame_number,
    engine_number: r.engine_number || null,
    model_name: r.model_name || null,
    model_category: r.model_category || null,
    model_variant: r.model_variant || null,
    colour_name: r.colour_name || null,
    model_code: r.model_code || null,
    type_code: r.type_code || null,
    colour_code: r.colour_code || null,
    mtoc: r.mtoc || null,
    hsn_code: r.hsn_code || null,
    key_no: r.key_no || null,
    vehicle_status: transit ? "In Transit" : "Available",
    physical_status: transit ? "In Transit" : r.physical_status || null,
    manufacturing_date: r.manufacturing_date || null,
    mrn_date: r.mrn_date || null,
    dispatch_date: r.dispatch_date || null,
    actual_delivery_date: r.actual_delivery_date || null,
    hmsi_load_ref: r.hmsi_load_ref || null,
    hmsi_invoice_no: r.hmsi_invoice_no || null,
    truck_number: r.truck_number || null,
    transporter_code: r.transporter_code || null,
    transporter_name: r.transporter_name || null,
    plant_code: r.plant_code || null,
    selling_dealer_code: r.selling_dealer_code || null,
    selling_dealer_name: r.selling_dealer_name || null,
    inventory_location: normalizeOperationalLocation(r.inventory_location),
    emission_norms: r.emission_norms || null,
    reference_no: r.reference_no || null,
    purchase_order_no: r.purchase_order_no || null,
    gr_no: r.gr_no || null,
    gr_date: r.gr_date || null,
    exe_name: r.exe_name || null,
    exe_employee_id: exeEmployeeId,
    customer_name: r.customer_name || null,
    fitting_status: r.fitting_status || null,
    booking_date: r.booking_date || null,
    booking_status: r.booking_status || null,
    sub_status: r.sub_status || null,
    sold_date: soldDateFor(r, transit),
    received_date: transit ? null : r.mrn_date || null,
    raw: r.raw,
  };
}
