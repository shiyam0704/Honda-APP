import * as XLSX from "xlsx";
import {
  extractSheetRowsSmartFromWorkbook,
  normalizeHeaderKey,
  readSheetRowsSmart,
  type ColumnMappingField,
  type SmartSheetResult,
} from "@/components/app/ImportExportBar";

export const PRODUCT_EXPORT_COLUMNS = [
  "Code",
  "Name",
  "Category Code",
  "Category",
  "Model",
  "Variant",
  "Colour Group",
  "Colour",
] as const;

export interface ExportRow {
  Code: string;
  Name: string;
  "Category Code": string;
  Category: string;
  Model: string;
  Variant: string;
  "Colour Group": string;
  Colour: string;
  [key: string]: string;
}

export type ProductFieldKey =
  | "code"
  | "name"
  | "categoryCode"
  | "category"
  | "model"
  | "variant"
  | "colourGroup"
  | "colour";

export const PRODUCT_MAPPING_FIELDS: readonly ColumnMappingField[] = [
  { key: "code", label: "Product Code / SKU" },
  { key: "name", label: "Product Name" },
  { key: "categoryCode", label: "Category Code" },
  { key: "category", label: "Product Category" },
  { key: "model", label: "Model" },
  { key: "variant", label: "Variant" },
  { key: "colourGroup", label: "Colour Group" },
  { key: "colour", label: "Colour" },
];

export const PRODUCT_PREFERRED_SHEETS = [
  "Products",
  "Product Details",
  "Product Master",
  "Opening Stock",
  "Stock",
  "Catalog",
];

const IGNORED_VEHICLE_HEADERS = new Set(
  [
    "s no", "sno", "sl no", "sr no", "serial no", "serial number", "no",
    "frame", "frame no", "frame number", "chassis", "chassis no", "chassis number",
    "engine no", "engine number", "engine no motor no", "motor no",
    "key no", "hsn code", "mtoc", "vehicle status", "vechicle status", "physical status",
    "manufacturing date", "mfg date", "mrn date", "dispatch date", "actual delivery date",
    "hmsi load reference no", "hmsi load ref", "hmsi invoice no", "truck number",
    "transporter code", "transporter name", "plant code", "selling dealer code",
    "selling dealer name", "inventory location", "emission norms", "reference no",
    "purchase order no", "gr no", "gr date", "exe name", "customer name",
    "fitting", "fitting status", "booking date", "booking status", "sub status",
    "sold date", "location", "branch", "color code", "colour code", "type code",
  ].map((h) => normalizeHeaderKey(h)),
);

const VEHICLE_STOCK_INDICATOR_HEADERS = new Set(
  [
    "frame", "frame no", "frame number", "chassis", "chassis no", "chassis number",
    "engine no", "engine number", "engine no motor no", "motor no", "physical status",
  ].map((h) => normalizeHeaderKey(h)),
);

export const PRODUCT_HEADER_ALIASES: Record<ProductFieldKey, readonly string[]> = {
  code: ["code", "sku", "product code", "model code", "material code", "item code"],
  name: ["name", "product name", "vehicle name", "item name"],
  categoryCode: ["category code", "cat code"],
  category: ["category", "model category", "product category", "vehicle type", "vehicle category"],
  model: ["model", "model name", "vehicle model"],
  variant: ["variant", "model variant", "vehicle variant"],
  colourGroup: ["colour group", "color group"],
  colour: ["colour", "color", "colour name", "color name"],
};

export const PRODUCT_HEADER_ALIAS_GROUPS: string[][] = [
  [...PRODUCT_HEADER_ALIASES.code],
  [...PRODUCT_HEADER_ALIASES.name],
  [...PRODUCT_HEADER_ALIASES.categoryCode],
  [...PRODUCT_HEADER_ALIASES.category],
  [...PRODUCT_HEADER_ALIASES.model],
  [...PRODUCT_HEADER_ALIASES.variant],
  [...PRODUCT_HEADER_ALIASES.colourGroup],
  [...PRODUCT_HEADER_ALIASES.colour],
];

const NORMALIZED_PRODUCT_ALIAS_TO_FIELD = new Map<string, ProductFieldKey>();
for (const [field, aliases] of Object.entries(PRODUCT_HEADER_ALIASES) as [ProductFieldKey, readonly string[]][]) {
  for (const alias of aliases) {
    NORMALIZED_PRODUCT_ALIAS_TO_FIELD.set(normalizeHeaderKey(alias), field);
  }
}

export function autoMapProductColumn(header: string): ProductFieldKey | "ignore" {
  const norm = normalizeHeaderKey(header);
  if (!norm || IGNORED_VEHICLE_HEADERS.has(norm)) return "ignore";
  return NORMALIZED_PRODUCT_ALIAS_TO_FIELD.get(norm) ?? "ignore";
}

export function buildAutoProductColumnMap(headers: readonly string[]): Record<string, string> {
  const map: Record<string, string> = {};
  const used = new Set<string>();
  for (const h of headers) {
    const target = autoMapProductColumn(h);
    if (target !== "ignore" && !used.has(target)) {
      map[h] = target;
      used.add(target);
    } else {
      map[h] = "ignore";
    }
  }
  return map;
}

export function downloadXlsx(filename: string, rows: Record<string, unknown>[], sheetName = "Products") {
  const ws = XLSX.utils.json_to_sheet(rows, { header: PRODUCT_EXPORT_COLUMNS as unknown as string[] });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, filename);
}

export function downloadTemplate() {
  const example: ExportRow = {
    Code: "SKU-001",
    Name: "Example Product",
    "Category Code": "SCT",
    Category: "Scooter",
    Model: "Model A",
    Variant: "Base",
    "Colour Group": "Metallic",
    Colour: "Midnight Blue",
  };
  downloadXlsx("products-template.xlsx", [example]);
}

export interface ProductMasterLookups {
  categories: { id: string; code: string; name: string }[];
  models: { id: string; category_id: string; name: string }[];
  variants: { id: string; vehicle_model_id: string; name: string }[];
  colourGroups: { id: string; name: string }[];
  colours: { id: string; colour_group_id: string; name: string; code?: string | null; hex?: string | null }[];
  existingProducts: {
    id: string;
    sku: string;
    name: string;
    category_id: string | null;
    vehicle_model_id: string | null;
    vehicle_variant_id: string | null;
    colour_group_id: string | null;
    colour_id: string | null;
  }[];
}

export interface ProductMasterOverrides {
  /** lowercase source category label -> existing category id */
  categories?: Record<string, string>;
  /** `${categoryId}::${lowerModel}` -> existing model id */
  models?: Record<string, string>;
  /** `${modelId}::${lowerVariant}` -> existing variant id */
  variants?: Record<string, string>;
  /** lowercase source colour group -> existing colour group id */
  colourGroups?: Record<string, string>;
  /** `${colourGroupId}::${lowerColour}` (or lowercase source colour when group is blank) -> existing colour id */
  colours?: Record<string, string>;
}

export interface ProductExportSource {
  sku: string;
  name: string;
  category_id: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_group_id: string | null;
  colour_id: string | null;
}

/**
 * Builds portable, workspace-ID-free export rows for `Export all`.
 * Automatically infers missing parent links (Category from Model, Model from Variant,
 * Colour Group from Colour) so exported sheets always preserve full master relationships
 * on re-import.
 */
export function buildProductExportRows(
  products: readonly ProductExportSource[],
  lookups: {
    categories: readonly { id: string; code: string; name: string }[];
    models: readonly { id: string; category_id: string; name: string }[];
    variants: readonly { id: string; vehicle_model_id: string; name: string }[];
    colourGroups: readonly { id: string; name: string }[];
    colours: readonly { id: string; colour_group_id: string; name: string }[];
  },
): ExportRow[] {
  const categoryById = new Map(lookups.categories.map((c) => [c.id, c]));
  const modelById = new Map(lookups.models.map((m) => [m.id, m]));
  const variantById = new Map(lookups.variants.map((v) => [v.id, v]));
  const colourGroupById = new Map(lookups.colourGroups.map((g) => [g.id, g]));
  const colourById = new Map(lookups.colours.map((c) => [c.id, c]));

  return products.map((r) => {
    const variant = r.vehicle_variant_id ? variantById.get(r.vehicle_variant_id) ?? null : null;
    const model =
      (r.vehicle_model_id ? modelById.get(r.vehicle_model_id) ?? null : null) ??
      (variant ? modelById.get(variant.vehicle_model_id) ?? null : null);
    const cat =
      (r.category_id ? categoryById.get(r.category_id) ?? null : null) ??
      (model ? categoryById.get(model.category_id) ?? null : null);
    const colour = r.colour_id ? colourById.get(r.colour_id) ?? null : null;
    const colourGroup =
      (r.colour_group_id ? colourGroupById.get(r.colour_group_id) ?? null : null) ??
      (colour ? colourGroupById.get(colour.colour_group_id) ?? null : null);

    return {
      Code: r.sku,
      Name: r.name,
      "Category Code": cat?.code ?? "",
      Category: cat?.name ?? "",
      Model: model?.name ?? "",
      Variant: variant?.name ?? "",
      "Colour Group": colourGroup?.name ?? "",
      Colour: colour?.name ?? "",
    };
  });
}

