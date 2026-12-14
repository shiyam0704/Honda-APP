import { selectMany, selectOne, unwrap } from "../queryService";
import { deleteById, deleteByIds, insertMany, insertOne, updateById } from "../mutations";
import { TABLE_COLUMNS, type DbClient, type QueryFilter } from "../types/database.types";

export interface CategoryDetailRow {
  id: string;
  workspace_id: string;
  code: string;
  name: string;
  description: string | null;
  display_order: number;
  active: boolean;
  created_at: string;
  updated_at?: string | null;
}

/**
 * Fetches categories along with optional `description` & `display_order` metadata when present.
 * Avoids 400 Bad Request errors in browsers when the optional SQL migration has not yet been applied.
 */
export async function listCategoriesDetailed(
  workspaceId: string,
  opts?: { activeOnly?: boolean; client?: DbClient },
): Promise<{ rows: CategoryDetailRow[]; supportsExtended: boolean }> {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.activeOnly) filters.push({ op: "eq", column: "active", value: true });

  const res = await selectMany<Partial<CategoryDetailRow>>({
    table: "categories",
    columns: "*",
    filters,
    orderBy: { column: "name", ascending: true },
    client: opts?.client,
  });

  const data = unwrap(res);
  const supportsExtended =
    data.length > 0 && "description" in data[0] && "display_order" in data[0];

  const rows: CategoryDetailRow[] = data.map((r) => ({
    id: r.id!,
    workspace_id: r.workspace_id!,
    code: r.code ?? "",
    name: r.name ?? "",
    description: typeof r.description === "string" ? r.description : null,
    display_order: typeof r.display_order === "number" ? r.display_order : 0,
    active: r.active ?? true,
    created_at: r.created_at ?? "",
    updated_at: r.updated_at ?? null,
  }));

  rows.sort((a, b) => {
    if (a.display_order !== b.display_order) return a.display_order - b.display_order;
    return a.name.localeCompare(b.name);
  });

  return { rows, supportsExtended };
}

function isMissingCategoryColumnError(
  err: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!err) return false;
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    /column .* (description|display_order) .* does not exist/i.test(err.message ?? "") ||
    /Could not find the '(description|display_order)' column/i.test(err.message ?? "")
  );
}

/**
 * Creates or updates a category row, gracefully omitting description/display_order
 * if those columns have not yet been added by the migration.
 */
export async function saveCategoryRecord(input: {
  id?: string;
  workspaceId: string;
  name: string;
  code: string;
  description?: string | null;
  displayOrder?: number;
  active: boolean;
  supportsExtended?: boolean;
}): Promise<{ id: string; extendedSaved: boolean }> {
  const corePayload = {
    workspace_id: input.workspaceId,
    name: input.name.trim(),
    code: input.code.toUpperCase().replace(/\s+/g, "").trim(),
    active: input.active,
  };

  const extendedPayload = {
    ...corePayload,
    description: input.description?.trim() ? input.description.trim() : null,
    display_order: Number.isFinite(input.displayOrder) ? Math.trunc(input.displayOrder!) : 0,
  };

  if (input.supportsExtended) {
    const res = input.id
      ? await updateById({ table: "categories", id: input.id, patch: extendedPayload })
      : await insertOne<{ id: string }>({ table: "categories", values: extendedPayload, returning: "id" });

    if (res.ok) {
      const savedId = input.id ?? (res.data as { id?: string } | null)?.id ?? "";
      return { id: savedId, extendedSaved: true };
    }
    if (!isMissingCategoryColumnError(res.error)) {
      unwrap(res);
    }
  }

  const fallbackRes = input.id
    ? await updateById({ table: "categories", id: input.id, patch: corePayload })
    : await insertOne<{ id: string }>({ table: "categories", values: corePayload, returning: "id" });
  unwrap(fallbackRes);
  const savedId = input.id ?? (fallbackRes.data as { id?: string } | null)?.id ?? "";
  return { id: savedId, extendedSaved: false };
}

export async function listCategories<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: { activeOnly?: boolean; columns?: string; client?: DbClient },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.activeOnly) filters.push({ op: "eq", column: "active", value: true });
  return selectMany<T>({
    table: "categories",
    columns: opts?.columns ?? TABLE_COLUMNS.categories,
    filters,
    orderBy: { column: "name", ascending: true },
    client: opts?.client,
  });
}

