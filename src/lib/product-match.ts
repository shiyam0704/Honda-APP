import type { SupplierRow } from "@/lib/supplier-import";

/**
 * Supplier product codes change from time to time, so uploaded stock rows are
 * matched to the catalogue on model + variant + colour. The code (SKU) is only
 * a last-resort fallback.
 */
export interface CatalogProduct {
  id: string;
  name: string;
  sku: string;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  vehicle_models?: { name: string } | null;
  vehicle_variants?: { name: string } | null;
  colours?: { name: string } | null;
}

/** Select list for the product catalogue, including the names used for matching. */
export const PRODUCT_MATCH_SELECT =
  "id, name, sku, vehicle_model_id, vehicle_variant_id, colour_id, vehicle_models(name), vehicle_variants(name), colours(name)";

const n = (s: string | null | undefined) =>
  (s ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export type ProductResolver<T extends CatalogProduct> = (row: SupplierRow) => T | undefined;

export function buildProductLookup<T extends CatalogProduct>(products: T[]): ProductResolver<T> {
  // Duplicate catalogue rows for the same model + variant + colour are common.
  // They describe the same bike, so the first one (by id) is picked instead of
  // discarding the key — dropping it used to push the row onto the supplier-code
  // fallback, which could land on a product of a completely different colour.
  const combo = new Map<string, T>();
  const pair = new Map<string, T>();
  const code = new Map<string, T | null>();
  const first = (m: Map<string, T>, key: string, p: T) => {
    if (!key.trim()) return;
    const cur = m.get(key);
    if (!cur || p.id < cur.id) m.set(key, p);
  };
  const put = (m: Map<string, T | null>, key: string, p: T) => {
    if (!key.trim()) return;
    const cur = m.get(key);
    if (cur === undefined) m.set(key, p);
    else if (cur && cur.id !== p.id) m.set(key, null);
  };

  for (const p of products) {
    const model = n(p.vehicle_models?.name);
    const variant = n(p.vehicle_variants?.name);
    const colour = n(p.colours?.name);
    if (colour) {
      if (model && variant) first(combo, `${model}|${variant}|${colour}`, p);
      if (variant) first(pair, `v:${variant}|${colour}`, p);
      if (model) first(pair, `m:${model}|${colour}`, p);
    }
    put(code, n(p.sku), p);
    put(code, n(p.name), p);
  }

  return (row: SupplierRow) => {
    const model = n(row.model_name);
    const variant = n(row.model_variant);
    const colour = n(row.colour_name);
    const byColour =
      (colour && model && variant ? combo.get(`${model}|${variant}|${colour}`) : undefined) ??
      (colour && variant ? pair.get(`v:${variant}|${colour}`) : undefined) ??
      (colour && model ? pair.get(`m:${model}|${colour}`) : undefined);
    if (byColour) return byColour;
    // The supplier code is only trusted when the file gives no colour to match on:
    // codes are reused across colours, so it must never override a stated colour.
    if (colour) return undefined;
    return code.get(n(row.product_name)) ?? undefined;
  };
}

/** Minimal colour row used to keep a unit's colour faithful to the uploaded file. */
export interface CatalogColour {
  id: string;
  name: string;
}

/**
 * The colour written on a unit comes from the file, not from the product it was
 * matched to. Returns the catalogue colour id for a file colour name, or null.
 */
export function buildColourLookup(colours: CatalogColour[]) {
  const m = new Map<string, string>();
  for (const c of colours) {
    const key = n(c.name);
    if (!key) continue;
    const cur = m.get(key);
    if (!cur || c.id < cur) m.set(key, c.id);
  }
  return (name: string | null | undefined) => m.get(n(name ?? "")) ?? null;
}


/** Human label for a row that no product matched, naming what to create. */
export function describeUnmatchedProduct(row: SupplierRow): string {
  const parts = [row.model_name, row.model_variant, row.colour_name].map((v) => (v ?? "").trim()).filter(Boolean);
  if (parts.length === 0) return row.product_name?.trim() || "—";
  return parts.join(" · ");
}
