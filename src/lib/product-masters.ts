import type { SmartSheetResult } from "@/components/app/ImportExportBar";
import {
  createTaxonomyRow,
  listCategories,
  listColourGroups,
  listColours,
  listVehicleModels,
  listVehicleVariants,
} from "@/services/database/queries/vehicles.queries";
import type { DbClient, DbError } from "@/services/database/types/database.types";
import {
  findMatchingCategory,
  prepareProductImport,
  resolveCategoryCreateSpec,
  type ProductMasterLookups,
  type ProductMasterOverrides,
  type ProductRowEdit,
} from "./products-xlsx";

export interface CategoryRecord {
  id: string;
  code: string;
  name: string;
  active?: boolean;
}

export interface ModelRecord {
  id: string;
  category_id: string;
  name: string;
  active?: boolean;
}

export interface VariantRecord {
  id: string;
  vehicle_model_id: string;
  name: string;
  active?: boolean;
}

export interface ColourGroupRecord {
  id: string;
  name: string;
  active?: boolean;
}

export interface ColourRecord {
  id: string;
  colour_group_id: string;
  name: string;
  code?: string | null;
  hex?: string | null;
  active?: boolean;
}

export interface FreshProductMasters {
  categories: CategoryRecord[];
  models: ModelRecord[];
  variants: VariantRecord[];
  colourGroups: ColourGroupRecord[];
  colours: ColourRecord[];
}

export type MasterStageKey = "categories" | "models" | "variants" | "colourGroups" | "colours";

export type MasterAction = "created" | "reused";

export interface FindOrCreateResult<T> {
  record: T;
  action: MasterAction;
}

export interface MasterStageCounts {
  categories: { created: number; reused: number; failed: number };
  models: { created: number; reused: number; failed: number };
  variants: { created: number; reused: number; failed: number };
  colourGroups: { created: number; reused: number; failed: number };
  colours: { created: number; reused: number; failed: number };
}

export interface MasterResolutionFailure {
  kind: "category" | "model" | "variant" | "colourGroup" | "colour";
  label: string;
  error: string;
}

export interface MasterResolutionSummary {
  counts: MasterStageCounts;
  failures: MasterResolutionFailure[];
  updatedLookups: FreshProductMasters;
  skippedColoursWithoutGroup: number;
  skippedAmbiguousColours: number;
}

function cleanLabel(s: string | null | undefined): string {
  return (s ?? "").replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
}

function normKey(s: string | null | undefined): string {
  return cleanLabel(s).toLowerCase();
}

/**
 * True when PostgREST / PostgreSQL reported a unique-constraint conflict (23505 / HTTP 409).
 */
export function isUniqueConflictError(error: DbError | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "23505" || error.code === "409") return true;
  const hay = `${error.message ?? ""} ${error.details ?? ""} ${error.hint ?? ""}`.toLowerCase();
  return (
    hay.includes("duplicate key value violates unique constraint") ||
    hay.includes("already exists") ||
    hay.includes("23505")
  );
}

export function formatMasterDbError(
  entityLabel: string,
  valueLabel: string,
  error: DbError | null | undefined,
): string {
  if (!error) return `Failed to create ${entityLabel} "${valueLabel}"`;
  const parts = [error.message];
  if (error.details && !error.message.includes(error.details)) parts.push(error.details);
  if (error.code) parts.push(`[${error.code}]`);
  return `Failed to create ${entityLabel} "${valueLabel}": ${parts.filter(Boolean).join(" — ")}`;
}

/**
 * Loads all 5 workspace-scoped product master tables fresh from Supabase.
 */