export async function getCategoryById<T = Record<string, unknown>>(
  id: string,
  columns = "id, name",
  client?: DbClient,
) {
  return selectOne<T>({
    table: "categories",
    columns,
    filters: [{ op: "eq", column: "id", value: id }],
    client,
  });
}

export async function listVehicleModels<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: { activeOnly?: boolean; categoryId?: string; columns?: string; client?: DbClient },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.activeOnly) filters.push({ op: "eq", column: "active", value: true });
  if (opts?.categoryId) filters.push({ op: "eq", column: "category_id", value: opts.categoryId });
  return selectMany<T>({
    table: "vehicle_models",
    columns: opts?.columns ?? TABLE_COLUMNS.vehicle_models,
    filters,
    orderBy: { column: "name", ascending: true },
    client: opts?.client,
  });
}

export async function listVehicleVariants<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: { activeOnly?: boolean; modelId?: string; columns?: string; client?: DbClient },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.activeOnly) filters.push({ op: "eq", column: "active", value: true });
  if (opts?.modelId) filters.push({ op: "eq", column: "vehicle_model_id", value: opts.modelId });
  return selectMany<T>({
    table: "vehicle_variants",
    columns: opts?.columns ?? TABLE_COLUMNS.vehicle_variants,
    filters,
    orderBy: { column: "name", ascending: true },
    client: opts?.client,
  });
}

export async function listColourGroups<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: { activeOnly?: boolean; columns?: string; client?: DbClient },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.activeOnly) filters.push({ op: "eq", column: "active", value: true });
  return selectMany<T>({
    table: "colour_groups",
    columns: opts?.columns ?? TABLE_COLUMNS.colour_groups,
    filters,
    orderBy: { column: "name", ascending: true },
    client: opts?.client,
  });
}

export async function getColourGroupById<T = Record<string, unknown>>(
  id: string,
  columns = "id, name",
  client?: DbClient,
) {
  return selectOne<T>({
    table: "colour_groups",
    columns,
    filters: [{ op: "eq", column: "id", value: id }],
    client,
  });
}

export async function listColours<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: { activeOnly?: boolean; colourGroupId?: string; columns?: string; client?: DbClient },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.activeOnly) filters.push({ op: "eq", column: "active", value: true });
  if (opts?.colourGroupId) filters.push({ op: "eq", column: "colour_group_id", value: opts.colourGroupId });
  return selectMany<T>({
    table: "colours",
    columns: opts?.columns ?? TABLE_COLUMNS.colours,
    filters,
    orderBy: { column: "name", ascending: true },
    client: opts?.client,
  });
}

export async function listProducts<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: {
    activeOnly?: boolean;
    columns?: string;
    orderBy?: { column: string; ascending?: boolean };
    client?: DbClient;
  },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.activeOnly) filters.push({ op: "eq", column: "active", value: true });
  return selectMany<T>({
    table: "products",
    columns: opts?.columns ?? TABLE_COLUMNS.products,
    filters,
    orderBy: opts?.orderBy ?? { column: "created_at", ascending: false },
    client: opts?.client,
  });
}

export async function listProductOffers<T = Record<string, unknown>>(
  workspaceId: string,
  columns: string = TABLE_COLUMNS.product_offers,
  client?: DbClient,
) {
  return selectMany<T>({
    table: "product_offers",
    columns,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
    orderBy: { column: "start_date", ascending: false },
    client,
  });
}

export async function listProductUsps<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: { modelId?: string; columns?: string; client?: DbClient },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.modelId) filters.push({ op: "eq", column: "vehicle_model_id", value: opts.modelId });
  return selectMany<T>({
    table: "product_usps",
    columns: opts?.columns ?? "id, vehicle_model_id, title, detail, sort_order",
    filters,
    orderBy: { column: "sort_order", ascending: true },
    client: opts?.client,
  });
}