export interface ProductRowEdit {
  code?: string;
  name?: string;
  categoryCode?: string;
  category?: string;
  model?: string;
  variant?: string;
  colourGroup?: string;
  colour?: string;
}

export interface AmbiguousColourGroupOption {
  id: string | null;
  name: string;
  count: number;
}

export interface AmbiguousColourAffectedRow {
  rowNumber: number;
  sku: string;
  name: string;
  colourGroup: string;
}

export interface MissingMasterRef {
  kind: "category" | "model" | "variant" | "colourGroup" | "colour";
  key: string;
  label: string;
  parentId?: string | null;
  parentLabel?: string;
  /** Populated only when a missing colour appears under 2+ distinct non-blank Colour Groups in the Excel file. */
  ambiguousColourGroups?: AmbiguousColourGroupOption[];
  /** Affected rows for ambiguous colour group conflicts so users can review row-level mappings before confirming. */
  affectedRows?: AmbiguousColourAffectedRow[];
  suggestedCode?: string;
  suggestedName?: string;
  productCount: number;
}

export interface AutoResolvedField {
  field: "Category" | "Model";
  value: string;
  reason: string;
}

export interface ProductPreviewItem {
  rowNumber: number;
  sourceRowCount: number;
  sku: string;
  name: string;
  categoryCode: string;
  categoryName: string;
  modelName: string;
  variantName: string;
  colourGroupName: string;
  colourName: string;
  status: "new" | "existing" | "missing_master" | "invalid";
  reason?: string;
  field?: string;
  invalidFields?: string[];
  /** Fields deterministically auto-resolved from existing workspace master relationships (original Excel preserved). */
  autoResolved?: AutoResolvedField[];
  /** Optional suggestion requiring confirmation when a row could not be deterministically auto-resolved. */
  suggestedCategory?: { id: string; code: string; name: string };
  suggestedModel?: { id: string; name: string; categoryId: string };
  suggestionReason?: string;
  payload?: Record<string, unknown>;
}

export interface ProductImportError {
  rowNumber: number;
  Code: string;
  Name: string;
  Field?: string;
  Error: string;
}

export interface ProductImportWarning {
  rowNumber: number;
  Code: string;
  Name: string;
  Kind:
    | "Duplicate vehicle rows grouped"
    | "Duplicate SKU (existing)"
    | "Near-duplicate variant"
    | "Near-duplicate name"
    | "Missing category"
    | "Missing model"
    | "Missing variant"
    | "Missing colour group"
    | "Missing colour"
    | "Colour group conflict"
    | "Auto-resolved master";
  Detail: string;
}

export interface PreparedProductImportPlan {
  sheetName: string;
  sheetNames: string[];
  headerRowNumber: number | null;
  headers: string[];
  isVehicleStockFile: boolean;
  totalSourceRows: number;
  uniqueProductsCount: number;
  duplicateSourceRowsCount: number;
  newProductsCount: number;
  existingProductsCount: number;
  missingMastersCount: number;
  invalidCount: number;
  items: ProductPreviewItem[];
  toInsert: { rowNumber: number; sku: string; name: string; payload: Record<string, unknown> }[];
  missingMasters: MissingMasterRef[];
  errors: ProductImportError[];
  warnings: ProductImportWarning[];
  statusMessage?: string;
}

function normText(v: unknown): string {
  return String(v ?? "").replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
}

function normKey(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function normAlpha(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function slugToken(s: string, maxLen = 12): string {
  return s
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, maxLen);
}

export interface CanonicalCategorySpec {
  canonicalCode: string;
  canonicalName: string;
  aliases: readonly string[];
}

/**
 * Exact normalized category aliases (Honda DMS codes <-> human names).
 * Matching is strictly exact after trim/lowercase/whitespace normalization —
 * never substring matching, so test categories like "TEST Scooter" are never auto-matched.
 */
export const CATEGORY_ALIAS_GROUPS: readonly CanonicalCategorySpec[] = [
  { canonicalCode: "SC", canonicalName: "Scooter", aliases: ["sc", "scooter", "scooters"] },
  { canonicalCode: "MC", canonicalName: "Motorcycle", aliases: ["mc", "motorcycle", "motorcycles", "bike", "bikes"] },
  { canonicalCode: "EV", canonicalName: "Electric", aliases: ["ev", "electric", "electric vehicle", "electric scooter"] },
];

const CATEGORY_ALIAS_MAP = new Map<string, CanonicalCategorySpec>();
for (const group of CATEGORY_ALIAS_GROUPS) {
  for (const alias of group.aliases) {
    CATEGORY_ALIAS_MAP.set(alias, group);
  }
}

export function getCanonicalCategoryAlias(value: string | null | undefined): CanonicalCategorySpec | undefined {
  const k = normKey(value ?? "");
  if (!k) return undefined;
  return CATEGORY_ALIAS_MAP.get(k);
}

/**
 * Match a source category label/code against workspace categories using:
 * 1) exact normalized code match,
 * 2) exact normalized name match,
 * 3) exact Honda alias group match (SC <-> Scooter/Scooters, MC <-> Motorcycle/Motorcycles).
 */
export function findMatchingCategory<T extends { id: string; code: string; name: string }>(
  categories: readonly T[],
  label: string,
  explicitCode?: string,
): T | undefined {
  const codeNorm = normKey(explicitCode ?? "");
  const labelNorm = normKey(label ?? "");

  if (codeNorm) {
    const byExplicitCode = categories.find((c) => normKey(c.code) === codeNorm);
    if (byExplicitCode) return byExplicitCode;
  }
  if (labelNorm) {
    const byExactCode = categories.find((c) => normKey(c.code) === labelNorm);
    if (byExactCode) return byExactCode;
    const byExactName = categories.find((c) => normKey(c.name) === labelNorm);
    if (byExactName) return byExactName;
  }

  const aliasSpec = getCanonicalCategoryAlias(label) ?? getCanonicalCategoryAlias(explicitCode);
  if (aliasSpec) {
    const aliasSet = new Set(aliasSpec.aliases);
    const byAliasCode = categories.find((c) => aliasSet.has(normKey(c.code)));
    if (byAliasCode) return byAliasCode;
    const byAliasName = categories.find((c) => aliasSet.has(normKey(c.name)));
    if (byAliasName) return byAliasName;
  }

  return undefined;
}

export function suggestCategoryCode(name: string, existingCodes: ReadonlySet<string>): string {
  const aliasSpec = getCanonicalCategoryAlias(name);
  const words = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]+/g, "")
    .split(/\s+/)
    .filter(Boolean);
  let base = aliasSpec
    ? aliasSpec.canonicalCode
    : words.length >= 2
      ? words.map((w) => w[0]).join("").slice(0, 6)
      : (words[0] ?? "CAT").slice(0, 4);
  if (base.length < 2) base = (words[0] ?? "CAT").slice(0, 4) || "CAT";
  let candidate = base;
  let n = 2;
  while (existingCodes.has(candidate.toLowerCase())) {
    candidate = `${base.slice(0, 5)}${n++}`;
  }
  return candidate;
}

/**
 * Compute a conflict-free `{ code, name }` pair for creating a new workspace category.
 * Respects both `UNIQUE (workspace_id, code)` and `UNIQUE (workspace_id, name)`.
 */
export function resolveCategoryCreateSpec(
  label: string,
  explicitCode: string | undefined,
  existingCodes: ReadonlySet<string>,
  existingNames: ReadonlySet<string>,
): { code: string; name: string } {
  const trimmedLabel = label.trim();
  const aliasSpec = getCanonicalCategoryAlias(trimmedLabel) ?? getCanonicalCategoryAlias(explicitCode);
  const preferredName = aliasSpec ? aliasSpec.canonicalName : trimmedLabel || (explicitCode?.trim() ?? "Category");

  let name = preferredName;
  let nameIdx = 2;
  while (existingNames.has(normKey(name))) {
    name = `${preferredName} ${nameIdx++}`;
  }

  const cleanedExplicitCode = (explicitCode ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "")
    .slice(0, 12);

  let code: string;
  if (cleanedExplicitCode && !existingCodes.has(cleanedExplicitCode.toLowerCase())) {
    code = cleanedExplicitCode;
  } else {
    code = suggestCategoryCode(aliasSpec ? aliasSpec.canonicalCode : trimmedLabel || name, existingCodes);
  }

  return { code, name };
}

function looksLikeHmsiMaterialCode(value: string): boolean {
  const v = value.trim();
  if (v.length < 8 || v.length > 32 || /\s/.test(v)) return false;
  return /^[A-Z0-9_-]+$/i.test(v) && /[A-Z]/i.test(v) && /[0-9]/.test(v);
}

function buildVehicleDisplayName(model: string, variant: string, colour: string): string {
  const parts: string[] = [];
  const m = model.trim();
  const v = variant.trim();
  const c = colour.trim();
  if (m && v) {
    // Avoid repeating model prefix if variant already starts with the same words (e.g. "SHINE 100 DX" + "SHINE 100 DX-OBD2B")
    const mHead = normAlpha(m).slice(0, 8);
    if (mHead.length >= 4 && normAlpha(v).startsWith(mHead)) {
      parts.push(v);
    } else {
      parts.push(m, v);
    }
  } else if (m) {
    parts.push(m);
  } else if (v) {
    parts.push(v);
  }
  if (c) parts.push(c);
  return parts.join(" · ");
}

