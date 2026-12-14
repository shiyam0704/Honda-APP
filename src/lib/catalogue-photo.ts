export interface CatalogueProductPhoto {
  id: string;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  photo_url: string | null;
}

/**
 * Returns the colour IDs available for a given model + optional variant.
 * If a variant is selected and has products with colours, only colours belonging
 * to that variant are returned so users never see mismatched variant-colour pairs.
 */
export function availableColourIdsForSelection(
  products: readonly CatalogueProductPhoto[],
  modelId: string,
  variantId: string | null,
): string[] {
  const modelRows = products.filter((p) => p.vehicle_model_id === modelId && p.colour_id);
  const scoped =
    variantId && modelRows.some((p) => p.vehicle_variant_id === variantId)
      ? modelRows.filter((p) => p.vehicle_variant_id === variantId)
      : modelRows;

  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of scoped) {
    if (r.colour_id && !seen.has(r.colour_id)) {
      seen.add(r.colour_id);
      out.push(r.colour_id);
    }
  }
  return out;
}

/**
 * Resolves the exact vehicle photo path for the active (model, variant, colour) selection.
 *
 * Strict colour fidelity rule:
 * - When a colour is selected, NEVER fall back to a different colour's image.
 * - When both variant and colour are selected, require an exact (variant, colour) match.
 * - Model-level fallback is only used when no specific colour is selected.
 */
export function resolveCataloguePhoto(
  products: readonly CatalogueProductPhoto[],
  model: { id: string; image_url: string | null },
  variantId: string | null,
  colourId: string | null,
): string | null {
  const forModel = products.filter((p) => p.vehicle_model_id === model.id && p.photo_url);

  if (variantId && colourId) {
    const exact = forModel.find(
      (p) => p.vehicle_variant_id === variantId && p.colour_id === colourId,
    );
    return exact?.photo_url ?? null;
  }

  if (colourId) {
    const byColour = forModel.find((p) => p.colour_id === colourId);
    return byColour?.photo_url ?? null;
  }

  if (variantId) {
    const byVariant = forModel.find((p) => p.vehicle_variant_id === variantId);
    return byVariant?.photo_url ?? model.image_url ?? null;
  }

  return model.image_url ?? forModel[0]?.photo_url ?? null;
}
