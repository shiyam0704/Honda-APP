import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  listCategories,
  listColourGroups,
  listColours,
  listProducts,
  listVehicleModels,
  listVehicleVariants,
  unwrap,
} from "@/services/database";
import { SelectField } from "@/components/app/FormFields";
import { buildCategorySelectOptions } from "@/lib/product-categories";

export interface CategoryRow { id: string; name: string; code: string; active: boolean }
export interface VehicleModelRow { id: string; name: string; category_id: string; active: boolean }
export interface VehicleVariantRow { id: string; name: string; vehicle_model_id: string; active: boolean }
export interface ColourGroupRow { id: string; name: string; active: boolean }
export interface ColourRow { id: string; name: string; hex: string | null; active: boolean; colour_group_id: string }

export function useVehicleCatalog(workspaceId: string | undefined) {
  const categories = useQuery({
    queryKey: ["categories", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      return unwrap(await listCategories<CategoryRow>(workspaceId!, { columns: "id, name, code, active" }));
    },
  });
  const models = useQuery({
    queryKey: ["vehicle_models", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      return unwrap(await listVehicleModels<VehicleModelRow>(workspaceId!, { columns: "id, name, category_id, active" }));
    },
  });
  const variants = useQuery({
    queryKey: ["vehicle_variants", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      return unwrap(await listVehicleVariants<VehicleVariantRow>(workspaceId!, { columns: "id, name, vehicle_model_id, active" }));
    },
  });
  const colourGroups = useQuery({
    queryKey: ["colour_groups", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      return unwrap(await listColourGroups<ColourGroupRow>(workspaceId!, { columns: "id, name, active" }));
    },
  });
  const colours = useQuery({
    queryKey: ["colours", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      return unwrap(await listColours<ColourRow>(workspaceId!, { columns: "id, name, hex, active, colour_group_id" }));
    },
  });
  return {
    categories: categories.data ?? [],
    models: models.data ?? [],
    variants: variants.data ?? [],
    colourGroups: colourGroups.data ?? [],
    colours: colours.data ?? [],
    isLoading: categories.isLoading || models.isLoading || variants.isLoading || colourGroups.isLoading || colours.isLoading,
  };
}

/** Sets of model/variant/colour ids that still have an ACTIVE product. */
export function useActiveProductSets(workspaceId: string | undefined) {
  const q = useQuery({
    queryKey: ["active-product-sets", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () => {
      return unwrap(
        await listProducts<{ vehicle_model_id: string | null; vehicle_variant_id: string | null; colour_id: string | null }>(
          workspaceId!,
          {
            activeOnly: true,
            columns: "vehicle_model_id, vehicle_variant_id, colour_id, active",
          },
        ),
      );
    },
  });
  return useMemo(() => {
    const models = new Set<string>();
    const variants = new Set<string>();
    const colours = new Set<string>();
    for (const p of q.data ?? []) {
      if (p.vehicle_model_id) models.add(p.vehicle_model_id);
      if (p.vehicle_variant_id) variants.add(p.vehicle_variant_id);
      if (p.colour_id) colours.add(p.colour_id);
    }
    return { models, variants, colours, ready: !!q.data };
  }, [q.data]);
}

export function VehicleCascadeSelect({
  workspaceId,
  categoryId,
  vehicleModelId,
  vehicleVariantId,
  colourGroupId,
  colourId,
  onChange,
  restrictToProducts = false,
}: {
  workspaceId: string | undefined;
  categoryId: string | null | undefined;
  vehicleModelId: string | null | undefined;
  vehicleVariantId: string | null | undefined;
  colourGroupId: string | null | undefined;
  colourId: string | null | undefined;
  onChange: (v: {
    category_id: string | null;
    vehicle_model_id: string | null;
    vehicle_variant_id: string | null;
    colour_group_id: string | null;
    colour_id: string | null;
  }) => void;
  /** Only offer models/variants/colours that still have an active product. */
  restrictToProducts?: boolean;
}) {
  const { categories, models, variants, colourGroups, colours } = useVehicleCatalog(workspaceId);
  const activeProducts = useActiveProductSets(restrictToProducts ? workspaceId : undefined);
  const allow = (set: Set<string>, id: string, current: string | null | undefined) =>
    !restrictToProducts || !activeProducts.ready || set.size === 0 || set.has(id) || id === current;

  const categoryOptions = useMemo(
    () => buildCategorySelectOptions(categories, categoryId),
    [categories, categoryId],
  );
  const modelOptions = useMemo(
    () => (!categoryId ? [] : models.filter((m) => m.active && m.category_id === categoryId && allow(activeProducts.models, m.id, vehicleModelId)).map((m) => ({ value: m.id, label: m.name }))),
    [models, categoryId, activeProducts, vehicleModelId],
  );
  const variantOptions = useMemo(
    () => (!vehicleModelId ? [] : variants.filter((v) => v.active && v.vehicle_model_id === vehicleModelId && allow(activeProducts.variants, v.id, vehicleVariantId)).map((v) => ({ value: v.id, label: v.name }))),
    [variants, vehicleModelId, activeProducts, vehicleVariantId],
  );
  const groupOptions = useMemo(
    () => colourGroups.filter((g) => g.active).map((g) => ({ value: g.id, label: g.name })),
    [colourGroups],
  );
  const colourOptions = useMemo(
    () => (!colourGroupId ? [] : colours.filter((c) => c.active && c.colour_group_id === colourGroupId && allow(activeProducts.colours, c.id, colourId)).map((c) => ({ value: c.id, label: c.name }))),
    [colours, colourGroupId, activeProducts, colourId],
  );

  const currentColour = colours.find((c) => c.id === colourId);

  const base = {
    category_id: categoryId ?? null,
    vehicle_model_id: vehicleModelId ?? null,
    vehicle_variant_id: vehicleVariantId ?? null,
    colour_group_id: colourGroupId ?? null,
    colour_id: colourId ?? null,
  };

  return (
    <>
      <SelectField
        label="Category *"
        value={categoryId ?? ""}
        onChange={(v) => onChange({ ...base, category_id: v || null, vehicle_model_id: null, vehicle_variant_id: null })}
        options={categoryOptions}
      />
      <SelectField
        label="Model *"
        value={vehicleModelId ?? ""}
        onChange={(v) => onChange({ ...base, vehicle_model_id: v || null, vehicle_variant_id: null })}
        options={modelOptions}
      />
      <SelectField
        label="Variant"
        value={vehicleVariantId ?? ""}
        onChange={(v) => onChange({ ...base, vehicle_variant_id: v || null })}
        options={variantOptions}
      />
      <SelectField
        label="Colour Group"
        value={colourGroupId ?? ""}
        onChange={(v) => onChange({ ...base, colour_group_id: v || null, colour_id: null })}
        options={groupOptions}
      />
      <div className="space-y-1.5">
        <SelectField
          label="Colour"
          value={colourId ?? ""}
          onChange={(v) => onChange({ ...base, colour_id: v || null })}
          options={colourOptions}
        />
        {currentColour?.hex && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-block h-4 w-4 rounded-full border border-glass-border" style={{ backgroundColor: currentColour.hex }} />
            {currentColour.hex}
          </div>
        )}
      </div>
    </>
  );
}

export function ColourSwatch({ hex, name }: { hex: string | null | undefined; name?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <span className="inline-block h-3.5 w-3.5 rounded-full ring-1 ring-black/25 dark:ring-white/45 shrink-0" style={{ backgroundColor: hex ?? "transparent" }} />
      {name ?? "—"}
    </span>
  );
}