function resolveProductFieldMap(
  headers: readonly string[],
  explicitColumnMap?: Record<string, string>,
): { fieldToHeaders: Map<ProductFieldKey, string[]>; duplicateFields: ProductFieldKey[] } {
  const fieldToHeaders = new Map<ProductFieldKey, string[]>();
  if (explicitColumnMap && Object.keys(explicitColumnMap).length > 0) {
    for (const h of headers) {
      const target = explicitColumnMap[h];
      if (!target || target === "ignore") continue;
      const k = target as ProductFieldKey;
      const list = fieldToHeaders.get(k) ?? [];
      list.push(h);
      fieldToHeaders.set(k, list);
    }
  } else {
    for (const h of headers) {
      const target = autoMapProductColumn(h);
      if (target === "ignore") continue;
      if (!fieldToHeaders.has(target)) fieldToHeaders.set(target, [h]);
    }
  }
  const duplicateFields = Array.from(fieldToHeaders.entries())
    .filter(([, cols]) => cols.length > 1)
    .map(([f]) => f);
  return { fieldToHeaders, duplicateFields };
}

function readMapped(
  rawRow: Record<string, unknown>,
  fieldToHeaders: Map<ProductFieldKey, string[]>,
  field: ProductFieldKey,
): string {
  const cols = fieldToHeaders.get(field);
  if (!cols?.length) return "";
  for (const c of cols) {
    const val = normText(rawRow[c]);
    if (val) return val;
  }
  return "";
}

/**
 * Pure, testable product import planner.
 * - Supports both Product Details templates and Honda DMS Opening Stock Excel files
 * - Groups repeated physical vehicle rows into unique product master combinations
 * - Resolves existing masters (including inferring Colour Group from existing Colours)
 * - Surfaces missing masters so users can map or create them without silent drops
 */
