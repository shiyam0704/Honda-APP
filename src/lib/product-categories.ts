import type { QueryClient } from "@tanstack/react-query";

export interface CategoryIdentityLike {
  id: string;
  code: string;
  name: string;
  active: boolean;
  display_order?: number;
}

export interface CategoryValidationInput {
  name: string;
  code: string;
  description?: string;
  displayOrder?: string | number;
}

export interface CategoryValidationResult {
  ok: boolean;
  error?: string;
  normalized?: {
    name: string;
    code: string;
    description: string | null;
    displayOrder: number;
  };
}

export function normalizeCategoryCode(raw: string): string {
  return raw.toUpperCase().replace(/\s+/g, "").trim();
}

export function normalizeCategoryName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

export function validateCategoryInput(
  input: CategoryValidationInput,
  existing: readonly CategoryIdentityLike[],
  editingId?: string,
): CategoryValidationResult {
  const name = normalizeCategoryName(input.name ?? "");
  const code = normalizeCategoryCode(input.code ?? "");

  if (!name) return { ok: false, error: "Category Name is required." };
  if (!code) return { ok: false, error: "Category Code is required." };
  if (code.length > 16) {
    return { ok: false, error: "Category Code must be 16 characters or fewer." };
  }

  let displayOrder = 0;
  if (input.displayOrder !== undefined && String(input.displayOrder).trim() !== "") {
    const parsed = Number(input.displayOrder);
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 0) {
      return { ok: false, error: "Display Order must be a whole number (0 or greater)." };
    }
    displayOrder = parsed;
  }

  const nameLower = name.toLowerCase();
  const codeLower = code.toLowerCase();

  for (const row of existing) {
    if (editingId && row.id === editingId) continue;
    if (normalizeCategoryCode(row.code).toLowerCase() === codeLower) {
      return {
        ok: false,
        error: `Category Code "${code}" already exists in this company.`,
      };
    }
    if (normalizeCategoryName(row.name).toLowerCase() === nameLower) {
      return {
        ok: false,
        error: `Category Name "${name}" already exists in this company.`,
      };
    }
  }

  const descClean = (input.description ?? "").trim();

  return {
    ok: true,
    normalized: {
      name,
      code,
      description: descClean || null,
      displayOrder,
    },
  };
}

/**
 * Counts linked products per category (resolving both direct `category_id`
 * and parent model `category_id` without double-counting any product).
 */
export function computeProductCountsByCategory(
  products: readonly { id: string; category_id: string | null; vehicle_model_id: string | null }[],
  models: readonly { id: string; category_id: string | null }[],
): {
  productCountByCategory: Map<string, number>;
  modelCountByCategory: Map<string, number>;
  totalProducts: number;
} {
  const modelToCat = new Map<string, string>();
  const modelCountByCategory = new Map<string, number>();

  for (const m of models) {
    if (m.category_id) {
      modelToCat.set(m.id, m.category_id);
      modelCountByCategory.set(m.category_id, (modelCountByCategory.get(m.category_id) ?? 0) + 1);
    }
  }

  const productCountByCategory = new Map<string, number>();
  for (const p of products) {
    const catId = p.category_id || (p.vehicle_model_id ? modelToCat.get(p.vehicle_model_id) : null);
    if (catId) {
      productCountByCategory.set(catId, (productCountByCategory.get(catId) ?? 0) + 1);
    }
  }

  return {
    productCountByCategory,
    modelCountByCategory,
    totalProducts: products.length,
  };
}

/**
 * Builds dropdown options for product forms:
 * - Shows active categories for new assignments.
 * - Keeps an inactive category visible when editing a product already linked to it.
 */
export function buildCategorySelectOptions(
  categories: readonly CategoryIdentityLike[],
  currentCategoryId?: string | null,
): { value: string; label: string }[] {
  return [...categories]
    .filter((t) => t.active || (!!currentCategoryId && t.id === currentCategoryId))
    .sort((a, b) => {
      const oa = a.display_order ?? 0;
      const ob = b.display_order ?? 0;
      if (oa !== ob) return oa - ob;
      return a.name.localeCompare(b.name);
    })
    .map((t) => ({
      value: t.id,
      label: t.active ? `${t.code} · ${t.name}` : `${t.code} · ${t.name} (Inactive)`,
    }));
}

/**
 * Surgically refreshes category & product-master caches after a category mutation.
 * Does NOT clear unrelated product image caches.
 */
export function invalidateCategoryQueries(
  queryClient: QueryClient,
  workspaceId: string | undefined,
): void {
  if (!workspaceId) return;
  queryClient.invalidateQueries({ queryKey: ["categories", workspaceId] });
  queryClient.invalidateQueries({ queryKey: ["categories-detailed", workspaceId] });
  queryClient.invalidateQueries({ queryKey: ["flow-dash", "masters", workspaceId] });
  queryClient.invalidateQueries({ queryKey: ["free-stock", workspaceId] });
  queryClient.invalidateQueries({ queryKey: ["action-board", workspaceId] });
}