/** Shared parallel taxonomy fetch used across product, stock, purchase, and sales forms. */
export async function listProductTaxonomy(workspaceId: string, activeOnly = false) {
  const [categories, models, variants, colourGroups, colours] = await Promise.all([
    listCategories(workspaceId, { activeOnly, columns: "id, code, name, active" }),
    listVehicleModels(workspaceId, { activeOnly, columns: "id, name, category_id, active" }),
    listVehicleVariants(workspaceId, { activeOnly, columns: "id, name, vehicle_model_id, active" }),
    listColourGroups(workspaceId, { activeOnly, columns: "id, name, active" }),
    listColours(workspaceId, { activeOnly, columns: "id, name, hex, colour_group_id, active" }),
  ]);
  return {
    categories: categories.data ?? [],
    models: models.data ?? [],
    variants: variants.data ?? [],
    colourGroups: colourGroups.data ?? [],
    colours: colours.data ?? [],
  };
}

export async function createTaxonomyRow(
  table: "categories" | "vehicle_models" | "vehicle_variants" | "colour_groups" | "colours" | "products" | "product_offers" | "product_usps",
  values: Record<string, unknown>,
  returning = "id",
  client?: DbClient,
) {
  return insertOne<{ id: string }>({ table, values, returning, client });
}

export async function createTaxonomyRowsBatch(
  table: "categories" | "vehicle_models" | "vehicle_variants" | "colour_groups" | "colours" | "products",
  rows: Record<string, unknown>[],
  returning = "id",
  client?: DbClient,
) {
  return insertMany<{ id: string }>({ table, rows, returning, chunkSize: 100, client });
}

export async function updateTaxonomyRow(
  table: "categories" | "vehicle_models" | "vehicle_variants" | "colour_groups" | "colours" | "products" | "product_offers" | "product_usps",
  id: string,
  patch: Record<string, unknown>,
) {
  return updateById({ table, id, patch });
}

export async function deleteTaxonomyRow(
  table: "categories" | "vehicle_models" | "vehicle_variants" | "colour_groups" | "colours" | "products" | "product_offers" | "product_usps",
  id: string,
) {
  return deleteById({ table, id });
}

export function formatTaxonomyDeleteError(err: unknown, entityLabel: string): string {
  const msg = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  const code =
    err && typeof err === "object" && "code" in err && typeof (err as { code?: unknown }).code === "string"
      ? (err as { code: string }).code
      : "";
  const isFkViolation = code === "23503" || /violates foreign key constraint/i.test(msg);
  if (isFkViolation) {
    if (/"products"/i.test(msg) || /products_/i.test(msg)) {
      return `Cannot delete ${entityLabel} — one or more products still reference it. Delete or update those products first.`;
    }
    if (/"sales_allocations"/i.test(msg) || /sales_allocations_/i.test(msg)) {
      return `Cannot delete ${entityLabel} — one or more sales allocations still reference it.`;
    }
    if (/"vehicle_models"/i.test(msg) || /vehicle_models_/i.test(msg)) {
      return `Cannot delete ${entityLabel} — models still belong to this category.`;
    }
    if (/"vehicle_variants"/i.test(msg) || /vehicle_variants_/i.test(msg)) {
      return `Cannot delete ${entityLabel} — variants still belong to this model.`;
    }
    if (/"colours"/i.test(msg) || /colours_/i.test(msg)) {
      return `Cannot delete ${entityLabel} — colours still belong to this group.`;
    }
    return `Cannot delete ${entityLabel} — it is still referenced by existing records.`;
  }
  return msg || `Cannot delete ${entityLabel}.`;
}

async function collectReferencingRowIds(
  table: "products" | "sales_allocations",
  workspaceId: string,
  checks: Array<{ column: string; ids: readonly string[] }>,
  client?: DbClient,
): Promise<Set<string>> {
  const found = new Set<string>();
  const CHUNK_SIZE = 150;
  for (const check of checks) {
    const unique = Array.from(new Set(check.ids.filter(Boolean)));
    for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
      const slice = unique.slice(i, i + CHUNK_SIZE);
      const res = await selectMany<{ id: string }>({
        table,
        columns: "id",
        filters: [
          { op: "eq", column: "workspace_id", value: workspaceId },
          slice.length === 1
            ? { op: "eq", column: check.column, value: slice[0] }
            : { op: "in", column: check.column, value: slice },
        ],
        client,
      });
      if (!res.ok) {
        if (table === "products") unwrap(res);
        continue;
      }
      for (const row of res.data ?? []) {
        if (row.id) found.add(row.id);
      }
    }
  }
  return found;
}

/**
 * Deletes a category and any unused child models & variants in dependency order.
 * Blocks cleanly before deleting if any products or sales allocations still reference them.
 */