export async function fetchFreshProductMasters(
  workspaceId: string,
  client?: DbClient,
): Promise<FreshProductMasters> {
  const [catsRes, modsRes, varsRes, groupsRes, colsRes] = await Promise.all([
    listCategories<CategoryRecord>(workspaceId, { columns: "id, code, name, active", client }),
    listVehicleModels<ModelRecord>(workspaceId, { columns: "id, category_id, name, active", client }),
    listVehicleVariants<VariantRecord>(workspaceId, { columns: "id, vehicle_model_id, name, active", client }),
    listColourGroups<ColourGroupRecord>(workspaceId, { columns: "id, name, active", client }),
    listColours<ColourRecord>(workspaceId, { columns: "id, colour_group_id, name, hex, active", client }),
  ]);

  if (!catsRes.ok) throw new Error(formatMasterDbError("categories", "list", catsRes.error));
  if (!modsRes.ok) throw new Error(formatMasterDbError("models", "list", modsRes.error));
  if (!varsRes.ok) throw new Error(formatMasterDbError("variants", "list", varsRes.error));
  if (!groupsRes.ok) throw new Error(formatMasterDbError("colour groups", "list", groupsRes.error));
  if (!colsRes.ok) throw new Error(formatMasterDbError("colours", "list", colsRes.error));

  return {
    categories: [...(catsRes.data ?? [])],
    models: [...(modsRes.data ?? [])],
    variants: [...(varsRes.data ?? [])],
    colourGroups: [...(groupsRes.data ?? [])],
    colours: [...(colsRes.data ?? [])],
  };
}

/**
 * Workspace-scoped find-or-create for `public.categories`.
 * 1) Checks fresh categories for `workspaceId` (using `knownList` when supplied, or fetching fresh).
 * 2) Matches by normalized code, normalized name, or Honda alias group (SC/Scooter, MC/Motorcycle, EV/Electric).
 * 3) Computes conflict-free `{ code, name }` against all workspace categories.
 * 4) Inserts; if a concurrent 23505/409 occurs, refetches workspace categories and reuses the matching record.
 */
export async function findOrCreateCategory(
  workspaceId: string,
  spec: { label: string; suggestedCode?: string; suggestedName?: string },
  opts?: { client?: DbClient; knownList?: CategoryRecord[] },
): Promise<FindOrCreateResult<CategoryRecord>> {
  const loadFresh = async (): Promise<CategoryRecord[]> => {
    const res = await listCategories<CategoryRecord>(workspaceId, {
      columns: "id, code, name, active",
      client: opts?.client,
    });
    if (!res.ok) throw new Error(formatMasterDbError("category", spec.label, res.error));
    return res.data ?? [];
  };

  const fresh = opts?.knownList ?? (await loadFresh());
  const existing =
    findMatchingCategory(fresh, spec.label, spec.suggestedCode) ??
    (spec.suggestedName ? findMatchingCategory(fresh, spec.suggestedName, spec.suggestedCode) : undefined);
  if (existing) {
    return { record: existing, action: "reused" };
  }

  const usedCodes = new Set(fresh.map((c) => c.code.toLowerCase()));
  const usedNames = new Set(fresh.map((c) => normKey(c.name)));
  const resolved = resolveCategoryCreateSpec(
    spec.suggestedName || spec.label,
    spec.suggestedCode,
    usedCodes,
    usedNames,
  );

  const inserted = await createTaxonomyRow(
    "categories",
    {
      workspace_id: workspaceId,
      code: resolved.code,
      name: resolved.name,
      active: true,
    },
    "id, code, name, active",
    opts?.client,
  );

  if (inserted.ok && inserted.data) {
    return {
      record: inserted.data as unknown as CategoryRecord,
      action: "created",
    };
  }

  if (isUniqueConflictError(inserted.error)) {
    const afterConflict = await loadFresh();
    const matched =
      findMatchingCategory(afterConflict, spec.label, resolved.code) ??
      findMatchingCategory(afterConflict, resolved.name, resolved.code);
    if (matched) {
      return { record: matched, action: "reused" };
    }
  }

  throw new Error(formatMasterDbError("category", spec.label, inserted.error));
}

/**
 * Workspace-scoped find-or-create for `public.vehicle_models` under `categoryId`.
 * Respects `UNIQUE (category_id, name)`.
 */
