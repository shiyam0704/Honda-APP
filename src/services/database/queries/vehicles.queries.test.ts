import { describe, expect, it } from "vitest";
import {
  deleteCategoryCascade,
  deleteColourGroupCascade,
  formatTaxonomyDeleteError,
} from "./vehicles.queries";
import type { DbClient } from "../types/database.types";

type Row = Record<string, unknown>;

function createFakeDb(seed: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = Object.fromEntries(
    Object.entries(seed).map(([k, rows]) => [k, rows.map((r) => ({ ...r }))]),
  );
  const deleteLog: Array<{ table: string; ids: string[] }> = [];

  const client = {
    from(table: string) {
      let mode: "select" | "delete" = "select";
      const filters: Array<(row: Row) => boolean> = [];

      const builder: Record<string, unknown> = {
        select() {
          mode = "select";
          return builder;
        },
        delete() {
          mode = "delete";
          return builder;
        },
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return builder;
        },
        in(col: string, vals: unknown[]) {
          const set = new Set(vals);
          filters.push((r) => set.has(r[col]));
          return builder;
        },
        then(resolve: (val: unknown) => void, reject?: (err: unknown) => void) {
          try {
            const list = tables[table] ?? [];
            const matched = list.filter((r) => filters.every((fn) => fn(r)));
            if (mode === "delete") {
              deleteLog.push({ table, ids: matched.map((r) => String(r.id)) });
              tables[table] = list.filter((r) => !filters.every((fn) => fn(r)));
              resolve({ data: null, error: null });
              return;
            }
            resolve({ data: matched, error: null, count: matched.length });
          } catch (err) {
            if (reject) reject(err);
          }
        },
      };
      return builder;
    },
  } as unknown as DbClient;

  return { client, tables, deleteLog };
}

describe("safe taxonomy cascade deletion", () => {
  it("deletes variants, models, then category in dependency order when unreferenced", async () => {
    const { client, tables, deleteLog } = createFakeDb({
      categories: [
        { id: "cat-1", workspace_id: "ws-1", name: "Big Wing" },
        { id: "cat-2", workspace_id: "ws-1", name: "Scooter" },
      ],
      vehicle_models: [
        { id: "mod-1", workspace_id: "ws-1", category_id: "cat-1", name: "CB350" },
        { id: "mod-2", workspace_id: "ws-1", category_id: "cat-1", name: "HNESS" },
        { id: "mod-3", workspace_id: "ws-1", category_id: "cat-2", name: "ACTIVA" },
      ],
      vehicle_variants: [
        { id: "var-1", workspace_id: "ws-1", vehicle_model_id: "mod-1", name: "DLX" },
        { id: "var-2", workspace_id: "ws-1", vehicle_model_id: "mod-2", name: "DLX PRO" },
        { id: "var-3", workspace_id: "ws-1", vehicle_model_id: "mod-3", name: "STD" },
      ],
      products: [],
      sales_allocations: [],
    });

    const res = await deleteCategoryCascade("ws-1", "cat-1", client);

    expect(res).toEqual({ deletedModels: 2, deletedVariants: 2 });
    expect(deleteLog.map((d) => d.table)).toEqual([
      "vehicle_variants",
      "vehicle_models",
      "categories",
    ]);
    expect(tables.categories.map((r) => r.id)).toEqual(["cat-2"]);
    expect(tables.vehicle_models.map((r) => r.id)).toEqual(["mod-3"]);
    expect(tables.vehicle_variants.map((r) => r.id)).toEqual(["var-3"]);
  });

  it("blocks category deletion without touching child models or variants when products reference them", async () => {
    const { client, tables, deleteLog } = createFakeDb({
      categories: [{ id: "cat-1", workspace_id: "ws-1", name: "Big Wing" }],
      vehicle_models: [{ id: "mod-1", workspace_id: "ws-1", category_id: "cat-1" }],
      vehicle_variants: [{ id: "var-1", workspace_id: "ws-1", vehicle_model_id: "mod-1" }],
      products: [{ id: "prod-1", workspace_id: "ws-1", category_id: "cat-1", vehicle_model_id: "mod-1", vehicle_variant_id: "var-1" }],
      sales_allocations: [],
    });

    await expect(deleteCategoryCascade("ws-1", "cat-1", client)).rejects.toThrow(
      /1 product still use/i,
    );
    expect(deleteLog).toHaveLength(0);
    expect(tables.categories).toHaveLength(1);
    expect(tables.vehicle_models).toHaveLength(1);
    expect(tables.vehicle_variants).toHaveLength(1);
  });

  it("deletes unused colours then colour group, and blocks if referenced by products", async () => {
    const ok = createFakeDb({
      colour_groups: [{ id: "grp-1", workspace_id: "ws-1", name: "Black" }],
      colours: [{ id: "col-1", workspace_id: "ws-1", colour_group_id: "grp-1", name: "P BLACK" }],
      products: [],
      sales_allocations: [],
    });
    const res = await deleteColourGroupCascade("ws-1", "grp-1", ok.client);
    expect(res).toEqual({ deletedColours: 1 });
    expect(ok.deleteLog.map((d) => d.table)).toEqual(["colours", "colour_groups"]);

    const blocked = createFakeDb({
      colour_groups: [{ id: "grp-1", workspace_id: "ws-1", name: "Black" }],
      colours: [{ id: "col-1", workspace_id: "ws-1", colour_group_id: "grp-1", name: "P BLACK" }],
      products: [{ id: "prod-1", workspace_id: "ws-1", colour_group_id: "grp-1", colour_id: "col-1" }],
      sales_allocations: [],
    });
    await expect(deleteColourGroupCascade("ws-1", "grp-1", blocked.client)).rejects.toThrow(
      /1 product still use/i,
    );
    expect(blocked.deleteLog).toHaveLength(0);
  });

  it("formats raw Postgres FK violation errors cleanly", () => {
    const msg = formatTaxonomyDeleteError(
      new Error('update or delete on table "categories" violates foreign key constraint "vehicle_models_vehicle_type_id_fkey" on table "vehicle_models"'),
      "category",
    );
    expect(msg).toBe("Cannot delete category — models still belong to this category.");
    expect(msg).not.toContain("vehicle_models_vehicle_type_id_fkey");
  });
});
