import { writeWorkbook, readWorkbookSheets, type ImportError, type ImportResult } from "@/components/app/ImportExportBar";
import { batchRun, insertOne, updateById } from "@/services/database";

function truthy(v: unknown) {
  const s = String(v ?? "").trim().toLowerCase();
  return s === "" || s === "yes" || s === "y" || s === "true" || s === "1" || s === "active";
}

// ---------- CATEGORIES / MODELS / VARIANTS ----------

export interface CategoryEntry { id: string; name: string; code: string; active: boolean }
export interface ModelEntry { id: string; name: string; category_id: string; active: boolean }
export interface VariantEntry { id: string; name: string; vehicle_model_id: string; active: boolean }

const CATEGORY_HEADER = ["code", "name", "active"];
const MODEL_HEADER = ["category_code", "name", "active"];
const VARIANT_HEADER = ["category_code", "model_name", "name", "active"];

export function exportCategoriesWorkbook(
  categories: CategoryEntry[],
  models: ModelEntry[],
  variants: VariantEntry[],
) {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const modelById = new Map(models.map((m) => [m.id, m]));
  writeWorkbook(`categories-${new Date().toISOString().slice(0, 10)}.xlsx`, [
    {
      name: "Categories",
      header: CATEGORY_HEADER,
      rows: categories.map((c) => ({ code: c.code, name: c.name, active: c.active ? "Yes" : "No" })),
    },
    {
      name: "Models",
      header: MODEL_HEADER,
      rows: models.map((m) => ({
        category_code: catById.get(m.category_id)?.code ?? "",
        name: m.name,
        active: m.active ? "Yes" : "No",
      })),
    },
    {
      name: "Variants",
      header: VARIANT_HEADER,
      rows: variants.map((v) => {
        const m = modelById.get(v.vehicle_model_id);
        return {
          category_code: m ? catById.get(m.category_id)?.code ?? "" : "",
          model_name: m?.name ?? "",
          name: v.name,
          active: v.active ? "Yes" : "No",
        };
      }),
    },
  ]);
}

export function downloadCategoriesTemplate() {
  writeWorkbook("categories-template.xlsx", [
    {
      name: "Categories",
      header: CATEGORY_HEADER,
      rows: [{ code: "MC", name: "Motorcycle", active: "Yes" }],
    },
    {
      name: "Models",
      header: MODEL_HEADER,
      rows: [{ category_code: "MC", name: "Shine 125", active: "Yes" }],
    },
    {
      name: "Variants",
      header: VARIANT_HEADER,
      rows: [{ category_code: "MC", model_name: "Shine 125", name: "DLX", active: "Yes" }],
    },
  ]);
}