export function prepareProductImport(
  parsed: SmartSheetResult,
  workspaceId: string,
  lookups: ProductMasterLookups,
  opts?: {
    columnMap?: Record<string, string>;
    overrides?: ProductMasterOverrides;
    rowEdits?: Record<number, ProductRowEdit>;
  },
): PreparedProductImportPlan {
  const sheetName = parsed.sheetName ?? "Products";
  const isVehicleStockFile = parsed.headers.some((h) =>
    VEHICLE_STOCK_INDICATOR_HEADERS.has(normalizeHeaderKey(h)),
  );
  const { fieldToHeaders, duplicateFields } = resolveProductFieldMap(parsed.headers, opts?.columnMap);

  const emptyResult = (
    errors: ProductImportError[],
    statusMessage: string,
  ): PreparedProductImportPlan => ({
    sheetName,
    sheetNames: parsed.sheetNames,
    headerRowNumber: parsed.headerRowNumber,
    headers: parsed.headers,
    isVehicleStockFile,
    totalSourceRows: 0,
    uniqueProductsCount: 0,
    duplicateSourceRowsCount: 0,
    newProductsCount: 0,
    existingProductsCount: 0,
    missingMastersCount: 0,
    invalidCount: errors.length,
    items: [],
    toInsert: [],
    missingMasters: [],
    errors,
    warnings: [],
    statusMessage,
  });

  if (duplicateFields.length > 0) {
    const labels = duplicateFields.map(
      (f) => PRODUCT_MAPPING_FIELDS.find((m) => m.key === f)?.label ?? f,
    );
    return emptyResult(
      [
        {
          rowNumber: parsed.headerRowNumber ?? 1,
          Code: "",
          Name: "",
          Field: labels.join(", "),
          Error: `Duplicate column mapping for: ${labels.join(", ")}. Map each destination field only once.`,
        },
      ],
      "Import failed. Conflicting column mappings.",
    );
  }

  const hasRecognizedProductColumn =
    fieldToHeaders.has("name") ||
    fieldToHeaders.has("code") ||
    fieldToHeaders.has("model");

  if (!parsed.headerRowNumber || !hasRecognizedProductColumn) {
    const found = parsed.headers.length ? parsed.headers.join(", ") : "(none)";
    return emptyResult(
      [
        {
          rowNumber: parsed.headerRowNumber ?? 1,
          Code: "",
          Name: "",
          Field: "Headers",
          Error: `No recognized product columns found (expected Code/Model Code, Product Name/Name, or Model Name/Model). Detected columns: ${found}`,
        },
      ],
      "Import failed. Unrecognized column headers.",
    );
  }

  if (parsed.rows.length === 0) {
    return emptyResult(
      [
        {
          rowNumber: 0,
          Code: "",
          Name: "",
          Error: "No product data rows found below the header row.",
        },
      ],
      "No product data found.",
    );
  }

  // Extract mapped values from all non-empty rows
  type RawExtracted = {
    rowNumber: number;
    code: string;
    name: string;
    categoryCode: string;
    category: string;
    model: string;
    variant: string;
    colourGroup: string;
    colour: string;
  };

  const rowEdits = opts?.rowEdits ?? {};
  const extracted: RawExtracted[] = [];
  for (const row of parsed.rows) {
    const edit = rowEdits[row.rowNumber];
    const item: RawExtracted = {
      rowNumber: row.rowNumber,
      code: edit?.code !== undefined ? normText(edit.code) : readMapped(row.raw, fieldToHeaders, "code"),
      name: edit?.name !== undefined ? normText(edit.name) : readMapped(row.raw, fieldToHeaders, "name"),
      categoryCode: edit?.categoryCode !== undefined ? normText(edit.categoryCode) : readMapped(row.raw, fieldToHeaders, "categoryCode"),
      category: edit?.category !== undefined ? normText(edit.category) : readMapped(row.raw, fieldToHeaders, "category"),
      model: edit?.model !== undefined ? normText(edit.model) : readMapped(row.raw, fieldToHeaders, "model"),
      variant: edit?.variant !== undefined ? normText(edit.variant) : readMapped(row.raw, fieldToHeaders, "variant"),
      colourGroup: edit?.colourGroup !== undefined ? normText(edit.colourGroup) : readMapped(row.raw, fieldToHeaders, "colourGroup"),
      colour: edit?.colour !== undefined ? normText(edit.colour) : readMapped(row.raw, fieldToHeaders, "colour"),
    };
    const anyVal = Object.values(item).some((v, idx) => idx > 0 && String(v).trim() !== "");
    if (!anyVal) continue;
    extracted.push(item);
  }

  if (extracted.length === 0) {
    return emptyResult(
      [
        {
          rowNumber: 0,
          Code: "",
          Name: "",
          Error: "No product data rows found in the mapped columns.",
        },
      ],
      "No product data found.",
    );
  }

  // Detect whether `code` (e.g. Honda "Model Code") or `name` (e.g. Honda "Product Name" code) is shared across multiple combos
  const combosByCode = new Map<string, Set<string>>();
  const combosByName = new Map<string, Set<string>>();
  for (const r of extracted) {
    const combo = `${normKey(r.model)}|${normKey(r.variant)}|${normKey(r.colour)}`;
    if (r.code) {
      const ck = normKey(r.code);
      if (!combosByCode.has(ck)) combosByCode.set(ck, new Set());
      combosByCode.get(ck)!.add(combo);
    }
    if (r.name) {
      const nk = normKey(r.name);
      if (!combosByName.has(nk)) combosByName.set(nk, new Set());
      combosByName.get(nk)!.add(combo);
    }
  }

  // Group repeated physical vehicle rows into unique product master candidates
  type GroupedCandidate = RawExtracted & {
    derivedSku: string;
    derivedName: string;
    sourceRowCount: number;
  };

  const grouped = new Map<string, GroupedCandidate>();
  let duplicateSourceRowsCount = 0;

  const codeHeaders = fieldToHeaders.get("code") ?? [];
  const codeHeaderLooksLikeModelCode = codeHeaders.some((h) => normalizeHeaderKey(h) === "model code");

  for (const r of extracted) {
    const codeIsModelLevel =
      Boolean(r.code) &&
      (isVehicleStockFile || codeHeaderLooksLikeModelCode) &&
      (combosByCode.get(normKey(r.code))?.size ?? 0) > 1;
    const nameIsHmsiCode =
      isVehicleStockFile &&
      Boolean(r.model) &&
      looksLikeHmsiMaterialCode(r.name) &&
      (combosByName.get(normKey(r.name))?.size ?? 0) === 1;

    // Derive deterministic unique SKU without inventing fake random strings:
    // - In Honda DMS stock files where "Product Name" is the exact HMSI material code (e.g. CD100RNT2IDNHA04)
    //   and unique per (model, variant, colour) combo, use it as SKU and build a human-readable product name.
    // - If code is unique per product combo (template SKU or unique Product Code): use `r.code`.
    // - If Honda Model Code is shared across multiple colours/variants:
    //   compose `${ModelCode}-${Variant}-${Color}` tokens.
    let derivedSku = r.code;
    let derivedName = r.name || [r.model, r.variant, r.colour].filter(Boolean).join(" ");

    if (nameIsHmsiCode) {
      derivedSku = r.name.trim();
      derivedName = buildVehicleDisplayName(r.model, r.variant, r.colour) || r.name.trim();
    } else if (!derivedSku) {
      if (r.name && !/\s/.test(r.name) && r.name.length <= 40) {
        derivedSku = r.name;
      } else {
        derivedSku = [r.model, r.variant, r.colour]
          .filter(Boolean)
          .map((p) => slugToken(p, 10))
          .filter(Boolean)
          .join("-");
      }
    } else if (codeIsModelLevel) {
      const suffixTokens = [r.variant, r.colour]
        .filter(Boolean)
        .map((p) => slugToken(p, 10))
        .filter(Boolean)
        .join("-");
      derivedSku = suffixTokens ? `${r.code}-${suffixTokens}` : r.code;
    }

    if (!derivedName) derivedName = derivedSku;

    // Deduplication key: in vehicle/stock files or when model/variant/colour are present, group identical product identities
    const groupKey =
      isVehicleStockFile || codeIsModelLevel
        ? `${normKey(derivedSku)}||${normKey(r.category || r.categoryCode)}||${normKey(r.model)}||${normKey(r.variant)}||${normKey(r.colour)}`
        : derivedSku
          ? `sku::${normKey(derivedSku)}`
          : `row::${r.rowNumber}`;

    const existingGroup = grouped.get(groupKey);
    if (existingGroup) {
      existingGroup.sourceRowCount++;
      duplicateSourceRowsCount++;
      // Backfill optional metadata if first row happened to omit it
      if (!existingGroup.category && r.category) existingGroup.category = r.category;
      if (!existingGroup.categoryCode && r.categoryCode) existingGroup.categoryCode = r.categoryCode;
      if (!existingGroup.variant && r.variant) existingGroup.variant = r.variant;
      if (!existingGroup.colourGroup && r.colourGroup) existingGroup.colourGroup = r.colourGroup;
      if (!existingGroup.colour && r.colour) existingGroup.colour = r.colour;
    } else {
      grouped.set(groupKey, {
        ...r,
        derivedSku,
        derivedName,
        sourceRowCount: 1,
      });
    }
  }

  // Build lookup indexes (trimmed + case-insensitive)
  const categoryById = new Map(lookups.categories.map((c) => [c.id, c]));
  const usedCategoryCodes = new Set(lookups.categories.map((c) => c.code.toLowerCase()));
  const usedCategoryNames = new Set(lookups.categories.map((c) => normKey(c.name)));

  const modelById = new Map(lookups.models.map((m) => [m.id, m]));
  const modelByCatName = new Map(lookups.models.map((m) => [`${m.category_id}::${normKey(m.name)}`, m]));

  const variantById = new Map(lookups.variants.map((v) => [v.id, v]));
  const variantByModelName = new Map(
    lookups.variants.map((v) => [`${v.vehicle_model_id}::${normKey(v.name)}`, v]),
  );
  const variantNormIndex = new Map<string, Set<string>>();
  for (const v of lookups.variants) {
    const k = normAlpha(v.name);
    if (!variantNormIndex.has(k)) variantNormIndex.set(k, new Set());
    variantNormIndex.get(k)!.add(v.name);
  }

  const groupById = new Map(lookups.colourGroups.map((g) => [g.id, g]));
  const groupByName = new Map(lookups.colourGroups.map((g) => [normKey(g.name), g]));

  const colourById = new Map(lookups.colours.map((c) => [c.id, c]));
  const colourByGroupName = new Map(
    lookups.colours.map((c) => [`${c.colour_group_id}::${normKey(c.name)}`, c]),
  );
  const coloursByNameAll = new Map<string, (typeof lookups.colours)[number][]>();
  const colourByCodeGlobal = new Map<string, (typeof lookups.colours)[number]>();
  for (const c of lookups.colours) {
    const nk = normKey(c.name);
    const list = coloursByNameAll.get(nk) ?? [];
    list.push(c);
    coloursByNameAll.set(nk, list);
    if (c.code) {
      const ck = normKey(c.code);
      if (!colourByCodeGlobal.has(ck)) colourByCodeGlobal.set(ck, c);
    }
  }

  const existingSkus = new Set(lookups.existingProducts.map((p) => normKey(p.sku)));
  const existingCombos = new Set(
    lookups.existingProducts
      .filter((p) => p.category_id && p.vehicle_model_id)
      .map(
        (p) =>
          `${p.category_id}|${p.vehicle_model_id}|${p.vehicle_variant_id ?? ""}|${p.colour_id ?? ""}`,
      ),
  );
  const existingNamesNorm = new Map(lookups.existingProducts.map((p) => [normAlpha(p.name), p.name]));

  const overrides = opts?.overrides ?? {};
  const missingMap = new Map<string, MissingMasterRef>();
  const addMissing = (ref: Omit<MissingMasterRef, "productCount">) => {
    const mapKey = `${ref.kind}::${ref.key}`;
    const prev = missingMap.get(mapKey);
    if (prev) {
      prev.productCount++;
      if (!prev.parentId && ref.parentId) prev.parentId = ref.parentId;
      if (!prev.parentLabel && ref.parentLabel) prev.parentLabel = ref.parentLabel;
      if (ref.ambiguousColourGroups?.length) {
        prev.ambiguousColourGroups = ref.ambiguousColourGroups;
        prev.parentId = undefined;
      }
      if (ref.affectedRows?.length) {
        const existingRows = prev.affectedRows ?? [];
        const seenRows = new Set(existingRows.map((r) => r.rowNumber));
        for (const r of ref.affectedRows) {
          if (!seenRows.has(r.rowNumber)) existingRows.push(r);
        }
        prev.affectedRows = existingRows;
      }
    } else {
      missingMap.set(mapKey, { ...ref, productCount: 1 });
    }
  };

  // Pre-pass: gather all non-blank source Colour Groups per Colour across the file so
  // 1) a row with a blank Colour Group inherits the unambiguous group from sibling rows (e.g. R RED -> Red), and
  // 2) a colour mapped to 2+ distinct non-blank groups (e.g. Yellow + Multi) is flagged as ambiguous rather than silently guessed.
  const colourSourceGroups = new Map<string, Map<string, { name: string; count: number }>>();
  for (const cand of grouped.values()) {
    if (!cand.colour || !cand.colourGroup) continue;
    const ck = normKey(cand.colour);
    const gk = normKey(cand.colourGroup);
    let grpMap = colourSourceGroups.get(ck);
    if (!grpMap) {
      grpMap = new Map();
      colourSourceGroups.set(ck, grpMap);
    }
    const prev = grpMap.get(gk);
    if (prev) prev.count++;
    else grpMap.set(gk, { name: cand.colourGroup, count: 1 });
  }

  // Indexes for deterministic automatic Category & Model resolution from existing workspace masters
  const modelsByNameOnly = new Map<string, typeof lookups.models>();
  for (const m of lookups.models) {
    const k = normKey(m.name);
    const list = modelsByNameOnly.get(k) ?? [];
    list.push(m);
    modelsByNameOnly.set(k, list);
  }

  const variantsByNameOnly = new Map<string, typeof lookups.variants>();
  for (const v of lookups.variants) {
    const k = normKey(v.name);
    const list = variantsByNameOnly.get(k) ?? [];
    list.push(v);
    variantsByNameOnly.set(k, list);
  }

  const modelsSortedByLen = [...lookups.models].sort(
    (a, b) => normKey(b.name).length - normKey(a.name).length,
  );

  const existingProductBySku = new Map(
    lookups.existingProducts.map((p) => [normKey(p.sku), p]),
  );

  // Normalize hyphens/underscores/separators to spaces for exact token-boundary model matching inside Product Name
  const normTokenSpace = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .replace(/\s+/g, " ");

  const matchesModelInProductName = (productName: string, modelName: string): boolean => {
    const mTok = normTokenSpace(modelName);
    if (mTok.length < 4) return false;
    const pTok = normTokenSpace(productName);
    if (!pTok) return false;
    const padded = ` ${pTok} `;
    return padded.includes(` ${mTok} `);
  };

  // Sibling HMSI SKU prefix index (8-char alphanumeric prefix on SKUs >= 11 chars with no spaces)
  // Built strictly from sibling rows whose explicit Model/Category already match existing workspace masters.
  const extractSkuPrefix = (rawSku: string): string | null => {
    const s = rawSku.trim().toUpperCase();
    if (s.length < 11 || /\s/.test(s) || !/^[A-Z0-9]+$/.test(s)) return null;
    if (!/[A-Z]/.test(s) || !/[0-9]/.test(s)) return null;
    return s.slice(0, 8);
  };

  const siblingPrefixMasters = new Map<string, { modelIds: Set<string>; categoryIds: Set<string> }>();
  for (const cand of grouped.values()) {
    const prefix = extractSkuPrefix(cand.derivedSku);
    if (!prefix) continue;
    const matchedCat =
      cand.category || cand.categoryCode
        ? findMatchingCategory(lookups.categories, cand.category, cand.categoryCode)
        : undefined;
    const matchedMod =
      matchedCat && cand.model
        ? modelByCatName.get(`${matchedCat.id}::${normKey(cand.model)}`)
        : undefined;
    if (!matchedCat && !matchedMod) continue;
    let bucket = siblingPrefixMasters.get(prefix);
    if (!bucket) {
      bucket = { modelIds: new Set(), categoryIds: new Set() };
      siblingPrefixMasters.set(prefix, bucket);
    }
    if (matchedCat) bucket.categoryIds.add(matchedCat.id);
    if (matchedMod) bucket.modelIds.add(matchedMod.id);
  }

  const items: ProductPreviewItem[] = [];
  const toInsert: { rowNumber: number; sku: string; name: string; payload: Record<string, unknown> }[] = [];
  const errors: ProductImportError[] = [];
  const warnings: ProductImportWarning[] = [];
  const seenSkusInPlan = new Set<string>();

  if (duplicateSourceRowsCount > 0) {
    warnings.push({
      rowNumber: 0,
      Code: "",
      Name: "",
      Kind: "Duplicate vehicle rows grouped",
      Detail: `${duplicateSourceRowsCount} repeated vehicle row(s) were grouped into ${grouped.size} unique product combination(s).`,
    });
  }

  for (const cand of grouped.values()) {
    const sku = cand.derivedSku.trim();
    const name = cand.derivedName.trim();

    // Effective working values (original Excel row in `parsedSheet` is never mutated)
    let effectiveCategoryCode = cand.categoryCode;
    let effectiveCategory = cand.category;
    let effectiveModel = cand.model;
    const autoResolved: AutoResolvedField[] = [];
    let suggestedCategory: { id: string; code: string; name: string } | undefined;
    let suggestedModel: { id: string; name: string; categoryId: string } | undefined;
    let suggestionReason: string | undefined;

    // Pre-check explicit Category if present so automatic Model resolution stays scoped to it
    const explicitCategoryObj =
      effectiveCategory || effectiveCategoryCode
        ? (overrides.categories?.[normKey(effectiveCategory || effectiveCategoryCode)]
            ? categoryById.get(overrides.categories[normKey(effectiveCategory || effectiveCategoryCode)]!)
            : undefined) ??
          findMatchingCategory(lookups.categories, effectiveCategory, effectiveCategoryCode)
        : undefined;

    // --- Automatic Model Resolution (strictly workspace-scoped, unique match only) ---
    if (!effectiveModel && lookups.models.length > 0) {
      let resolvedMod: (typeof lookups.models)[number] | undefined;
      let resolvedModReason = "";

      // Priority 1: Parent model of explicit Variant column
      if (!resolvedMod && cand.variant) {
        const matchingVars = variantsByNameOnly.get(normKey(cand.variant)) ?? [];
        const candidateModels = matchingVars
          .map((v) => modelById.get(v.vehicle_model_id))
          .filter((m): m is NonNullable<typeof m> => Boolean(m) && (!explicitCategoryObj || m!.category_id === explicitCategoryObj.id));
        const uniqueMods = Array.from(new Map(candidateModels.map((m) => [m.id, m])).values());
        if (uniqueMods.length === 1) {
          resolvedMod = uniqueMods[0];
          resolvedModReason = `Auto-resolved from Variant "${cand.variant}"`;
        }
      }

      // Priority 2: Verified existing product SKU in this workspace
      if (!resolvedMod && sku) {
        const existingProd = existingProductBySku.get(normKey(sku));
        if (existingProd?.vehicle_model_id) {
          const m = modelById.get(existingProd.vehicle_model_id);
          if (m && (!explicitCategoryObj || m.category_id === explicitCategoryObj.id)) {
            resolvedMod = m;
            resolvedModReason = `Auto-resolved from existing SKU "${sku}"`;
          }
        }
      }

      // Priority 3: Exact, unique longest workspace Model name match inside Product Name
      if (!resolvedMod && name) {
        const matchedModels = modelsSortedByLen.filter(
          (m) =>
            (!explicitCategoryObj || m.category_id === explicitCategoryObj.id) &&
            matchesModelInProductName(name, m.name),
        );
        if (matchedModels.length > 0) {
          const maxLen = normTokenSpace(matchedModels[0].name).length;
          const topMatches = matchedModels.filter((m) => normTokenSpace(m.name).length === maxLen);
          if (topMatches.length === 1) {
            resolvedMod = topMatches[0];
            resolvedModReason = `Matched existing Model "${resolvedMod.name}" from Product Name`;
          } else {
            // Multiple distinct models tie — never auto-apply; surface as suggestion requiring confirmation
            suggestedModel = { id: topMatches[0].id, name: topMatches[0].name, categoryId: topMatches[0].category_id };
            suggestionReason = `Multiple models match Product Name (${topMatches.map((m) => m.name).join(", ")}) — confirm selection`;
          }
        }
      }

      // Priority 4: Unambiguous sibling SKU prefix in the same Excel file
      if (!resolvedMod && sku && !suggestedModel) {
        const prefix = extractSkuPrefix(sku);
        const sibling = prefix ? siblingPrefixMasters.get(prefix) : undefined;
        if (sibling && sibling.modelIds.size === 1) {
          const [onlyModId] = Array.from(sibling.modelIds);
          const m = modelById.get(onlyModId);
          if (m && (!explicitCategoryObj || m.category_id === explicitCategoryObj.id)) {
            resolvedMod = m;
            resolvedModReason = `Matched existing Model "${m.name}" from product code prefix "${prefix}"`;
          }
        }
      }

      if (resolvedMod) {
        effectiveModel = resolvedMod.name;
        autoResolved.push({ field: "Model", value: resolvedMod.name, reason: resolvedModReason });
      }
    }

    // --- Automatic Category Resolution (strictly workspace-scoped, priority order 1..6) ---
    if (!effectiveCategoryCode && !effectiveCategory && lookups.categories.length > 0) {
      let resolvedCat: (typeof lookups.categories)[number] | undefined;
      let resolvedCatReason = "";

      // Priority 3: Category associated with the resolved Model
      if (!resolvedCat && effectiveModel) {
        const matchingModels = modelsByNameOnly.get(normKey(effectiveModel)) ?? [];
        const uniqueCatIds = Array.from(new Set(matchingModels.map((m) => m.category_id)));
        if (uniqueCatIds.length === 1) {
          const c = categoryById.get(uniqueCatIds[0]);
          if (c) {
            resolvedCat = c;
            resolvedCatReason = `Resolved from Model "${effectiveModel}"`;
          }
        } else if (uniqueCatIds.length > 1) {
          const firstCat = categoryById.get(uniqueCatIds[0]);
          if (firstCat) {
            suggestedCategory = { id: firstCat.id, code: firstCat.code, name: firstCat.name };
            const allCatNames = uniqueCatIds
              .map((id) => categoryById.get(id)?.name)
              .filter(Boolean)
              .join(", ");
            suggestionReason = `Model "${effectiveModel}" exists under multiple categories (${allCatNames}) — confirm selection`;
          }
        }
      }

      // Priority 4: Category associated with the Variant through its parent Model
      if (!resolvedCat && cand.variant) {
        const matchingVars = variantsByNameOnly.get(normKey(cand.variant)) ?? [];
        const uniqueCatIds = Array.from(
          new Set(
            matchingVars
              .map((v) => modelById.get(v.vehicle_model_id)?.category_id)
              .filter((id): id is string => Boolean(id)),
          ),
        );
        if (uniqueCatIds.length === 1) {
          const c = categoryById.get(uniqueCatIds[0]);
          if (c) {
            resolvedCat = c;
            resolvedCatReason = `Resolved from Variant "${cand.variant}"`;
          }
        }
      }

      // Priority 5: Verified product code mapping (existing SKU or unambiguous sibling prefix)
      if (!resolvedCat && sku) {
        const existingProd = existingProductBySku.get(normKey(sku));
        if (existingProd?.category_id) {
          const c = categoryById.get(existingProd.category_id);
          if (c) {
            resolvedCat = c;
            resolvedCatReason = `Resolved from existing SKU "${sku}"`;
          }
        }
        if (!resolvedCat) {
          const prefix = extractSkuPrefix(sku);
          const sibling = prefix ? siblingPrefixMasters.get(prefix) : undefined;
          if (sibling && sibling.categoryIds.size === 1) {
            const [onlyCatId] = Array.from(sibling.categoryIds);
            const c = categoryById.get(onlyCatId);
            if (c) {
              resolvedCat = c;
              resolvedCatReason = `Resolved from product code prefix "${prefix}"`;
            }
          }
        }
      }

      // Priority 6: Unique, reliable Product Name -> workspace Model -> parent Category
      if (!resolvedCat && name && !suggestedCategory) {
        const matchedModels = modelsSortedByLen.filter((m) => matchesModelInProductName(name, m.name));
        if (matchedModels.length > 0) {
          const maxLen = normTokenSpace(matchedModels[0].name).length;
          const topMatches = matchedModels.filter((m) => normTokenSpace(m.name).length === maxLen);
          const uniqueCatIds = Array.from(new Set(topMatches.map((m) => m.category_id)));
          if (uniqueCatIds.length === 1) {
            const c = categoryById.get(uniqueCatIds[0]);
            if (c) {
              resolvedCat = c;
              resolvedCatReason = `Resolved from Product Name via Model "${topMatches[0].name}"`;
            }
          }
        }
      }

      if (resolvedCat) {
        effectiveCategoryCode = resolvedCat.code;
        effectiveCategory = resolvedCat.name;
        autoResolved.push({
          field: "Category",
          value: `${resolvedCat.code} · ${resolvedCat.name}`,
          reason: resolvedCatReason,
        });
      }
    }

    if (autoResolved.length > 0) {
      warnings.push({
        rowNumber: cand.rowNumber,
        Code: sku,
        Name: name,
        Kind: "Auto-resolved master",
        Detail: autoResolved.map((a) => `${a.field} -> ${a.value} (${a.reason})`).join("; "),
      });
    }

    const basePreview = {
      rowNumber: cand.rowNumber,
      sourceRowCount: cand.sourceRowCount,
      sku,
      name,
      categoryCode: effectiveCategoryCode,
      categoryName: effectiveCategory,
      modelName: effectiveModel,
      variantName: cand.variant,
      colourGroupName: cand.colourGroup,
      colourName: cand.colour,
      ...(autoResolved.length > 0 ? { autoResolved } : {}),
    };

    const invalidFields: string[] = [];
    const invalidReasons: string[] = [];
    if (!sku) {
      invalidFields.push("Code");
      invalidReasons.push("Product Code / SKU is required");
    }
    if (!name) {
      invalidFields.push("Name");
      invalidReasons.push("Product Name is required");
    }
    if (!effectiveCategoryCode && !effectiveCategory) {
      invalidFields.push("Category");
      invalidReasons.push("Product Category (or Category Code) is required");
    }
    if (!effectiveModel) {
      invalidFields.push("Model");
      invalidReasons.push("Model is required");
    }

    if (invalidFields.length > 0) {
      const fieldLabel = invalidFields.join(", ");
      const msg = invalidReasons.join("; ");
      if (!suggestedCategory && suggestedModel) {
        const c = categoryById.get(suggestedModel.categoryId);
        if (c) suggestedCategory = { id: c.id, code: c.code, name: c.name };
      }
      errors.push({ rowNumber: cand.rowNumber, Code: sku, Name: name, Field: fieldLabel, Error: msg });
      if (invalidFields.includes("Category")) {
        warnings.push({
          rowNumber: cand.rowNumber,
          Code: sku,
          Name: name,
          Kind: "Missing category",
          Detail: "Product Category (or Category Code) is required",
        });
      }
      if (invalidFields.includes("Model")) {
        warnings.push({
          rowNumber: cand.rowNumber,
          Code: sku,
          Name: name,
          Kind: "Missing model",
          Detail: "Model is required",
        });
      }
      items.push({
        ...basePreview,
        status: "invalid",
        field: fieldLabel,
        invalidFields,
        reason: msg,
        suggestedCategory,
        suggestedModel,
        suggestionReason,
      });
      continue;
    }

    const skuKey = normKey(sku);
    if (existingSkus.has(skuKey)) {
      warnings.push({
        rowNumber: cand.rowNumber,
        Code: sku,
        Name: name,
        Kind: "Duplicate SKU (existing)",
        Detail: `SKU "${sku}" already exists in Product Details`,
      });
      items.push({ ...basePreview, status: "existing", reason: `SKU "${sku}" already exists` });
      continue;
    }
    if (seenSkusInPlan.has(skuKey)) {
      const msg = `Duplicate SKU "${sku}" in file`;
      errors.push({ rowNumber: cand.rowNumber, Code: sku, Name: name, Field: "Code", Error: msg });
      items.push({ ...basePreview, status: "invalid", field: "Code", reason: msg });
      continue;
    }

    // 1. Resolve Category (exact override -> code -> name -> Honda alias group; never substring)
    const catLookupLabel = effectiveCategory || effectiveCategoryCode;
    const catOverrideId = overrides.categories?.[normKey(catLookupLabel)];
    const category =
      (catOverrideId ? categoryById.get(catOverrideId) : undefined) ??
      findMatchingCategory(lookups.categories, effectiveCategory, effectiveCategoryCode);

    if (!category) {
      const msg = `Category "${catLookupLabel}" not found`;
      const missingKey = normKey(catLookupLabel);
      const mapKey = `category::${missingKey}`;
      if (missingMap.has(mapKey)) {
        missingMap.get(mapKey)!.productCount++;
      } else {
        const spec = resolveCategoryCreateSpec(
          catLookupLabel,
          effectiveCategoryCode || undefined,
          usedCategoryCodes,
          usedCategoryNames,
        );
        usedCategoryCodes.add(spec.code.toLowerCase());
        usedCategoryNames.add(normKey(spec.name));
        missingMap.set(mapKey, {
          kind: "category",
          key: missingKey,
          label: catLookupLabel,
          suggestedCode: spec.code,
          suggestedName: spec.name,
          productCount: 1,
        });
      }
      errors.push({ rowNumber: cand.rowNumber, Code: sku, Name: name, Field: "Category", Error: msg });
      warnings.push({
        rowNumber: cand.rowNumber,
        Code: sku,
        Name: name,
        Kind: "Missing category",
        Detail: `${msg} — map or create it before importing`,
      });
      items.push({ ...basePreview, status: "missing_master", field: "Category", reason: msg });
      continue;
    }

    // 2. Resolve Model under Category
    const modelOverrideKey = `${category.id}::${normKey(effectiveModel)}`;
    const modelOverrideId = overrides.models?.[modelOverrideKey];
    const model =
      (modelOverrideId ? modelById.get(modelOverrideId) : undefined) ??
      modelByCatName.get(modelOverrideKey);

    if (!model) {
      const msg = `Model "${effectiveModel}" not found under Category "${category.name}"`;
      addMissing({
        kind: "model",
        key: modelOverrideKey,
        label: effectiveModel,
        parentId: category.id,
        parentLabel: category.name,
      });
      errors.push({ rowNumber: cand.rowNumber, Code: sku, Name: name, Field: "Model", Error: msg });
      warnings.push({ rowNumber: cand.rowNumber, Code: sku, Name: name, Kind: "Missing model", Detail: msg });
      items.push({
        ...basePreview,
        categoryCode: category.code,
        categoryName: category.name,
        status: "missing_master",
        field: "Model",
        reason: msg,
      });
      continue;
    }

    // 3. Resolve Variant under Model (optional if blank)
    let variantId: string | null = null;
    let resolvedVariantName = cand.variant;
    if (cand.variant) {
      const varOverrideKey = `${model.id}::${normKey(cand.variant)}`;
      const varOverrideId = overrides.variants?.[varOverrideKey];
      const variant =
        (varOverrideId ? variantById.get(varOverrideId) : undefined) ??
        variantByModelName.get(varOverrideKey);
      if (!variant) {
        const near = variantNormIndex.get(normAlpha(cand.variant));
        if (near && near.size > 0) {
          warnings.push({
            rowNumber: cand.rowNumber,
            Code: sku,
            Name: name,
            Kind: "Near-duplicate variant",
            Detail: `"${cand.variant}" looks like existing variant(s): ${[...near].join(", ")}`,
          });
        }
        const msg = `Variant "${cand.variant}" not found under Model "${model.name}"`;
        addMissing({
          kind: "variant",
          key: varOverrideKey,
          label: cand.variant,
          parentId: model.id,
          parentLabel: model.name,
        });
        errors.push({ rowNumber: cand.rowNumber, Code: sku, Name: name, Field: "Variant", Error: msg });
        warnings.push({ rowNumber: cand.rowNumber, Code: sku, Name: name, Kind: "Missing variant", Detail: msg });
        items.push({
          ...basePreview,
          categoryCode: category.code,
          categoryName: category.name,
          modelName: model.name,
          status: "missing_master",
          field: "Variant",
          reason: msg,
        });
        continue;
      }
      variantId = variant.id;
      resolvedVariantName = variant.name;
    }

    // 4. Resolve Colour & Colour Group using composite (colour_group_id, normalized_colour_name) identity.
    // - When a row provides Colour Group, resolve/create the colour under THAT exact Colour Group
    //   so distinct Honda group mappings (e.g. PARL IGNS BLCK+YELOW under Yellow vs Multi) are preserved.
    // - When a row omits Colour Group, reuse a unique workspace colour or backfill an unambiguous sibling group;
    //   flag ambiguity only when an individual blank-group row cannot be uniquely matched.
    let groupId: string | null = null;
    let colourId: string | null = null;
    let resolvedGroupName = cand.colourGroup;
    let resolvedColourName = cand.colour;

    const resolveGroupByLabel = (label: string) => {
      const k = normKey(label);
      if (!k) return undefined;
      const ovId = overrides.colourGroups?.[k];
      return (ovId ? groupById.get(ovId) : undefined) ?? groupByName.get(k);
    };

    if (cand.colourGroup) {
      const grp = resolveGroupByLabel(cand.colourGroup);
      if (!grp) {
        const msg = `Colour Group "${cand.colourGroup}" not found`;
        addMissing({ kind: "colourGroup", key: normKey(cand.colourGroup), label: cand.colourGroup });
        errors.push({ rowNumber: cand.rowNumber, Code: sku, Name: name, Field: "Colour Group", Error: msg });
        warnings.push({ rowNumber: cand.rowNumber, Code: sku, Name: name, Kind: "Missing colour group", Detail: msg });
        items.push({
          ...basePreview,
          categoryCode: category.code,
          categoryName: category.name,
          modelName: model.name,
          variantName: resolvedVariantName,
          status: "missing_master",
          field: "Colour Group",
          reason: msg,
        });
        continue;
      }
      groupId = grp.id;
      resolvedGroupName = grp.name;
    }

    if (cand.colour) {
      const ck = normKey(cand.colour);
      const compositeKey = groupId ? `${groupId}::${ck}` : ck;
      const colOverrideId = overrides.colours?.[compositeKey] ?? overrides.colours?.[ck];
      let col: (typeof lookups.colours)[number] | undefined = colOverrideId ? colourById.get(colOverrideId) : undefined;
      let blankRowDbAmbiguous: AmbiguousColourGroupOption[] | undefined;

      if (!col) {
        if (groupId) {
          // Strict group-scoped lookup: (workspace_id, colour_group_id, normalized_name)
          col = colourByGroupName.get(compositeKey);
        } else {
          // Row omitted Colour Group (e.g. Honda Opening Stock or blank Colour Group cell)
          const matches = coloursByNameAll.get(ck) ?? [];
          if (matches.length === 1) {
            col = matches[0];
          } else if (matches.length > 1) {
            blankRowDbAmbiguous = matches.map((m) => ({
              id: m.colour_group_id,
              name: groupById.get(m.colour_group_id)?.name ?? "Unknown",
              count: 1,
            }));
          } else {
            col = colourByCodeGlobal.get(ck);
          }
        }
      }

      if (!col) {
        let missingKey = compositeKey;
        let missingParentId: string | null | undefined = groupId;
        let missingParentLabel: string | undefined = resolvedGroupName || undefined;
        let ambiguousColourGroups: AmbiguousColourGroupOption[] | undefined = blankRowDbAmbiguous;

        if (!groupId && !ambiguousColourGroups) {
          // Backfill unambiguous Colour Group from sibling Excel rows (e.g. R RED row 21 -> Red)
          const sourceGroupsMap = colourSourceGroups.get(ck);
          const distinctSourceGroups = sourceGroupsMap
            ? Array.from(sourceGroupsMap.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
            : [];

          if (distinctSourceGroups.length === 1) {
            const sole = distinctSourceGroups[0];
            const matched = resolveGroupByLabel(sole.name);
            if (matched) {
              // Check if the backfilled group already has this colour in DB
              const backfilledCol = colourByGroupName.get(`${matched.id}::${ck}`);
              if (backfilledCol) {
                col = backfilledCol;
              } else {
                missingParentId = matched.id;
                missingParentLabel = matched.name;
                missingKey = `${matched.id}::${ck}`;
              }
            } else {
              missingParentId = undefined;
              missingParentLabel = sole.name;
            }
          } else if (distinctSourceGroups.length > 1) {
            const resolvedOptions = new Map<string, AmbiguousColourGroupOption>();
            for (const opt of distinctSourceGroups) {
              const matched = resolveGroupByLabel(opt.name);
              const optKey = matched ? `id:${matched.id}` : `name:${normKey(opt.name)}`;
              const existingOpt = resolvedOptions.get(optKey);
              if (existingOpt) existingOpt.count += opt.count;
              else resolvedOptions.set(optKey, { id: matched?.id ?? null, name: matched?.name ?? opt.name, count: opt.count });
            }
            const optionsList = Array.from(resolvedOptions.values()).sort(
              (a, b) => b.count - a.count || a.name.localeCompare(b.name),
            );
            if (optionsList.length === 1) {
              missingParentId = optionsList[0].id;
              missingParentLabel = optionsList[0].name;
              if (optionsList[0].id) missingKey = `${optionsList[0].id}::${ck}`;
            } else {
              ambiguousColourGroups = optionsList;
              missingParentId = undefined;
              missingParentLabel = optionsList.map((o) => `${o.name} (${o.count})`).join(" / ");
            }
          }
        }

        if (!col) {
          const msg = ambiguousColourGroups
            ? `Row has blank Colour Group and "${cand.colour}" exists under multiple groups (${missingParentLabel}) — select a group`
            : missingParentLabel
              ? `Colour "${cand.colour}" not found under Group "${missingParentLabel}"`
              : `Colour "${cand.colour}" not found in Colours master`;

          addMissing({
            kind: "colour",
            key: missingKey,
            label: cand.colour,
            parentId: missingParentId,
            parentLabel: missingParentLabel,
            ambiguousColourGroups,
            affectedRows: ambiguousColourGroups
              ? [{ rowNumber: cand.rowNumber, sku, name, colourGroup: resolvedGroupName || cand.colourGroup || "(blank)" }]
              : undefined,
          });
          errors.push({ rowNumber: cand.rowNumber, Code: sku, Name: name, Field: "Colour", Error: msg });
          warnings.push({ rowNumber: cand.rowNumber, Code: sku, Name: name, Kind: "Missing colour", Detail: msg });
          items.push({
            ...basePreview,
            categoryCode: category.code,
            categoryName: category.name,
            modelName: model.name,
            variantName: resolvedVariantName,
            colourGroupName: resolvedGroupName || (ambiguousColourGroups ? "" : missingParentLabel ?? ""),
            status: "missing_master",
            field: "Colour",
            reason: msg,
          });
          continue;
        }
      }

      colourId = col.id;
      resolvedColourName = col.name;
      if (groupId && col.colour_group_id && groupId !== col.colour_group_id) {
        // Explicit user override linked to a colour in another group — preserve row-level Colour Group on product
        const masterGroupName = groupById.get(col.colour_group_id)?.name ?? "existing group";
        warnings.push({
          rowNumber: cand.rowNumber,
          Code: sku,
          Name: name,
          Kind: "Colour group conflict",
          Detail: `Product preserves row Colour Group "${resolvedGroupName}" while using mapped colour "${col.name}" (${masterGroupName}).`,
        });
      } else if (!groupId) {
        groupId = col.colour_group_id;
        resolvedGroupName = groupById.get(col.colour_group_id)?.name ?? resolvedGroupName;
      }
    }

    // Check if this exact (category, model, variant, colour) product already exists in DB
    const comboKey = `${category.id}|${model.id}|${variantId ?? ""}|${colourId ?? ""}`;
    if (isVehicleStockFile && existingCombos.has(comboKey)) {
      warnings.push({
        rowNumber: cand.rowNumber,
        Code: sku,
        Name: name,
        Kind: "Duplicate SKU (existing)",
        Detail: `A product with the same Model, Variant, and Colour already exists`,
      });
      items.push({
        ...basePreview,
        categoryCode: category.code,
        categoryName: category.name,
        modelName: model.name,
        variantName: resolvedVariantName,
        colourGroupName: resolvedGroupName,
        colourName: resolvedColourName,
        status: "existing",
        reason: "Matching Model / Variant / Colour already exists",
      });
      continue;
    }

    const nk = normAlpha(name);
    if (nk && existingNamesNorm.has(nk) && existingNamesNorm.get(nk) !== name) {
      warnings.push({
        rowNumber: cand.rowNumber,
        Code: sku,
        Name: name,
        Kind: "Near-duplicate name",
        Detail: `Similar existing product name: "${existingNamesNorm.get(nk)}"`,
      });
    }

    seenSkusInPlan.add(skuKey);
    const payload = {
      workspace_id: workspaceId,
      sku,
      name,
      photo_url: null,
      category_id: category.id,
      vehicle_model_id: model.id,
      vehicle_variant_id: variantId,
      colour_group_id: groupId,
      colour_id: colourId,
      active: true,
    };
    toInsert.push({ rowNumber: cand.rowNumber, sku, name, payload });
    items.push({
      ...basePreview,
      categoryCode: category.code,
      categoryName: category.name,
      modelName: model.name,
      variantName: resolvedVariantName,
      colourGroupName: resolvedGroupName,
      colourName: resolvedColourName,
      status: "new",
      payload,
    });
  }

  const newProductsCount = items.filter((i) => i.status === "new").length;
  const existingProductsCount = items.filter((i) => i.status === "existing").length;
  const missingMastersCount = items.filter((i) => i.status === "missing_master").length;
  const invalidCount = items.filter((i) => i.status === "invalid").length;

  return {
    sheetName,
    sheetNames: parsed.sheetNames,
    headerRowNumber: parsed.headerRowNumber,
    headers: parsed.headers,
    isVehicleStockFile,
    totalSourceRows: extracted.length,
    uniqueProductsCount: grouped.size,
    duplicateSourceRowsCount,
    newProductsCount,
    existingProductsCount,
    missingMastersCount,
    invalidCount,
    items,
    toInsert,
    missingMasters: Array.from(missingMap.values()),
    errors,
    warnings,
  };
}

export interface PlannedMasterItem {
  key: string;
  label: string;
  code?: string;
  parentLabel?: string;
  productCount: number;
}

export interface FullMasterResolutionPlan {
  toCreate: {
    categories: PlannedMasterItem[];
    models: PlannedMasterItem[];
    variants: PlannedMasterItem[];
    colourGroups: PlannedMasterItem[];
    colours: PlannedMasterItem[];
  };
  reusedCounts: {
    categories: number;
    models: number;
    variants: number;
    colourGroups: number;
    colours: number;
  };
  /** Missing colours with 2+ distinct non-blank source colour groups and no explicit choice yet. */
  ambiguousColours: MissingMasterRef[];
  /** Missing colours with no source colour group in the file and no explicit choice yet. */
  coloursMissingGroup: MissingMasterRef[];
  totalToCreate: number;
  totalReused: number;
  totalNeedingGroupChoice: number;
}

/**
 * Pure, dry-run planner that simulates all 5 dependency stages
 * (Categories -> Models -> Variants -> Colour Groups -> Colours) in memory so the user
 * can review the exact records to create and reuse — plus resolve any ambiguous or
 * missing-group colours — before clicking "Confirm & Resolve".
 */
export function planFullMasterResolution(
  parsed: SmartSheetResult,
  workspaceId: string,
  lookups: ProductMasterLookups,
  opts?: {
    columnMap?: Record<string, string>;
    overrides?: ProductMasterOverrides;
    rowEdits?: Record<number, ProductRowEdit>;
    perColourGroupChoice?: Record<string, string>;
  },
): FullMasterResolutionPlan {
  const columnMap = opts?.columnMap;
  const overrides = opts?.overrides;
  const rowEdits = opts?.rowEdits;
  const perColourGroupChoice = opts?.perColourGroupChoice ?? {};

  const simCats = [...lookups.categories];
  const simMods = [...lookups.models];
  const simVars = [...lookups.variants];
  const simGroups = [...lookups.colourGroups];
  const simCols = [...lookups.colours];

  const existingCatIds = new Set(lookups.categories.map((c) => c.id));
  const existingModIds = new Set(lookups.models.map((m) => m.id));
  const existingVarIds = new Set(lookups.variants.map((v) => v.id));
  const existingGroupIds = new Set(lookups.colourGroups.map((g) => g.id));
  const existingColIds = new Set(lookups.colours.map((c) => c.id));

  const toCreate: FullMasterResolutionPlan["toCreate"] = {
    categories: [],
    models: [],
    variants: [],
    colourGroups: [],
    colours: [],
  };

  const runStage = () =>
    prepareProductImport(
      parsed,
      workspaceId,
      {
        categories: simCats,
        models: simMods,
        variants: simVars,
        colourGroups: simGroups,
        colours: simCols,
        existingProducts: lookups.existingProducts,
      },
      { columnMap, overrides, rowEdits },
    );

  // Stage 1: Categories
  let plan = runStage();
  for (const m of plan.missingMasters.filter((x) => x.kind === "category")) {
    const id = `__sim_cat_${simCats.length}`;
    const code = m.suggestedCode ?? m.label.slice(0, 4).toUpperCase();
    const name = m.suggestedName ?? m.label;
    simCats.push({ id, code, name });
    toCreate.categories.push({ key: m.key, label: name, code, productCount: m.productCount });
  }

  // Stage 2: Models
  plan = runStage();
  for (const m of plan.missingMasters.filter((x) => x.kind === "model" && Boolean(x.parentId))) {
    const id = `__sim_mod_${simMods.length}`;
    simMods.push({ id, category_id: m.parentId!, name: m.label });
    toCreate.models.push({ key: m.key, label: m.label, parentLabel: m.parentLabel, productCount: m.productCount });
  }

  // Stage 3: Variants
  plan = runStage();
  for (const m of plan.missingMasters.filter((x) => x.kind === "variant" && Boolean(x.parentId))) {
    const id = `__sim_var_${simVars.length}`;
    simVars.push({ id, vehicle_model_id: m.parentId!, name: m.label });
    toCreate.variants.push({ key: m.key, label: m.label, parentLabel: m.parentLabel, productCount: m.productCount });
  }

  // Stage 4: Colour Groups
  plan = runStage();
  for (const m of plan.missingMasters.filter((x) => x.kind === "colourGroup")) {
    const id = `__sim_cg_${simGroups.length}`;
    simGroups.push({ id, name: m.label });
    toCreate.colourGroups.push({ key: m.key, label: m.label, productCount: m.productCount });
  }

  // Stage 5: Colours
  plan = runStage();
  const groupById = new Map(simGroups.map((g) => [g.id, g]));
  const groupByName = new Map(simGroups.map((g) => [normKey(g.name), g]));
  const ambiguousColours: MissingMasterRef[] = [];
  const coloursMissingGroup: MissingMasterRef[] = [];

  for (const m of plan.missingMasters.filter((x) => x.kind === "colour")) {
    const chosenRaw = perColourGroupChoice[m.key] ?? "";
    const chosenGroup =
      (chosenRaw ? groupById.get(chosenRaw) : undefined) ??
      (chosenRaw ? groupByName.get(normKey(chosenRaw)) : undefined);
    const resolvedGroupId = chosenGroup?.id ?? (!m.ambiguousColourGroups?.length ? m.parentId : undefined);
    const resolvedGroupName =
      chosenGroup?.name ??
      (resolvedGroupId ? groupById.get(resolvedGroupId)?.name : undefined) ??
      (!m.ambiguousColourGroups?.length ? m.parentLabel : undefined);

    if (resolvedGroupId) {
      const id = `__sim_col_${simCols.length}`;
      simCols.push({ id, colour_group_id: resolvedGroupId, name: m.label });
      toCreate.colours.push({
        key: m.key,
        label: m.label,
        parentLabel: resolvedGroupName,
        productCount: m.productCount,
      });
    } else if (m.ambiguousColourGroups && m.ambiguousColourGroups.length > 1) {
      ambiguousColours.push(m);
    } else {
      coloursMissingGroup.push(m);
    }
  }

  // Compute reused counts across all resolved items
  const finalPlan = runStage();
  const reusedCatIds = new Set<string>();
  const reusedModIds = new Set<string>();
  const reusedVarIds = new Set<string>();
  const reusedGroupIds = new Set<string>();
  const reusedColIds = new Set<string>();

  for (const item of finalPlan.toInsert) {
    const p = item.payload;
    if (typeof p.category_id === "string" && existingCatIds.has(p.category_id)) reusedCatIds.add(p.category_id);
    if (typeof p.vehicle_model_id === "string" && existingModIds.has(p.vehicle_model_id)) reusedModIds.add(p.vehicle_model_id);
    if (typeof p.vehicle_variant_id === "string" && existingVarIds.has(p.vehicle_variant_id)) reusedVarIds.add(p.vehicle_variant_id);
    if (typeof p.colour_group_id === "string" && existingGroupIds.has(p.colour_group_id)) reusedGroupIds.add(p.colour_group_id);
    if (typeof p.colour_id === "string" && existingColIds.has(p.colour_id)) reusedColIds.add(p.colour_id);
  }

  const reusedCounts = {
    categories: reusedCatIds.size,
    models: reusedModIds.size,
    variants: reusedVarIds.size,
    colourGroups: reusedGroupIds.size,
    colours: reusedColIds.size,
  };

  const totalToCreate =
    toCreate.categories.length +
    toCreate.models.length +
    toCreate.variants.length +
    toCreate.colourGroups.length +
    toCreate.colours.length;

  const totalReused =
    reusedCounts.categories +
    reusedCounts.models +
    reusedCounts.variants +
    reusedCounts.colourGroups +
    reusedCounts.colours;

  return {
    toCreate,
    reusedCounts,
    ambiguousColours,
    coloursMissingGroup,
    totalToCreate,
    totalReused,
    totalNeedingGroupChoice: ambiguousColours.length + coloursMissingGroup.length,
  };
}

export async function readProductImportSheet(
  file: File,
  opts?: { explicitSheetName?: string; explicitHeaderRowNumber?: number | null },
): Promise<SmartSheetResult> {
  return readSheetRowsSmart(file, {
    preferredSheetNames: PRODUCT_PREFERRED_SHEETS,
    explicitSheetName: opts?.explicitSheetName,
    explicitHeaderRowNumber: opts?.explicitHeaderRowNumber,
    headerAliases: PRODUCT_HEADER_ALIAS_GROUPS,
    raw: false,
  });
}

export function parseProductsFromWorkbook(
  wb: XLSX.WorkBook,
  workspaceId: string,
  lookups: ProductMasterLookups,
  opts?: {
    explicitSheetName?: string;
    columnMap?: Record<string, string>;
    overrides?: ProductMasterOverrides;
    rowEdits?: Record<number, ProductRowEdit>;
  },
): PreparedProductImportPlan {
  const parsed = extractSheetRowsSmartFromWorkbook(wb, {
    preferredSheetNames: PRODUCT_PREFERRED_SHEETS,
    explicitSheetName: opts?.explicitSheetName,
    headerAliases: PRODUCT_HEADER_ALIAS_GROUPS,
    raw: false,
  });
  return prepareProductImport(parsed, workspaceId, lookups, opts);
}

export function downloadErrorReport(rows: { rowNumber: number; Code: string; Name: string; Error: string }[]) {
  const ws = XLSX.utils.json_to_sheet(rows, { header: ["rowNumber", "Code", "Name", "Error"] });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Errors");
  XLSX.writeFile(wb, "products-import-errors.xlsx");
}
