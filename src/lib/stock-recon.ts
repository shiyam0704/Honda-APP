import type { SupplierRow } from "@/lib/supplier-import";
import { isTransitRow, normKey, normName } from "@/lib/stock-sync";
import { isInTransit, isInStock } from "@/lib/stock-fields";
import { ymd } from "@/lib/dashboard";

/** Minimal unit shape needed to reconcile an opening-stock file. */
export interface ReconUnit {
  id: string;
  frame_number: string | null;
  engine_number?: string | null;
  model_name: string | null;
  model_variant: string | null;
  colour_name: string | null;
  colour_id?: string | null;
  manufacturing_date?: string | null;
  dispatch_date?: string | null;
  location_id: string | null;
  inventory_location?: string | null;
  vehicle_status: string | null;
  physical_status: string | null;
  received_date: string | null;
  hmsi_load_ref?: string | null;
}


/** Validate identifiers before a missing unit is offered for creation. */
export function stockImportIdentifierIssues(
  file: SupplierRow[],
  units: Pick<ReconUnit, "frame_number" | "engine_number">[],
): Map<string, string> {
  const issues = new Map<string, string>();
  const frameCounts = new Map<string, number>();
  const engineCounts = new Map<string, number>();
  const existingEngines = new Set(
    units.map((unit) => normKey(unit.engine_number ?? "")).filter(Boolean),
  );

  file.forEach((row) => {
    const frame = normKey(row.frame_number);
    const engine = normKey(row.engine_number);
    if (frame) frameCounts.set(frame, (frameCounts.get(frame) ?? 0) + 1);
    if (engine) engineCounts.set(engine, (engineCounts.get(engine) ?? 0) + 1);
  });

  file.forEach((row) => {
    const frame = normKey(row.frame_number);
    const engine = normKey(row.engine_number);
    if (!frame) return;
    if (!engine) issues.set(frame, "Engine number is missing in the file");
    else if ((frameCounts.get(frame) ?? 0) > 1) issues.set(frame, "Duplicate frame number in the file");
    else if ((engineCounts.get(engine) ?? 0) > 1) issues.set(frame, "Duplicate engine number in the file");
    else if (existingEngines.has(engine)) issues.set(frame, "Engine number already belongs to another unit in the app");
  });

  return issues;
}

export type StockDiffKind =
  | "status" | "branch" | "spot" | "load" | "colour" | "mfg" | "dispatch" | "missing" | "extra" | "committed";

export interface StockDiffRow {
  key: string;
  kind: StockDiffKind;
  frame: string;
  model: string;
  /** What the uploaded file says. */
  fileValue: string;
  /** What the app currently holds. */
  appValue: string;
  unitId: string | null;
  patch: Record<string, unknown> | null;
  /** Present on "missing" rows: the file row to create the unit from. */
  create?: SupplierRow | null;
  applyable: boolean;
  note?: string;
}

export interface StockReconResult {
  rows: StockDiffRow[];
  fileCount: number;
  appCount: number;
  matched: number;
  unchanged: number;
}

export const STOCK_KIND_LABELS: Record<StockDiffKind, string> = {
  status: "Status mismatch",
  branch: "Branch mismatch",
  spot: "Operational location differs",
  load: "Load reference differs",
  colour: "Colour differs",
  mfg: "Manufacturing date differs",
  dispatch: "Dispatch date differs",
  missing: "Missing in app — can be added",
  extra: "In app, not in file — review only",
  committed: "Sold / allocated — review only",
};



export interface StockReconContext {
  /** Map a file LOCATION text to a branch uuid, or null when it cannot be matched. */
  resolveLocation: (text: string) => string | null;
  /** Human label for a branch uuid. */
  locationLabel: (id: string | null) => string;
  /** Returns a reason string when the unit is committed to a customer, else null. */
  committedReason: (unit: ReconUnit) => string | null;
  /**
   * Map the file's Inventory Location text to a managed operational spot name
   * (Showroom Display, PDI Damage…), or null when it is not a known spot.
   */
  resolveSpot?: (text: string) => string | null;
  /** Catalogue colour uuid for a colour name in the file, or null. */
  resolveColour?: (name: string) => string | null;
  /**
   * A unit carrying a live invoice has left stock, so its absence from the file
   * is expected and must not be reported as a difference.
   */
  hasLiveInvoice?: (unit: ReconUnit) => boolean;
  /**
   * Returns a reason string when a frame that is absent from the app cannot be
   * created yet (unknown product, unmatched branch…), else null.
   */
  createBlockedReason?: (row: SupplierRow) => string | null;
  /** Today's date (yyyy-mm-dd), injectable for tests. */
  today?: string;
}