export async function importCategoriesWorkbook(
  file: File,
  workspaceId: string,
  existing: { categories: CategoryEntry[]; models: ModelEntry[]; variants: VariantEntry[] },
): Promise<ImportResult> {
  const sheets = await readWorkbookSheets(file);
  const errors: ImportError[] = [];
  let inserted = 0;
  let updated = 0;

  const catByCode = new Map(existing.categories.map((c) => [c.code.toLowerCase(), { ...c }]));
  const modelByKey = new Map(
    existing.models.map((m) => [`${m.category_id}::${m.name.toLowerCase()}`, { ...m }]),
  );
  const variantByKey = new Map(
    existing.variants.map((v) => [`${v.vehicle_model_id}::${v.name.toLowerCase()}`, { ...v }]),
  );

  // 1. Categories
  const catRows = sheets["Categories"] ?? [];
  const catGroups = new Map<string, { rowNumber: number; code: string; name: string; active: boolean }[]>();
  for (let i = 0; i < catRows.length; i++) {
    const r = catRows[i];
    const rowNumber = i + 2;
    const code = String(r["code"] ?? "").trim().toUpperCase().replace(/\s+/g, "");
    const name = String(r["name"] ?? "").trim();
    if (!code && !name) continue;
    if (!code) { errors.push({ rowNumber, sheet: "Categories", error: "code is required" }); continue; }
    if (!name) { errors.push({ rowNumber, sheet: "Categories", ref: code, error: "name is required" }); continue; }
    const active = truthy(r["active"]);
    const key = code.toLowerCase();
    const list = catGroups.get(key) ?? [];
    list.push({ rowNumber, code, name, active });
    catGroups.set(key, list);
  }
  await batchRun(Array.from(catGroups.entries()), async ([key, ops]) => {
    for (const op of ops) {
      const existingCat = catByCode.get(key);
      if (existingCat) {
        const res = await updateById<CategoryEntry>({
          table: "categories",
          id: existingCat.id,
          patch: { name: op.name, active: op.active },
          returning: "id, name, code, active",
        });
        if (!res.ok || !res.data) {
          errors.push({ rowNumber: op.rowNumber, sheet: "Categories", ref: op.code, error: res.error?.message ?? "Update failed" });
          continue;
        }
        catByCode.set(key, res.data);
        updated++;
      } else {
        const res = await insertOne<CategoryEntry>({
          table: "categories",
          values: { workspace_id: workspaceId, code: op.code, name: op.name, active: op.active },
          returning: "id, name, code, active",
        });
        if (!res.ok || !res.data) {
          errors.push({ rowNumber: op.rowNumber, sheet: "Categories", ref: op.code, error: res.error?.message ?? "Insert failed" });
          continue;
        }
        catByCode.set(key, res.data);
        inserted++;
      }
    }
  });

  async function ensureCategoryByCode(code: string, rowNumber: number, sheet: string): Promise<CategoryEntry | null> {
    const found = catByCode.get(code.toLowerCase());
    if (found) return found;
    const res = await insertOne<CategoryEntry>({
      table: "categories",
      values: { workspace_id: workspaceId, code, name: code, active: true },
      returning: "id, name, code, active",
    });
    if (!res.ok || !res.data) {
      errors.push({ rowNumber, sheet, ref: code, error: `Auto-create category failed: ${res.error?.message ?? "unknown error"}` });
      return null;
    }
    catByCode.set(code.toLowerCase(), res.data);
    inserted++;
    return res.data;
  }

  // 2. Models
  const modelRows = sheets["Models"] ?? [];
  const modelGroups = new Map<string, { rowNumber: number; code: string; catId: string; name: string; active: boolean }[]>();
  for (let i = 0; i < modelRows.length; i++) {
    const r = modelRows[i];
    const rowNumber = i + 2;
    const code = String(r["category_code"] ?? "").trim().toUpperCase().replace(/\s+/g, "");
    const name = String(r["name"] ?? "").trim();
    if (!code && !name) continue;
    if (!code) { errors.push({ rowNumber, sheet: "Models", error: "category_code is required" }); continue; }
    if (!name) { errors.push({ rowNumber, sheet: "Models", ref: code, error: "name is required" }); continue; }
    const cat = await ensureCategoryByCode(code, rowNumber, "Models");
    if (!cat) continue;
    const active = truthy(r["active"]);
    const key = `${cat.id}::${name.toLowerCase()}`;
    const list = modelGroups.get(key) ?? [];
    list.push({ rowNumber, code, catId: cat.id, name, active });
    modelGroups.set(key, list);
  }
  await batchRun(Array.from(modelGroups.entries()), async ([key, ops]) => {
    for (const op of ops) {
      const existingModel = modelByKey.get(key);
      if (existingModel) {
        const res = await updateById<ModelEntry>({
          table: "vehicle_models",
          id: existingModel.id,
          patch: { active: op.active },
          returning: "id, name, category_id, active",
        });
        if (!res.ok || !res.data) {
          errors.push({ rowNumber: op.rowNumber, sheet: "Models", ref: `${op.code}/${op.name}`, error: res.error?.message ?? "Update failed" });
          continue;
        }
        modelByKey.set(key, res.data);
        updated++;
      } else {
        const res = await insertOne<ModelEntry>({
          table: "vehicle_models",
          values: { workspace_id: workspaceId, category_id: op.catId, name: op.name, active: op.active },
          returning: "id, name, category_id, active",
        });
        if (!res.ok || !res.data) {
          errors.push({ rowNumber: op.rowNumber, sheet: "Models", ref: `${op.code}/${op.name}`, error: res.error?.message ?? "Insert failed" });
          continue;
        }
        modelByKey.set(key, res.data);
        inserted++;
      }
    }
  });

  async function ensureModel(catCode: string, modelName: string, rowNumber: number, sheet: string) {
    const cat = await ensureCategoryByCode(catCode, rowNumber, sheet);
    if (!cat) return null;
    const key = `${cat.id}::${modelName.toLowerCase()}`;
    const found = modelByKey.get(key);
    if (found) return found;
    const res = await insertOne<ModelEntry>({
      table: "vehicle_models",
      values: { workspace_id: workspaceId, category_id: cat.id, name: modelName, active: true },
      returning: "id, name, category_id, active",
    });
    if (!res.ok || !res.data) {
      errors.push({ rowNumber, sheet, ref: `${catCode}/${modelName}`, error: `Auto-create model failed: ${res.error?.message ?? "unknown error"}` });
      return null;
    }
    modelByKey.set(key, res.data);
    inserted++;
    return res.data;
  }

  // 3. Variants
  const varRows = sheets["Variants"] ?? [];
  const varGroups = new Map<string, { rowNumber: number; code: string; modelName: string; modelId: string; name: string; active: boolean }[]>();
  for (let i = 0; i < varRows.length; i++) {
    const r = varRows[i];
    const rowNumber = i + 2;
    const code = String(r["category_code"] ?? "").trim().toUpperCase().replace(/\s+/g, "");
    const modelName = String(r["model_name"] ?? "").trim();
    const name = String(r["name"] ?? "").trim();
    if (!code && !modelName && !name) continue;
    if (!code) { errors.push({ rowNumber, sheet: "Variants", error: "category_code is required" }); continue; }
    if (!modelName) { errors.push({ rowNumber, sheet: "Variants", ref: code, error: "model_name is required" }); continue; }
    if (!name) { errors.push({ rowNumber, sheet: "Variants", ref: `${code}/${modelName}`, error: "name is required" }); continue; }
    const model = await ensureModel(code, modelName, rowNumber, "Variants");
    if (!model) continue;
    const active = truthy(r["active"]);
    const key = `${model.id}::${name.toLowerCase()}`;
    const list = varGroups.get(key) ?? [];
    list.push({ rowNumber, code, modelName, modelId: model.id, name, active });
    varGroups.set(key, list);
  }
  await batchRun(Array.from(varGroups.entries()), async ([key, ops]) => {
    for (const op of ops) {
      const existingVar = variantByKey.get(key);
      if (existingVar) {
        const res = await updateById<VariantEntry>({
          table: "vehicle_variants",
          id: existingVar.id,
          patch: { active: op.active },
          returning: "id, name, vehicle_model_id, active",
        });
        if (!res.ok || !res.data) {
          errors.push({ rowNumber: op.rowNumber, sheet: "Variants", ref: `${op.code}/${op.modelName}/${op.name}`, error: res.error?.message ?? "Update failed" });
          continue;
        }
        variantByKey.set(key, res.data);
        updated++;
      } else {
        const res = await insertOne<VariantEntry>({
          table: "vehicle_variants",
          values: { workspace_id: workspaceId, vehicle_model_id: op.modelId, name: op.name, active: op.active },
          returning: "id, name, vehicle_model_id, active",
        });
        if (!res.ok || !res.data) {
          errors.push({ rowNumber: op.rowNumber, sheet: "Variants", ref: `${op.code}/${op.modelName}/${op.name}`, error: res.error?.message ?? "Insert failed" });
          continue;
        }
        variantByKey.set(key, res.data);
        inserted++;
      }
    }
  });

  return { inserted, updated, errors };
}