export async function findOrCreateModel(
  workspaceId: string,
  categoryId: string,
  name: string,
  opts?: { client?: DbClient; knownList?: ModelRecord[] },
): Promise<FindOrCreateResult<ModelRecord>> {
  const trimmed = cleanLabel(name);
  const targetKey = normKey(trimmed);

  const loadFresh = async (): Promise<ModelRecord[]> => {
    const res = await listVehicleModels<ModelRecord>(workspaceId, {
      categoryId,
      columns: "id, category_id, name, active",
      client: opts?.client,
    });
    if (!res.ok) throw new Error(formatMasterDbError("model", trimmed, res.error));
    return res.data ?? [];
  };

  const fresh = opts?.knownList ?? (await loadFresh());
  const existing = fresh.find((m) => m.category_id === categoryId && normKey(m.name) === targetKey);
  if (existing) return { record: existing, action: "reused" };

  const inserted = await createTaxonomyRow(
    "vehicle_models",
    {
      workspace_id: workspaceId,
      category_id: categoryId,
      name: trimmed,
      active: true,
    },
    "id, category_id, name, active",
    opts?.client,
  );

  if (inserted.ok && inserted.data) {
    return { record: inserted.data as unknown as ModelRecord, action: "created" };
  }

  if (isUniqueConflictError(inserted.error)) {
    const afterConflict = await loadFresh();
    const matched = afterConflict.find((m) => m.category_id === categoryId && normKey(m.name) === targetKey);
    if (matched) return { record: matched, action: "reused" };
  }

  throw new Error(formatMasterDbError("model", trimmed, inserted.error));
}

/**
 * Workspace-scoped find-or-create for `public.vehicle_variants` under `modelId`.
 * Respects `UNIQUE (vehicle_model_id, name)`.
 */
export async function findOrCreateVariant(
  workspaceId: string,
  modelId: string,
  name: string,
  opts?: { client?: DbClient; knownList?: VariantRecord[] },
): Promise<FindOrCreateResult<VariantRecord>> {
  const trimmed = cleanLabel(name);
  const targetKey = normKey(trimmed);

  const loadFresh = async (): Promise<VariantRecord[]> => {
    const res = await listVehicleVariants<VariantRecord>(workspaceId, {
      modelId,
      columns: "id, vehicle_model_id, name, active",
      client: opts?.client,
    });
    if (!res.ok) throw new Error(formatMasterDbError("variant", trimmed, res.error));
    return res.data ?? [];
  };

  const fresh = opts?.knownList ?? (await loadFresh());
  const existing = fresh.find((v) => v.vehicle_model_id === modelId && normKey(v.name) === targetKey);
  if (existing) return { record: existing, action: "reused" };

  const inserted = await createTaxonomyRow(
    "vehicle_variants",
    {
      workspace_id: workspaceId,
      vehicle_model_id: modelId,
      name: trimmed,
      active: true,
    },
    "id, vehicle_model_id, name, active",
    opts?.client,
  );

  if (inserted.ok && inserted.data) {
    return { record: inserted.data as unknown as VariantRecord, action: "created" };
  }

  if (isUniqueConflictError(inserted.error)) {
    const afterConflict = await loadFresh();
    const matched = afterConflict.find((v) => v.vehicle_model_id === modelId && normKey(v.name) === targetKey);
    if (matched) return { record: matched, action: "reused" };
  }

  throw new Error(formatMasterDbError("variant", trimmed, inserted.error));
}

/**
 * Workspace-scoped find-or-create for `public.colour_groups`.
 * Respects `UNIQUE (workspace_id, name)`.
 */
export async function findOrCreateColourGroup(
  workspaceId: string,
  name: string,
  opts?: { client?: DbClient; knownList?: ColourGroupRecord[] },
): Promise<FindOrCreateResult<ColourGroupRecord>> {
  const trimmed = cleanLabel(name);
  const targetKey = normKey(trimmed);

  const loadFresh = async (): Promise<ColourGroupRecord[]> => {
    const res = await listColourGroups<ColourGroupRecord>(workspaceId, {
      columns: "id, name, active",
      client: opts?.client,
    });
    if (!res.ok) throw new Error(formatMasterDbError("colour group", trimmed, res.error));
    return res.data ?? [];
  };

  const fresh = opts?.knownList ?? (await loadFresh());
  const existing = fresh.find((g) => normKey(g.name) === targetKey);
  if (existing) return { record: existing, action: "reused" };

  const inserted = await createTaxonomyRow(
    "colour_groups",
    {
      workspace_id: workspaceId,
      name: trimmed,
      active: true,
    },
    "id, name, active",
    opts?.client,
  );

  if (inserted.ok && inserted.data) {
    return { record: inserted.data as unknown as ColourGroupRecord, action: "created" };
  }

  if (isUniqueConflictError(inserted.error)) {
    const afterConflict = await loadFresh();
    const matched = afterConflict.find((g) => normKey(g.name) === targetKey);
    if (matched) return { record: matched, action: "reused" };
  }

  throw new Error(formatMasterDbError("colour group", trimmed, inserted.error));
}