export async function deleteCategoryCascade(
  workspaceId: string,
  categoryId: string,
  client?: DbClient,
): Promise<{ deletedModels: number; deletedVariants: number }> {
  const models = unwrap(
    await selectMany<{ id: string }>({
      table: "vehicle_models",
      columns: "id",
      filters: [
        { op: "eq", column: "workspace_id", value: workspaceId },
        { op: "eq", column: "category_id", value: categoryId },
      ],
      client,
    }),
  );
  const modelIds = models.map((m) => m.id);

  const variantIds: string[] = [];
  for (let i = 0; i < modelIds.length; i += 150) {
    const slice = modelIds.slice(i, i + 150);
    const variants = unwrap(
      await selectMany<{ id: string }>({
        table: "vehicle_variants",
        columns: "id",
        filters: [
          { op: "eq", column: "workspace_id", value: workspaceId },
          slice.length === 1
            ? { op: "eq", column: "vehicle_model_id", value: slice[0] }
            : { op: "in", column: "vehicle_model_id", value: slice },
        ],
        client,
      }),
    );
    for (const v of variants) variantIds.push(v.id);
  }

  const [productRefs, allocationRefs] = await Promise.all([
    collectReferencingRowIds(
      "products",
      workspaceId,
      [
        { column: "category_id", ids: [categoryId] },
        { column: "vehicle_model_id", ids: modelIds },
        { column: "vehicle_variant_id", ids: variantIds },
      ],
      client,
    ),
    collectReferencingRowIds(
      "sales_allocations",
      workspaceId,
      [
        { column: "vehicle_model_id", ids: modelIds },
        { column: "vehicle_variant_id", ids: variantIds },
      ],
      client,
    ),
  ]);

  if (productRefs.size > 0) {
    throw new Error(
      `Cannot delete this category — ${productRefs.size} product${productRefs.size === 1 ? "" : "s"} still use it or its models/variants. Delete or reassign those products first.`,
    );
  }
  if (allocationRefs.size > 0) {
    throw new Error(
      `Cannot delete this category — ${allocationRefs.size} sales allocation${allocationRefs.size === 1 ? "" : "s"} still reference its models or variants.`,
    );
  }

  if (variantIds.length > 0) {
    unwrap(await deleteByIds({ table: "vehicle_variants", ids: variantIds, workspaceId, client }));
  }
  if (modelIds.length > 0) {
    unwrap(await deleteByIds({ table: "vehicle_models", ids: modelIds, workspaceId, client }));
  }
  unwrap(await deleteById({ table: "categories", id: categoryId, workspaceId, client }));

  return { deletedModels: modelIds.length, deletedVariants: variantIds.length };
}

/**
 * Deletes a vehicle model and any unused child variants in dependency order.
 * Blocks cleanly before deleting if any products or sales allocations still reference them.
 */
export async function deleteVehicleModelCascade(
  workspaceId: string,
  modelId: string,
  client?: DbClient,
): Promise<{ deletedVariants: number }> {
  const variants = unwrap(
    await selectMany<{ id: string }>({
      table: "vehicle_variants",
      columns: "id",
      filters: [
        { op: "eq", column: "workspace_id", value: workspaceId },
        { op: "eq", column: "vehicle_model_id", value: modelId },
      ],
      client,
    }),
  );
  const variantIds = variants.map((v) => v.id);

  const [productRefs, allocationRefs] = await Promise.all([
    collectReferencingRowIds(
      "products",
      workspaceId,
      [
        { column: "vehicle_model_id", ids: [modelId] },
        { column: "vehicle_variant_id", ids: variantIds },
      ],
      client,
    ),
    collectReferencingRowIds(
      "sales_allocations",
      workspaceId,
      [
        { column: "vehicle_model_id", ids: [modelId] },
        { column: "vehicle_variant_id", ids: variantIds },
      ],
      client,
    ),
  ]);

  if (productRefs.size > 0) {
    throw new Error(
      `Cannot delete this model — ${productRefs.size} product${productRefs.size === 1 ? "" : "s"} still use it or its variants. Delete or reassign those products first.`,
    );
  }
  if (allocationRefs.size > 0) {
    throw new Error(
      `Cannot delete this model — ${allocationRefs.size} sales allocation${allocationRefs.size === 1 ? "" : "s"} still reference it or its variants.`,
    );
  }

  if (variantIds.length > 0) {
    unwrap(await deleteByIds({ table: "vehicle_variants", ids: variantIds, workspaceId, client }));
  }
  unwrap(await deleteById({ table: "vehicle_models", id: modelId, workspaceId, client }));

  return { deletedVariants: variantIds.length };
}