// ---------- COLOUR GROUPS / COLOURS ----------

export interface ColourGroupEntry { id: string; name: string; active: boolean }
export interface ColourEntry { id: string; name: string; hex: string | null; active: boolean; colour_group_id: string }

const GROUP_HEADER = ["name", "hex", "active"];
const COLOUR_HEADER = ["group_name", "name", "hex", "active"];

export function exportColoursWorkbook(groups: ColourGroupEntry[], colours: ColourEntry[]) {
  const groupById = new Map(groups.map((g) => [g.id, g]));
  writeWorkbook(`colours-${new Date().toISOString().slice(0, 10)}.xlsx`, [
    {
      name: "Colour Groups",
      header: GROUP_HEADER,
      rows: groups.map((g) => ({ name: g.name, hex: "", active: g.active ? "Yes" : "No" })),
    },
    {
      name: "Colours",
      header: COLOUR_HEADER,
      rows: colours.map((c) => ({
        group_name: groupById.get(c.colour_group_id)?.name ?? "",
        name: c.name,
        hex: c.hex ?? "",
        active: c.active ? "Yes" : "No",
      })),
    },
  ]);
}

export function downloadColoursTemplate() {
  writeWorkbook("colours-template.xlsx", [
    {
      name: "Colour Groups",
      header: GROUP_HEADER,
      rows: [{ name: "Black", hex: "#111111", active: "Yes" }],
    },
    {
      name: "Colours",
      header: COLOUR_HEADER,
      rows: [{ group_name: "Black", name: "Matte Black", hex: "#0F0F0F", active: "Yes" }],
    },
  ]);
}