/**
 * Workspace-scoped find-or-create for `public.colours` under an explicit `colourGroupId`.
 * Matches strictly by `(workspace_id, colour_group_id, normalized_name)` so distinct
 * group-specific colours (e.g. PARL IGNS BLCK+YELOW under Yellow vs Multi) are preserved.
 * If the database still enforces the legacy `colours_workspace_id_name_key` constraint,
 * surfaces a clear actionable message referencing `supabase/sql/product_import_fix.sql`.
 */
export async function findOrCreateColour(
  workspaceId: string,
  colourGroupId: string,
  name: string,
  opts?: { client?: DbClient; knownList?: ColourRecord[] },
): Promise<FindOrCreateResult<ColourRecord>> {
  const trimmed = cleanLabel(name);
  const targetKey = normKey(trimmed);
  if (!colourGroupId) {
    throw new Error(`Select an existing Colour Group before creating colour "${trimmed}".`);
  }

  const loadFresh = async (): Promise<ColourRecord[]> => {
    const res = await listColours<ColourRecord>(workspaceId, {
      columns: "id, colour_group_id, name, hex, active",
      client: opts?.client,
    });
    if (!res.ok) throw new Error(formatMasterDbError("colour", trimmed, res.error));
    return res.data ?? [];
  };

  const fresh = opts?.knownList ?? (await loadFresh());
  const existingInGroup = fresh.find(
    (c) => c.colour_group_id === colourGroupId && normKey(c.name) === targetKey,
  );
  if (existingInGroup) return { record: existingInGroup, action: "reused" };

  const inserted = await createTaxonomyRow(
    "colours",
    {
      workspace_id: workspaceId,
      colour_group_id: colourGroupId,
      name: trimmed,
      active: true,
    },
    "id, colour_group_id, name, hex, active",
    opts?.client,
  );

  if (inserted.ok && inserted.data) {
    return { record: inserted.data as unknown as ColourRecord, action: "created" };
  }

  if (isUniqueConflictError(inserted.error)) {
    const afterConflict = await loadFresh();
    const matchedInGroup = afterConflict.find(
      (c) => c.colour_group_id === colourGroupId && normKey(c.name) === targetKey,
    );
    if (matchedInGroup) return { record: matchedInGroup, action: "reused" };

    const matchedOtherGroup = afterConflict.find(
      (c) => c.colour_group_id !== colourGroupId && normKey(c.name) === targetKey,
    );
    if (matchedOtherGroup) {
      throw new Error(
        `Database constraint "colours_workspace_id_name_key" currently allows only one Colour Group per colour name ("${trimmed}" already exists in another group). Run supabase/sql/product_import_fix.sql in Supabase SQL Editor to enable group-specific colours, or map this row to the existing colour.`,
      );
    }
  }

  throw new Error(formatMasterDbError("colour", trimmed, inserted.error));
}

function upsertById<T extends { id: string }>(list: T[], rec: T): T[] {
  if (list.some((x) => x.id === rec.id)) return list;
  return [...list, rec];
}