/**
 * Deletes a vehicle variant after verifying no products or sales allocations reference it.
 */
export async function deleteVehicleVariantSafe(
  workspaceId: string,
  variantId: string,
  client?: DbClient,
): Promise<void> {
  const [productRefs, allocationRefs] = await Promise.all([
    collectReferencingRowIds("products", workspaceId, [{ column: "vehicle_variant_id", ids: [variantId] }], client),
    collectReferencingRowIds("sales_allocations", workspaceId, [{ column: "vehicle_variant_id", ids: [variantId] }], client),
  ]);
  if (productRefs.size > 0) {
    throw new Error(
      `Cannot delete this variant — ${productRefs.size} product${productRefs.size === 1 ? "" : "s"} still use it. Delete or reassign those products first.`,
    );
  }
  if (allocationRefs.size > 0) {
    throw new Error(
      `Cannot delete this variant — ${allocationRefs.size} sales allocation${allocationRefs.size === 1 ? "" : "s"} still reference it.`,
    );
  }
  unwrap(await deleteById({ table: "vehicle_variants", id: variantId, workspaceId, client }));
}

/**
 * Deletes a colour group and any unused child colours in dependency order.
 * Blocks cleanly before deleting if any products or sales allocations still reference them.
 */
export async function deleteColourGroupCascade(
  workspaceId: string,
  groupId: string,
  client?: DbClient,
): Promise<{ deletedColours: number }> {
  const colours = unwrap(
    await selectMany<{ id: string }>({
      table: "colours",
      columns: "id",
      filters: [
        { op: "eq", column: "workspace_id", value: workspaceId },
        { op: "eq", column: "colour_group_id", value: groupId },
      ],
      client,
    }),
  );
  const colourIds = colours.map((c) => c.id);

  const [productRefs, allocationRefs] = await Promise.all([
    collectReferencingRowIds(
      "products",
      workspaceId,
      [
        { column: "colour_group_id", ids: [groupId] },
        { column: "colour_id", ids: colourIds },
      ],
      client,
    ),
    collectReferencingRowIds(
      "sales_allocations",
      workspaceId,
      [{ column: "colour_id", ids: colourIds }],
      client,
    ),
  ]);

  if (productRefs.size > 0) {
    throw new Error(
      `Cannot delete this colour group — ${productRefs.size} product${productRefs.size === 1 ? "" : "s"} still use it or its colours. Delete or reassign those products first.`,
    );
  }
  if (allocationRefs.size > 0) {
    throw new Error(
      `Cannot delete this colour group — ${allocationRefs.size} sales allocation${allocationRefs.size === 1 ? "" : "s"} still reference its colours.`,
    );
  }

  if (colourIds.length > 0) {
    unwrap(await deleteByIds({ table: "colours", ids: colourIds, workspaceId, client }));
  }
  unwrap(await deleteById({ table: "colour_groups", id: groupId, workspaceId, client }));

  return { deletedColours: colourIds.length };
}

/**
 * Deletes a colour after verifying no products or sales allocations reference it.
 */
export async function deleteColourSafe(
  workspaceId: string,
  colourId: string,
  client?: DbClient,
): Promise<void> {
  const [productRefs, allocationRefs] = await Promise.all([
    collectReferencingRowIds("products", workspaceId, [{ column: "colour_id", ids: [colourId] }], client),
    collectReferencingRowIds("sales_allocations", workspaceId, [{ column: "colour_id", ids: [colourId] }], client),
  ]);
  if (productRefs.size > 0) {
    throw new Error(
      `Cannot delete this colour — ${productRefs.size} product${productRefs.size === 1 ? "" : "s"} still use it. Delete or reassign those products first.`,
    );
  }
  if (allocationRefs.size > 0) {
    throw new Error(
      `Cannot delete this colour — ${allocationRefs.size} sales allocation${allocationRefs.size === 1 ? "" : "s"} still reference it.`,
    );
  }
  unwrap(await deleteById({ table: "colours", id: colourId, workspaceId, client }));
}