function normHex(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  const h = s.startsWith("#") ? s : `#${s}`;
  if (!/^#[0-9a-fA-F]{6}$/.test(h)) return null;
  return h.toUpperCase();
}

export async function importColoursWorkbook(
  file: File,
  workspaceId: string,
  existing: { groups: ColourGroupEntry[]; colours: ColourEntry[] },
): Promise<ImportResult> {
  const sheets = await readWorkbookSheets(file);
  const errors: ImportError[] = [];
  let inserted = 0;
  let updated = 0;

  const groupByName = new Map(existing.groups.map((g) => [g.name.toLowerCase(), { ...g }]));
  const colourByKey = new Map(
    existing.colours.map((c) => [`${c.colour_group_id}::${c.name.toLowerCase()}`, { ...c }]),
  );

  // 1. Groups
  const groupRows = sheets["Colour Groups"] ?? [];
  const groupOps = new Map<string, { rowNumber: number; name: string; active: boolean }[]>();
  for (let i = 0; i < groupRows.length; i++) {
    const r = groupRows[i];
    const rowNumber = i + 2;
    const name = String(r["name"] ?? "").trim();
    if (!name) continue;
    const active = truthy(r["active"]);
    const key = name.toLowerCase();
    const list = groupOps.get(key) ?? [];
    list.push({ rowNumber, name, active });
    groupOps.set(key, list);
  }
  await batchRun(Array.from(groupOps.entries()), async ([key, ops]) => {
    for (const op of ops) {
      const existingGroup = groupByName.get(key);
      if (existingGroup) {
        const res = await updateById<ColourGroupEntry>({
          table: "colour_groups",
          id: existingGroup.id,
          patch: { active: op.active },
          returning: "id, name, active",
        });
        if (!res.ok || !res.data) {
          errors.push({ rowNumber: op.rowNumber, sheet: "Colour Groups", ref: op.name, error: res.error?.message ?? "Update failed" });
          continue;
        }
        groupByName.set(key, res.data);
        updated++;
      } else {
        const res = await insertOne<ColourGroupEntry>({
          table: "colour_groups",
          values: { workspace_id: workspaceId, name: op.name, active: op.active },
          returning: "id, name, active",
        });
        if (!res.ok || !res.data) {
          errors.push({ rowNumber: op.rowNumber, sheet: "Colour Groups", ref: op.name, error: res.error?.message ?? "Insert failed" });
          continue;
        }
        groupByName.set(key, res.data);
        inserted++;
      }
    }
  });

  async function ensureGroup(name: string, rowNumber: number, sheet: string) {
    const found = groupByName.get(name.toLowerCase());
    if (found) return found;
    const res = await insertOne<ColourGroupEntry>({
      table: "colour_groups",
      values: { workspace_id: workspaceId, name, active: true },
      returning: "id, name, active",
    });
    if (!res.ok || !res.data) {
      errors.push({ rowNumber, sheet, ref: name, error: `Auto-create group failed: ${res.error?.message ?? "unknown error"}` });
      return null;
    }
    groupByName.set(name.toLowerCase(), res.data);
    inserted++;
    return res.data;
  }

  // 2. Colours
  const colourRows = sheets["Colours"] ?? [];
  const colourOps = new Map<string, { rowNumber: number; groupName: string; groupId: string; name: string; hex: string | null; active: boolean }[]>();
  for (let i = 0; i < colourRows.length; i++) {
    const r = colourRows[i];
    const rowNumber = i + 2;
    const groupName = String(r["group_name"] ?? "").trim();
    const name = String(r["name"] ?? "").trim();
    if (!groupName && !name) continue;
    if (!groupName) { errors.push({ rowNumber, sheet: "Colours", error: "group_name is required" }); continue; }
    if (!name) { errors.push({ rowNumber, sheet: "Colours", ref: groupName, error: "name is required" }); continue; }
    const rawHex = String(r["hex"] ?? "").trim();
    let hex: string | null = null;
    if (rawHex) {
      const h = normHex(rawHex);
      if (!h) { errors.push({ rowNumber, sheet: "Colours", ref: `${groupName}/${name}`, error: `Invalid hex "${rawHex}" (expected #RRGGBB)` }); continue; }
      hex = h;
    }
    const active = truthy(r["active"]);
    const group = await ensureGroup(groupName, rowNumber, "Colours");
    if (!group) continue;
    const key = `${group.id}::${name.toLowerCase()}`;
    const list = colourOps.get(key) ?? [];
    list.push({ rowNumber, groupName, groupId: group.id, name, hex, active });
    colourOps.set(key, list);
  }
  await batchRun(Array.from(colourOps.entries()), async ([key, ops]) => {
    for (const op of ops) {
      const existingColour = colourByKey.get(key);
      if (existingColour) {
        const res = await updateById<ColourEntry>({
          table: "colours",
          id: existingColour.id,
          patch: { hex: op.hex, active: op.active },
          returning: "id, name, hex, active, colour_group_id",
        });
        if (!res.ok || !res.data) {
          errors.push({ rowNumber: op.rowNumber, sheet: "Colours", ref: `${op.groupName}/${op.name}`, error: res.error?.message ?? "Update failed" });
          continue;
        }
        colourByKey.set(key, res.data);
        updated++;
      } else {
        const res = await insertOne<ColourEntry>({
          table: "colours",
          values: { workspace_id: workspaceId, colour_group_id: op.groupId, name: op.name, hex: op.hex, active: op.active },
          returning: "id, name, hex, active, colour_group_id",
        });
        if (!res.ok || !res.data) {
          errors.push({ rowNumber: op.rowNumber, sheet: "Colours", ref: `${op.groupName}/${op.name}`, error: res.error?.message ?? "Insert failed" });
          continue;
        }
        colourByKey.set(key, res.data);
        inserted++;
      }
    }
  });

  return { inserted, updated, errors };
}