function dedupeByKey<T>(items: T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const k = keyOf(item);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

/**
 * Resolves all missing product masters strictly in dependency order:
 * 1) Categories -> 2) Models -> 3) Variants -> 4) Colour Groups -> 5) Colours.
 *
 * - Always starts from fresh Supabase taxonomy records
 * - Automatically resolves every colour whose Colour Group is unambiguously provided in the Excel file
 * - Uses manual selection (`perColourGroupChoice`) only for genuinely missing or ambiguous colour groups
 * - Handles 409/23505 safely via refetch-and-reuse
 * - Notifies `onStageComplete` after each dependency stage so UI caches & preview refresh live
 */
export async function resolveMissingMastersInOrder(params: {
  workspaceId: string;
  parsedSheet: SmartSheetResult;
  columnMap: Record<string, string>;
  overrides: ProductMasterOverrides;
  rowEdits?: Record<number, ProductRowEdit>;
  existingProducts: ProductMasterLookups["existingProducts"];
  includeColours?: boolean;
  perColourGroupChoice?: Record<string, string>;
  onProgress?: (message: string) => void;
  onStageComplete?: (stage: MasterStageKey, updated: FreshProductMasters) => Promise<void> | void;
  client?: DbClient;
}): Promise<MasterResolutionSummary> {
  const {
    workspaceId,
    parsedSheet,
    columnMap,
    overrides,
    rowEdits,
    existingProducts,
    includeColours = true,
    perColourGroupChoice = {},
    onProgress,
    onStageComplete,
    client,
  } = params;

  onProgress?.("Loading current workspace master records…");

  const initial = await fetchFreshProductMasters(workspaceId, client);
  let curCats = initial.categories;
  let curMods = initial.models;
  let curVars = initial.variants;
  let curGroups = initial.colourGroups;
  let curCols = initial.colours;

  const counts: MasterStageCounts = {
    categories: { created: 0, reused: 0, failed: 0 },
    models: { created: 0, reused: 0, failed: 0 },
    variants: { created: 0, reused: 0, failed: 0 },
    colourGroups: { created: 0, reused: 0, failed: 0 },
    colours: { created: 0, reused: 0, failed: 0 },
  };
  const failures: MasterResolutionFailure[] = [];
  let skippedColoursWithoutGroup = 0;
  let skippedAmbiguousColours = 0;

  const snapshot = (): FreshProductMasters => ({
    categories: curCats,
    models: curMods,
    variants: curVars,
    colourGroups: curGroups,
    colours: curCols,
  });

  const computePlan = () =>
    prepareProductImport(
      parsedSheet,
      workspaceId,
      {
        categories: curCats,
        models: curMods,
        variants: curVars,
        colourGroups: curGroups,
        colours: curCols,
        existingProducts,
      },
      { columnMap, overrides, rowEdits },
    );

  // Stage 1: Categories
  let plan = computePlan();
  const missingCats = dedupeByKey(
    plan.missingMasters.filter((m) => m.kind === "category"),
    (m) => normKey(m.suggestedName || m.label),
  );
  for (let i = 0; i < missingCats.length; i++) {
    const m = missingCats[i];
    onProgress?.(`Stage 1/5 · Categories (${i + 1}/${missingCats.length}): ${m.label}…`);
    try {
      const res = await findOrCreateCategory(
        workspaceId,
        { label: m.label, suggestedCode: m.suggestedCode, suggestedName: m.suggestedName },
        { client, knownList: curCats },
      );
      curCats = upsertById(curCats, res.record);
      counts.categories[res.action]++;
    } catch (e) {
      counts.categories.failed++;
      failures.push({
        kind: "category",
        label: m.label,
        error: e instanceof Error ? e.message : `Failed to resolve category "${m.label}"`,
      });
    }
  }
  if (missingCats.length > 0) await onStageComplete?.("categories", snapshot());

  // Stage 2: Models (re-planned with freshly saved Category IDs)
  plan = computePlan();
  const missingMods = dedupeByKey(
    plan.missingMasters.filter((m) => m.kind === "model" && Boolean(m.parentId)),
    (m) => `${m.parentId}::${normKey(m.label)}`,
  );
  for (let i = 0; i < missingMods.length; i++) {
    const m = missingMods[i];
    if (!m.parentId) continue;
    onProgress?.(`Stage 2/5 · Models (${i + 1}/${missingMods.length}): ${m.label}…`);
    try {
      const res = await findOrCreateModel(workspaceId, m.parentId, m.label, { client, knownList: curMods });
      curMods = upsertById(curMods, res.record);
      counts.models[res.action]++;
    } catch (e) {
      counts.models.failed++;
      failures.push({
        kind: "model",
        label: m.label,
        error: e instanceof Error ? e.message : `Failed to resolve model "${m.label}"`,
      });
    }
  }
  if (missingMods.length > 0) await onStageComplete?.("models", snapshot());

  // Stage 3: Variants (re-planned with freshly saved Model IDs)
  plan = computePlan();
  const missingVars = dedupeByKey(
    plan.missingMasters.filter((m) => m.kind === "variant" && Boolean(m.parentId)),
    (m) => `${m.parentId}::${normKey(m.label)}`,
  );
  for (let i = 0; i < missingVars.length; i++) {
    const m = missingVars[i];
    if (!m.parentId) continue;
    onProgress?.(`Stage 3/5 · Variants (${i + 1}/${missingVars.length}): ${m.label}…`);
    try {
      const res = await findOrCreateVariant(workspaceId, m.parentId, m.label, { client, knownList: curVars });
      curVars = upsertById(curVars, res.record);
      counts.variants[res.action]++;
    } catch (e) {
      counts.variants.failed++;
      failures.push({
        kind: "variant",
        label: m.label,
        error: e instanceof Error ? e.message : `Failed to resolve variant "${m.label}"`,
      });
    }
  }
  if (missingVars.length > 0) await onStageComplete?.("variants", snapshot());

  // Stage 4: Colour Groups explicitly named in the uploaded file
  plan = computePlan();
  const missingGroups = dedupeByKey(
    plan.missingMasters.filter((m) => m.kind === "colourGroup"),
    (m) => normKey(m.label),
  );
  for (let i = 0; i < missingGroups.length; i++) {
    const m = missingGroups[i];
    onProgress?.(`Stage 4/5 · Colour Groups (${i + 1}/${missingGroups.length}): ${m.label}…`);
    try {
      const res = await findOrCreateColourGroup(workspaceId, m.label, { client, knownList: curGroups });
      curGroups = upsertById(curGroups, res.record);
      counts.colourGroups[res.action]++;
    } catch (e) {
      counts.colourGroups.failed++;
      failures.push({
        kind: "colourGroup",
        label: m.label,
        error: e instanceof Error ? e.message : `Failed to resolve colour group "${m.label}"`,
      });
    }
  }
  if (missingGroups.length > 0) await onStageComplete?.("colourGroups", snapshot());

  // Stage 5: Colours (re-planned with freshly saved Colour Group IDs, keyed by composite colourGroupId + normalized name)
  plan = computePlan();
  const missingCols = dedupeByKey(
    plan.missingMasters.filter((m) => m.kind === "colour"),
    (m) => m.key,
  );
  if (includeColours && missingCols.length > 0) {
    const groupById = new Map(curGroups.map((g) => [g.id, g]));
    const groupByName = new Map(curGroups.map((g) => [normKey(g.name), g]));

    for (let i = 0; i < missingCols.length; i++) {
      const m = missingCols[i];
      const chosenRaw = perColourGroupChoice[m.key] ?? "";
      const chosenGroup =
        (chosenRaw ? groupById.get(chosenRaw) : undefined) ??
        (chosenRaw ? groupByName.get(normKey(chosenRaw)) : undefined);

      // Use explicit user selection when provided; otherwise use unambiguous parentId resolved from the Excel Colour Group column.
      // Never silently guess when multiple distinct Colour Groups exist in the file for the same colour name.
      const targetGroupId =
        chosenGroup?.id ?? (!m.ambiguousColourGroups?.length ? m.parentId ?? "" : "");

      if (!targetGroupId) {
        if (m.ambiguousColourGroups && m.ambiguousColourGroups.length > 1) {
          skippedAmbiguousColours++;
        } else {
          skippedColoursWithoutGroup++;
        }
        continue;
      }

      onProgress?.(`Stage 5/5 · Colours (${i + 1}/${missingCols.length}): ${m.label}…`);
      try {
        const res = await findOrCreateColour(workspaceId, targetGroupId, m.label, { client, knownList: curCols });
        curCols = upsertById(curCols, res.record);
        counts.colours[res.action]++;
      } catch (e) {
        counts.colours.failed++;
        failures.push({
          kind: "colour",
          label: m.label,
          error: e instanceof Error ? e.message : `Failed to resolve colour "${m.label}"`,
        });
      }
    }
    await onStageComplete?.("colours", snapshot());
  } else if (!includeColours) {
    for (const m of missingCols) {
      if (m.ambiguousColourGroups && m.ambiguousColourGroups.length > 1) skippedAmbiguousColours++;
      else if (!m.parentId && !perColourGroupChoice[m.key]) skippedColoursWithoutGroup++;
    }
  }

  return {
    counts,
    failures,
    updatedLookups: snapshot(),
    skippedColoursWithoutGroup,
    skippedAmbiguousColours,
  };
}