const describe = (u: ReconUnit) =>
  [u.model_name, u.model_variant, u.colour_name].filter(Boolean).join(" · ") || "—";

const describeRow = (r: SupplierRow) =>
  [r.model_name || r.product_name, r.model_variant, r.colour_name].filter(Boolean).join(" · ") || "—";

/**
 * Compare an uploaded HMSI stock file against the units the app holds for one
 * dealer. Pure — nothing is written; the caller applies the rows the user ticks.
 */
export function reconcileStock(
  file: SupplierRow[],
  units: ReconUnit[],
  ctx: StockReconContext,
): StockReconResult {
  const today = ctx.today ?? ymd(new Date());
  const byFrame = new Map<string, ReconUnit>();
  units.forEach((u) => { if (u.frame_number) byFrame.set(normKey(u.frame_number), u); });

  const rows: StockDiffRow[] = [];
  const seen = new Set<string>();
  let matched = 0;
  let unchanged = 0;

  for (const r of file) {
    const key = normKey(r.frame_number);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const unit = byFrame.get(key);
    if (!unit) {
      const blocked = ctx.createBlockedReason?.(r) ?? null;
      rows.push({
        key, kind: "missing", frame: r.frame_number, model: describeRow(r),
        fileValue: isTransitRow(r, false) ? "In Transit" : r.location_text || "On floor",
        appValue: "Not in app", unitId: null, patch: null,
        create: blocked ? null : r,
        applyable: !blocked,
        note: blocked ?? "Applying adds this unit to app stock",
      });
      continue;
    }
    matched += 1;

    const committed = ctx.committedReason(unit);
    const fileTransit = isTransitRow(r, false);
    const appTransit = isInTransit(unit.vehicle_status);
    // The file's Inventory Location column carries either a branch name or an
    // operational spot (Showroom Display, PDI Damage…). A branch name there
    // means the bike simply sits at that branch with no special spot.
    const invText = (r.inventory_location || "").trim();
    const invBranch = invText ? ctx.resolveLocation(invText) : null;
    const invSpot = invText && !invBranch ? (ctx.resolveSpot?.(invText) ?? null) : null;
    const targetLoc = fileTransit
      ? null
      : ((r.location_text ? ctx.resolveLocation(r.location_text) : null) ?? invBranch);
    const targetSpot: string | undefined = fileTransit
      ? undefined
      : (invBranch ? "" : (invSpot ?? undefined));

    let kind: StockDiffKind | null = null;
    let patch: Record<string, unknown> | null = null;
    let fileValue = "";
    let appValue = "";
    let note: string | undefined;

    if (fileTransit !== appTransit) {
      kind = "status";
      fileValue = fileTransit ? "In Transit" : ctx.locationLabel(targetLoc) || "On floor";
      appValue = appTransit ? "In Transit" : ctx.locationLabel(unit.location_id);
      if (fileTransit) {
        patch = {
          vehicle_status: "In Transit", physical_status: "In Transit",
          location_id: null, received_date: null,
        };
      } else if (targetLoc) {
        patch = {
          vehicle_status: "Available", physical_status: "Available",
          location_id: targetLoc, received_date: unit.received_date || r.mrn_date || today,
        };
      } else {
        note = `Branch "${r.location_text || "—"}" not matched`;
      }
    } else if (!fileTransit && targetLoc && targetLoc !== unit.location_id) {
      kind = "branch";
      fileValue = ctx.locationLabel(targetLoc);
      appValue = ctx.locationLabel(unit.location_id);
      patch = { location_id: targetLoc };
    } else if (!fileTransit && !targetLoc && r.location_text) {
      // Unmatched branch text is worth surfacing, but nothing can be applied.
      const label = ctx.locationLabel(unit.location_id);
      if (label.toLowerCase() !== r.location_text.trim().toLowerCase()) {
        kind = "branch";
        fileValue = r.location_text;
        appValue = label;
        note = "Branch name in the file does not match any location";
      }
    }

    // Load reference is stamped once by the transit upload; a later file that
    // disagrees is shown here so it can be applied deliberately, never silently.
    const fileLoad = (r.hmsi_load_ref || "").trim();
    const appLoad = (unit.hmsi_load_ref || "").trim();
    let extraDiffs = 0;
    if (fileLoad && fileLoad.toLowerCase() !== appLoad.toLowerCase()) {
      extraDiffs += 1;
      rows.push({
        key: `${key}:load`, kind: "load", frame: r.frame_number, model: describe(unit),
        fileValue: fileLoad, appValue: appLoad || "—", unitId: unit.id,
        patch: { hmsi_load_ref: fileLoad },
        applyable: true,
        note: appLoad ? "Applying replaces the stored load reference" : undefined,
      });
    }

    // The file is the manufacturer's record, so its colour and dates win once
    // the user ticks the row.
    const fileColour = (r.colour_name || "").trim();
    const appColour = (unit.colour_name || "").trim();
    if (fileColour && normName(fileColour) !== normName(appColour)) {
      extraDiffs += 1;
      const colourId = ctx.resolveColour?.(fileColour) ?? null;
      const patchColour: Record<string, unknown> = { colour_name: fileColour };
      if (colourId) patchColour.colour_id = colourId;
      if (r.colour_code) patchColour.colour_code = r.colour_code;
      rows.push({
        key: `${key}:colour`, kind: "colour", frame: r.frame_number, model: describe(unit),
        fileValue: fileColour, appValue: appColour || "—", unitId: unit.id,
        patch: committed ? null : patchColour,
        applyable: !committed,
        note: committed ?? (colourId ? undefined : "Colour is not in the colour list yet — only the name is corrected"),
      });
    }

    const dateDiffs: Array<[StockDiffKind, string, string, string]> = [
      ["mfg", "manufacturing_date", (r.manufacturing_date || "").trim(), (unit.manufacturing_date || "").trim()],
      ["dispatch", "dispatch_date", (r.dispatch_date || "").trim(), (unit.dispatch_date || "").trim()],
    ];
    for (const [dkind, field, fileDate, appDate] of dateDiffs) {
      if (!fileDate || fileDate === appDate) continue;
      extraDiffs += 1;
      rows.push({
        key: `${key}:${dkind}`, kind: dkind, frame: r.frame_number, model: describe(unit),
        fileValue: fileDate, appValue: appDate || "—", unitId: unit.id,
        patch: committed ? null : { [field]: fileDate },
        applyable: !committed,
        note: committed ?? undefined,
      });
    }

    const appSpot = (unit.inventory_location || "").trim();
    if (targetSpot !== undefined && normName(targetSpot) !== normName(appSpot)) {
      extraDiffs += 1;
      rows.push({
        key: `${key}:spot`, kind: "spot", frame: r.frame_number, model: describe(unit),
        fileValue: targetSpot || "Default (same location)",
        appValue: appSpot || "Default (same location)",
        unitId: unit.id,
        patch: { inventory_location: targetSpot || null },
        applyable: true,
      });
    }

    if (!kind) { if (!extraDiffs) unchanged += 1; continue; }



    if (committed) {
      rows.push({
        key, kind: "committed", frame: r.frame_number, model: describe(unit),
        fileValue, appValue, unitId: unit.id, patch: null, applyable: false,
        note: committed,
      });
      continue;
    }

    rows.push({
      key, kind, frame: r.frame_number, model: describe(unit),
      fileValue, appValue, unitId: unit.id, patch,
      applyable: patch != null, note,
    });
  }

  // Units the app still counts as stock but the file does not list at all.
  // These are shown for review only — nothing is ever written off from here.
  for (const u of units) {
    const key = u.frame_number ? normKey(u.frame_number) : "";
    if (!key || seen.has(key)) continue;
    if (!isInStock(u.vehicle_status)) continue;
    // An invoiced bike has left stock even if its status was never updated.
    if (ctx.hasLiveInvoice?.(u)) continue;
    const committed = ctx.committedReason(u);
    rows.push({
      key, kind: committed ? "committed" : "extra",
      frame: u.frame_number ?? "—", model: describe(u),
      fileValue: "Not in file",
      appValue: isInTransit(u.vehicle_status) ? "In Transit" : ctx.locationLabel(u.location_id),
      unitId: u.id,
      patch: null,
      applyable: false,
      note: committed ?? "Not listed in the file — check with the branch",
    });
  }

  return { rows, fileCount: seen.size, appCount: units.length, matched, unchanged };
}
