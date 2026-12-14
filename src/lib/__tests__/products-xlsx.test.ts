import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  autoMapProductColumn,
  buildProductExportRows,
  findMatchingCategory,
  parseProductsFromWorkbook,
  planFullMasterResolution,
  PRODUCT_EXPORT_COLUMNS,
  PRODUCT_HEADER_ALIAS_GROUPS,
  resolveCategoryCreateSpec,
  type ProductMasterLookups,
} from "../products-xlsx";
import { extractSheetRowsSmartFromWorkbook } from "@/components/app/ImportExportBar";
import { isUniqueConflictError, resolveMissingMastersInOrder } from "../product-masters";
import type { DbClient } from "@/services/database/types/database.types";

const WS_ID = "ws-prod-test";

const BASE_LOOKUPS: ProductMasterLookups = {
  categories: [
    { id: "cat-sc", code: "SC", name: "Scooter" },
    { id: "cat-mc", code: "MC", name: "Motorcycle" },
  ],
  models: [
    { id: "mod-act", category_id: "cat-sc", name: "ACTIVA 6G" },
    { id: "mod-shn", category_id: "cat-mc", name: "SHINE 125" },
  ],
  variants: [
    { id: "var-std", vehicle_model_id: "mod-act", name: "STD" },
    { id: "var-dlx", vehicle_model_id: "mod-act", name: "DLX" },
    { id: "var-drum", vehicle_model_id: "mod-shn", name: "DRUM" },
  ],
  colourGroups: [
    { id: "cg-blk", name: "Black" },
    { id: "cg-blu", name: "Blue" },
    { id: "cg-red", name: "Red" },
  ],
  colours: [
    { id: "col-blk", colour_group_id: "cg-blk", name: "PEARL NIGHTSTAR BLACK" },
    { id: "col-blu", colour_group_id: "cg-blu", name: "PEARL SIREN BLUE" },
    { id: "col-red", colour_group_id: "cg-red", name: "REBEL RED METALLIC" },
  ],
  existingProducts: [],
};

function makeWorkbook(sheets: { name: string; aoa: unknown[][] }[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.aoa);
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }
  return wb;
}

describe("autoMapProductColumn", () => {
  it("maps Honda Opening Stock headers automatically and ignores vehicle-specific columns", () => {
    expect(autoMapProductColumn("Model Category")).toBe("category");
    expect(autoMapProductColumn("Model Name")).toBe("model");
    expect(autoMapProductColumn("Model Variant")).toBe("variant");
    expect(autoMapProductColumn("Product Name")).toBe("name");
    expect(autoMapProductColumn("Model Code")).toBe("code");
    expect(autoMapProductColumn("Color")).toBe("colour");

    expect(autoMapProductColumn("Frame #")).toBe("ignore");
    expect(autoMapProductColumn("Engine No/Motor No")).toBe("ignore");
    expect(autoMapProductColumn("Physical Status")).toBe("ignore");
    expect(autoMapProductColumn("S.NO")).toBe("ignore");
    // Type Code in Honda Opening Stock holds "Product" on every row — must NEVER map to categoryCode
    expect(autoMapProductColumn("Type Code")).toBe("ignore");
  });
});

describe("category normalization and conflict-free code generation", () => {
  it("matches SC/Scooter/Scooters and MC/Motorcycle/Motorcycles without matching TEST Scooter", () => {
    const onlyTest = [{ id: "cat-test", code: "TSC", name: "TEST Scooter" }];
    expect(findMatchingCategory(onlyTest, "SC")).toBeUndefined();
    expect(findMatchingCategory(onlyTest, "Scooter")).toBeUndefined();
    expect(findMatchingCategory(onlyTest, "MC")).toBeUndefined();

    const prodCats = [
      { id: "cat-test", code: "TSC", name: "TEST Scooter" },
      { id: "cat-sc", code: "SC", name: "Scooter" },
      { id: "cat-mc", code: "MC", name: "Motorcycle" },
    ];
    expect(findMatchingCategory(prodCats, "SC")?.id).toBe("cat-sc");
    expect(findMatchingCategory(prodCats, " sc ")?.id).toBe("cat-sc");
    expect(findMatchingCategory(prodCats, "Scooters")?.id).toBe("cat-sc");
    expect(findMatchingCategory(prodCats, "MC")?.id).toBe("cat-mc");
    expect(findMatchingCategory(prodCats, "Motorcycles")?.id).toBe("cat-mc");

    // Reuses an existing category whose name is "SC" even if its code differs
    const legacySc = [{ id: "cat-legacy", code: "Product", name: "SC" }];
    expect(findMatchingCategory(legacySc, "SC")?.id).toBe("cat-legacy");
    expect(findMatchingCategory(legacySc, "Scooter")?.id).toBe("cat-legacy");
  });

  it("generates distinct codes/names when creating SC and MC from scratch", () => {
    const usedCodes = new Set(["tsc"]);
    const usedNames = new Set(["test scooter"]);
    const sc = resolveCategoryCreateSpec("SC", undefined, usedCodes, usedNames);
    expect(sc).toEqual({ code: "SC", name: "Scooter" });
    usedCodes.add(sc.code.toLowerCase());
    usedNames.add(sc.name.toLowerCase());

    const mc = resolveCategoryCreateSpec("MC", undefined, usedCodes, usedNames);
    expect(mc).toEqual({ code: "MC", name: "Motorcycle" });
    expect(mc.code).not.toBe(sc.code);
  });

  it("detects PostgreSQL 23505 and HTTP 409 unique conflict errors", () => {
    expect(isUniqueConflictError({ message: "duplicate key value violates unique constraint", code: "23505" })).toBe(true);
    expect(isUniqueConflictError({ message: "Key (workspace_id, code)=(ws, SC) already exists.", details: "categories_workspace_code_unique" })).toBe(true);
    expect(isUniqueConflictError({ message: "permission denied for table categories", code: "42501" })).toBe(false);
  });
});

describe("parseProductsFromWorkbook", () => {
  it("groups 197 Honda Opening Stock vehicle rows into unique product masters and infers Colour Group from Colours", () => {
    const combos = [
      ["Scooter", "ACTIVA 6G", "STD", "ACTIVA 6G STD BLACK", "SCV110F", "PEARL NIGHTSTAR BLACK"],
      ["Scooter", "ACTIVA 6G", "STD", "ACTIVA 6G STD BLUE", "SCV110F", "PEARL SIREN BLUE"],
      ["Scooter", "ACTIVA 6G", "DLX", "ACTIVA 6G DLX RED", "SCV110F", "REBEL RED METALLIC"],
      ["Motorcycle", "SHINE 125", "DRUM", "SHINE 125 DRUM BLACK", "CB125S", "PEARL NIGHTSTAR BLACK"],
    ];

    const aoa: unknown[][] = [
      ["Frame #", "Engine No/Motor No", "Model Category", "Model Name", "Model Variant", "Product Name", "Model Code", "Color", "Physical Status"],
    ];
    for (let i = 0; i < 197; i++) {
      const c = combos[i % combos.length];
      aoa.push([`ME4JF91${String(i).padStart(10, "0")}`, `JF91E${String(i).padStart(7, "0")}`, ...c, "In Stock"]);
    }

    const wb = makeWorkbook([{ name: "Opening Stock", aoa }]);
    const plan = parseProductsFromWorkbook(wb, WS_ID, BASE_LOOKUPS);

    expect(plan.isVehicleStockFile).toBe(true);
    expect(plan.totalSourceRows).toBe(197);
    expect(plan.uniqueProductsCount).toBe(4);
    expect(plan.duplicateSourceRowsCount).toBe(193);
    expect(plan.newProductsCount).toBe(4);
    expect(plan.errors).toHaveLength(0);
    expect(plan.toInsert).toHaveLength(4);
    // Disambiguated SKUs because SCV110F appeared across 3 distinct variant/colour combos
    expect(new Set(plan.toInsert.map((x) => x.sku)).size).toBe(4);
    // Colour Group inferred directly from existing colour record!
    expect(plan.toInsert[0].payload).toMatchObject({
      workspace_id: WS_ID,
      category_id: "cat-sc",
      vehicle_model_id: "mod-act",
      vehicle_variant_id: "var-std",
      colour_group_id: "cg-blk",
      colour_id: "col-blk",
    });

    // Re-importing the exact same 197-row file creates 0 duplicates
    const existingAfter = plan.toInsert.map((item, idx) => ({
      id: `p-${idx}`,
      sku: item.sku,
      name: item.name,
      category_id: String(item.payload.category_id),
      vehicle_model_id: String(item.payload.vehicle_model_id),
      vehicle_variant_id: (item.payload.vehicle_variant_id as string | null) ?? null,
      colour_group_id: (item.payload.colour_group_id as string | null) ?? null,
      colour_id: (item.payload.colour_id as string | null) ?? null,
    }));
    const reimport = parseProductsFromWorkbook(wb, WS_ID, {
      ...BASE_LOOKUPS,
      existingProducts: existingAfter,
    });
    expect(reimport.totalSourceRows).toBe(197);
    expect(reimport.uniqueProductsCount).toBe(4);
    expect(reimport.newProductsCount).toBe(0);
    expect(reimport.existingProductsCount).toBe(4);
    expect(reimport.errors).toHaveLength(0);
  });

  it("reports missing master references cleanly and resolves them when mapped via overrides", () => {
    const wb = makeWorkbook([
      {
        name: "Stock",
        aoa: [
          ["Frame #", "Model Category", "Model Name", "Model Variant", "Product Name", "Model Code", "Color"],
          ["F1", "Moped", "ACTIVA 6G", "STD", "ACTIVA 6G STD WHITE", "SCV110W", "PEARL WHITE"],
        ],
      },
    ]);

    const first = parseProductsFromWorkbook(wb, WS_ID, BASE_LOOKUPS);
    expect(first.newProductsCount).toBe(0);
    expect(first.missingMastersCount).toBe(1);
    expect(first.missingMasters[0]).toMatchObject({ kind: "category", label: "Moped" });

    // Map "Moped" -> existing "Scooter" and "PEARL WHITE" -> existing "PEARL NIGHTSTAR BLACK"
    const mapped = parseProductsFromWorkbook(wb, WS_ID, BASE_LOOKUPS, {
      overrides: {
        categories: { moped: "cat-sc" },
        colours: { "pearl white": "col-blk" },
      },
    });
    expect(mapped.newProductsCount).toBe(1);
    expect(mapped.missingMasters).toHaveLength(0);
    expect(mapped.errors).toHaveLength(0);
  });

  it("ignores Honda Type Code='Product' and assigns distinct suggested codes for SC (27) and MC (21) across 197 rows", () => {
    const aoa: unknown[][] = [
      ["Frame #", "Engine No/Motor No", "Type Code", "Model Category", "Model Name", "Model Variant", "Product Name", "Model Code", "Color", "Physical Status"],
    ];
    // Build 27 SC + 21 MC = 48 unique Honda product combinations distributed across 197 physical vehicle rows
    const combos: unknown[][] = [];
    for (let i = 0; i < 27; i++) {
      combos.push([
        "Product",
        "SC",
        `ACTIVA ${i % 3 === 0 ? "OBD2B" : i % 3 === 1 ? "125 OBD2B" : "DIO OBD2B"}`,
        `VAR-SC-${i % 9}`,
        `SCV110T4IDNH${String(i).padStart(3, "0")}`,
        "SCV110T",
        `SC COLOUR ${i % 6}`,
      ]);
    }
    for (let i = 0; i < 21; i++) {
      combos.push([
        "Product",
        "MC",
        `SHINE ${i % 2 === 0 ? "100 DX OBD2B" : "125 OBD2B"}`,
        `VAR-MC-${i % 7}`,
        `CD100RNT2IDNH${String(i).padStart(3, "0")}`,
        "CD100RNT",
        `MC COLOUR ${i % 5}`,
      ]);
    }
    for (let r = 0; r < 197; r++) {
      const c = combos[r % combos.length];
      aoa.push([`ME4FRAME${String(r).padStart(9, "0")}`, `ENG${String(r).padStart(9, "0")}`, ...c, "In Stock"]);
    }

    const wb = makeWorkbook([{ name: "output", aoa }]);
    const onlyTestLookups: ProductMasterLookups = {
      categories: [{ id: "cat-test", code: "TSC", name: "TEST Scooter" }],
      models: [{ id: "mod-test", category_id: "cat-test", name: "TEST Activa" }],
      variants: [{ id: "var-test", vehicle_model_id: "mod-test", name: "TEST Std" }],
      colourGroups: [{ id: "cg-test", name: "TEST Black Group" }],
      colours: [{ id: "col-test", colour_group_id: "cg-test", name: "TEST Black" }],
      existingProducts: [],
    };

    const plan = parseProductsFromWorkbook(wb, WS_ID, onlyTestLookups);
    expect(plan.totalSourceRows).toBe(197);
    expect(plan.uniqueProductsCount).toBe(48);
    expect(plan.duplicateSourceRowsCount).toBe(149);
    expect(plan.missingMasters).toHaveLength(2);

    const scMissing = plan.missingMasters.find((m) => m.label === "SC");
    const mcMissing = plan.missingMasters.find((m) => m.label === "MC");
    expect(scMissing).toMatchObject({ kind: "category", label: "SC", suggestedCode: "SC", suggestedName: "Scooter", productCount: 27 });
    expect(mcMissing).toMatchObject({ kind: "category", label: "MC", suggestedCode: "MC", suggestedName: "Motorcycle", productCount: 21 });
    // Crucial regression check: neither suggestedCode is "Product" and they are distinct!
    expect(scMissing?.suggestedCode).not.toBe("Product");
    expect(mcMissing?.suggestedCode).not.toBe("Product");
    expect(scMissing?.suggestedCode).not.toBe(mcMissing?.suggestedCode);

    // Check HMSI material code became SKU and readable name was constructed
    expect(plan.items[0].sku).toBe("SCV110T4IDNH000");
    expect(plan.items[0].name).toContain("ACTIVA OBD2B");
    expect(plan.items[0].name).toContain("SC COLOUR 0");
  });

  it("keeps original Product Details template 100% compatible", () => {
    const wb = makeWorkbook([
      {
        name: "Products",
        aoa: [
          [...PRODUCT_EXPORT_COLUMNS],
          ["SKU-100", "Activa 6G Std Black", "SC", "Scooter", "ACTIVA 6G", "STD", "Black", "PEARL NIGHTSTAR BLACK"],
        ],
      },
    ]);
    const plan = parseProductsFromWorkbook(wb, WS_ID, BASE_LOOKUPS);
    expect(plan.isVehicleStockFile).toBe(false);
    expect(plan.totalSourceRows).toBe(1);
    expect(plan.newProductsCount).toBe(1);
    expect(plan.toInsert[0].sku).toBe("SKU-100");
    expect(plan.errors).toHaveLength(0);
  });

  it("never silently returns 0/0/0 on unrecognized headers", () => {
    const wb = makeWorkbook([
      { name: "Sheet1", aoa: [["Foo", "Bar"], ["1", "2"]] },
    ]);
    const plan = parseProductsFromWorkbook(wb, WS_ID, BASE_LOOKUPS);
    expect(plan.newProductsCount).toBe(0);
    expect(plan.errors).toHaveLength(1);
    expect(plan.errors[0].Error).toContain("No recognized product columns found");
  });

  it("resolves group-specific colours automatically by (colour_group_id, colour_name), backfills blank groups, and flags only genuinely blank ambiguous rows", () => {
    const lookups: ProductMasterLookups = {
      ...BASE_LOOKUPS,
      colourGroups: [
        { id: "cg-blk", name: "Black" },
        { id: "cg-gry", name: "Grey" },
        { id: "cg-red", name: "Red" },
        { id: "cg-yel", name: "Yellow" },
        { id: "cg-mul", name: "Multi" },
      ],
      colours: [],
    };
    const wb = makeWorkbook([
      {
        name: "Products",
        aoa: [
          [...PRODUCT_EXPORT_COLUMNS],
          ["SKU-1", "Prod 1", "SC", "Scooter", "ACTIVA 6G", "STD", "Black", "P BLACK"],
          ["SKU-2", "Prod 2", "SC", "Scooter", "ACTIVA 6G", "STD", "Grey", "MAT AXIS GRAY METALL"],
          // Blank Colour Group appears BEFORE the row specifying "Red" for R RED
          ["SKU-3", "Prod 3", "SC", "Scooter", "ACTIVA 6G", "STD", "", "R RED"],
          ["SKU-4", "Prod 4", "SC", "Scooter", "ACTIVA 6G", "DLX", "Red", "R RED"],
          // Same colour name under TWO explicit Colour Groups -> two distinct group-specific colours!
          ["SKU-5", "Prod 5", "SC", "Scooter", "ACTIVA 6G", "STD", "Yellow", "PARL IGNS BLCK+YELOW"],
          ["SKU-6", "Prod 6", "SC", "Scooter", "ACTIVA 6G", "DLX", "Multi", "PARL IGNS BLCK+YELOW"],
        ],
      },
    ]);

    const plan = parseProductsFromWorkbook(wb, WS_ID, lookups);
    // 5 distinct group-scoped colour records: P BLACK (Black), MAT AXIS GRAY METALL (Grey), R RED (Red),
    // PARL IGNS BLCK+YELOW (Yellow), and PARL IGNS BLCK+YELOW (Multi)
    expect(plan.missingMasters).toHaveLength(5);

    const pBlack = plan.missingMasters.find((m) => m.label === "P BLACK");
    const matGrey = plan.missingMasters.find((m) => m.label === "MAT AXIS GRAY METALL");
    const rRed = plan.missingMasters.find((m) => m.label === "R RED");
    const yellowDual = plan.missingMasters.find((m) => m.key === "cg-yel::parl igns blck+yelow");
    const multiDual = plan.missingMasters.find((m) => m.key === "cg-mul::parl igns blck+yelow");

    expect(pBlack).toMatchObject({ parentId: "cg-blk", parentLabel: "Black", productCount: 1 });
    expect(matGrey).toMatchObject({ parentId: "cg-gry", parentLabel: "Grey", productCount: 1 });
    // R RED backfilled its unambiguous parent group "Red" despite row 1 having blank Colour Group!
    expect(rRed).toMatchObject({ key: "cg-red::r red", parentId: "cg-red", parentLabel: "Red", productCount: 2 });
    // Both group-specific PARL IGNS BLCK+YELOW refs resolved automatically with zero ambiguity!
    expect(yellowDual).toMatchObject({ parentId: "cg-yel", parentLabel: "Yellow", productCount: 1 });
    expect(multiDual).toMatchObject({ parentId: "cg-mul", parentLabel: "Multi", productCount: 1 });

    const parsed = extractSheetRowsSmartFromWorkbook(wb, {
      preferredSheetNames: ["Products"],
      headerAliases: PRODUCT_HEADER_ALIAS_GROUPS,
      raw: false,
    });
    const dryRun = planFullMasterResolution(parsed, WS_ID, lookups);
    expect(dryRun.toCreate.colours).toHaveLength(5);
    expect(dryRun.ambiguousColours).toHaveLength(0);
    expect(dryRun.totalNeedingGroupChoice).toBe(0);

    // After creating both group-specific PARL IGNS BLCK+YELOW records, verify each product links to its own colour_id & colour_group_id!
    const lookupsWithColours = {
      ...lookups,
      colours: [
        { id: "col-pblk", colour_group_id: "cg-blk", name: "P BLACK" },
        { id: "col-mgry", colour_group_id: "cg-gry", name: "MAT AXIS GRAY METALL" },
        { id: "col-rred", colour_group_id: "cg-red", name: "R RED" },
        { id: "col-yel", colour_group_id: "cg-yel", name: "PARL IGNS BLCK+YELOW" },
        { id: "col-mul", colour_group_id: "cg-mul", name: "PARL IGNS BLCK+YELOW" },
      ],
    };
    const resolvedPlan = parseProductsFromWorkbook(wb, WS_ID, lookupsWithColours);
    expect(resolvedPlan.newProductsCount).toBe(6);
    expect(resolvedPlan.missingMastersCount).toBe(0);
    const sku3 = resolvedPlan.toInsert.find((x) => x.sku === "SKU-3");
    const sku5 = resolvedPlan.toInsert.find((x) => x.sku === "SKU-5");
    const sku6 = resolvedPlan.toInsert.find((x) => x.sku === "SKU-6");
    expect(sku3?.payload).toMatchObject({ colour_group_id: "cg-red", colour_id: "col-rred" });
    expect(sku5?.payload).toMatchObject({ colour_group_id: "cg-yel", colour_id: "col-yel" });
    expect(sku6?.payload).toMatchObject({ colour_group_id: "cg-mul", colour_id: "col-mul" });

    // A row with a BLANK Colour Group when the colour exists under BOTH Yellow and Multi IS flagged as ambiguous
    const blankAmbiguousWb = makeWorkbook([
      {
        name: "Products",
        aoa: [
          [...PRODUCT_EXPORT_COLUMNS],
          ["SKU-BLANK", "Blank Group Row", "SC", "Scooter", "ACTIVA 6G", "STD", "", "PARL IGNS BLCK+YELOW"],
        ],
      },
    ]);
    const blankPlan = parseProductsFromWorkbook(blankAmbiguousWb, WS_ID, lookupsWithColours);
    expect(blankPlan.missingMastersCount).toBe(1);
    expect(blankPlan.missingMasters[0].ambiguousColourGroups).toHaveLength(2);
  });

  it("auto-resolves blank Category & Model from existing workspace masters, surfaces ambiguity as suggestion, and supports inline rowEdits", () => {
    const lookupsWithAmbiguous: ProductMasterLookups = {
      ...BASE_LOOKUPS,
      models: [
        ...BASE_LOOKUPS.models,
        { id: "mod-dup-sc", category_id: "cat-sc", name: "SHARED MODEL" },
        { id: "mod-dup-mc", category_id: "cat-mc", name: "SHARED MODEL" },
      ],
    };
    const wb = makeWorkbook([
      {
        name: "Products",
        aoa: [
          [...PRODUCT_EXPORT_COLUMNS],
          // Truly unresolvable row (blank Category + Model, unknown name) -> stays invalid
          ["BAD-1", "Unknown Custom Vehicle", "", "", "", "", "Black", "PEARL NIGHTSTAR BLACK"],
          // Blank Category with existing unique Model ("ACTIVA 6G") -> auto-resolved to SC · Scooter!
          ["AUTO-1", "ACTIVA 6G - PEARL NIGHTSTAR BLACK", "", "", "ACTIVA 6G", "STD", "Black", "PEARL NIGHTSTAR BLACK"],
          // Blank Category + Model, Product Name contains exact unique workspace Model ("SHINE 125") -> auto-resolved!
          ["AUTO-2", "SHINE 125 - PEARL NIGHTSTAR BLACK", "", "", "", "", "Black", "PEARL NIGHTSTAR BLACK"],
          // Ambiguous model existing in BOTH Scooter and Motorcycle -> stays invalid with suggestion requiring confirmation!
          ["AMB-1", "SHARED MODEL - BLACK", "", "", "SHARED MODEL", "", "Black", "PEARL NIGHTSTAR BLACK"],
        ],
      },
    ]);

    const first = parseProductsFromWorkbook(wb, WS_ID, lookupsWithAmbiguous);
    expect(first.newProductsCount).toBe(2);
    expect(first.invalidCount).toBe(2);

    const bad1 = first.items.find((i) => i.sku === "BAD-1");
    const auto1 = first.items.find((i) => i.sku === "AUTO-1");
    const auto2 = first.items.find((i) => i.sku === "AUTO-2");
    const amb1 = first.items.find((i) => i.sku === "AMB-1");

    expect(bad1).toMatchObject({ rowNumber: 2, status: "invalid", field: "Category, Model", invalidFields: ["Category", "Model"] });
    expect(auto1).toMatchObject({ status: "new", categoryCode: "SC", categoryName: "Scooter", modelName: "ACTIVA 6G" });
    expect(auto1?.autoResolved?.map((a) => a.field)).toEqual(["Category"]);
    expect(auto2).toMatchObject({ status: "new", categoryCode: "MC", categoryName: "Motorcycle", modelName: "SHINE 125" });
    expect(auto2?.autoResolved?.map((a) => a.field)).toEqual(["Model", "Category"]);
    expect(amb1).toMatchObject({ status: "invalid", field: "Category", suggestedCategory: { id: "cat-sc", code: "SC", name: "Scooter" } });
    expect(amb1?.suggestionReason).toContain("multiple categories");

    // Inline rowEdits fix the remaining 2 invalid rows
    const fixed = parseProductsFromWorkbook(wb, WS_ID, lookupsWithAmbiguous, {
      rowEdits: {
        2: { categoryCode: "MC", category: "Motorcycle", model: "SHINE 125", variant: "DRUM" },
        5: { categoryCode: "SC", category: "Scooter" },
      },
    });
    expect(fixed.invalidCount).toBe(0);
    expect(fixed.newProductsCount).toBe(4);
    expect(fixed.errors).toHaveLength(0);
  });

  it("builds portable Export All rows inferring missing parent links and re-imports with zero duplicates", () => {
    const products = [
      {
        id: "prod-1",
        sku: "ACTIVA-STD-BLK",
        name: "Activa 6G STD Black",
        // Missing category_id and colour_group_id in DB — export should infer them from model/colour!
        category_id: null,
        vehicle_model_id: "mod-act",
        vehicle_variant_id: "var-std",
        colour_group_id: null,
        colour_id: "col-blk",
      },
    ];

    const exported = buildProductExportRows(products, BASE_LOOKUPS);
    expect(exported).toEqual([
      {
        Code: "ACTIVA-STD-BLK",
        Name: "Activa 6G STD Black",
        "Category Code": "SC",
        Category: "Scooter",
        Model: "ACTIVA 6G",
        Variant: "STD",
        "Colour Group": "Black",
        Colour: "PEARL NIGHTSTAR BLACK",
      },
    ]);

    const ws = XLSX.utils.json_to_sheet(exported, { header: [...PRODUCT_EXPORT_COLUMNS] });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Products");

    // Re-importing into same workspace recognizes existing product with 0 duplicates
    const sameWsPlan = parseProductsFromWorkbook(wb, WS_ID, {
      ...BASE_LOOKUPS,
      existingProducts: products,
    });
    expect(sameWsPlan.existingProductsCount).toBe(1);
    expect(sameWsPlan.newProductsCount).toBe(0);
    expect(sameWsPlan.invalidCount).toBe(0);
    expect(sameWsPlan.missingMastersCount).toBe(0);

    // Importing the same portable export into a fresh empty workspace plans all 5 master types cleanly
    const parsed = extractSheetRowsSmartFromWorkbook(wb, {
      preferredSheetNames: ["Products"],
      headerAliases: PRODUCT_HEADER_ALIAS_GROUPS,
      raw: false,
    });
    const emptyLookups: ProductMasterLookups = {
      categories: [],
      models: [],
      variants: [],
      colourGroups: [],
      colours: [],
      existingProducts: [],
    };
    const emptyPlan = planFullMasterResolution(parsed, "ws-other", emptyLookups);
    expect(emptyPlan.toCreate.categories).toHaveLength(1);
    expect(emptyPlan.toCreate.models).toHaveLength(1);
    expect(emptyPlan.toCreate.variants).toHaveLength(1);
    expect(emptyPlan.toCreate.colourGroups).toHaveLength(1);
    expect(emptyPlan.toCreate.colours).toHaveLength(1);
    expect(emptyPlan.totalNeedingGroupChoice).toBe(0);
  });

  it("resolves all 5 master stages in dependency order with 409 conflict recovery and workspace isolation", async () => {
    type Row = Record<string, unknown>;
    const db: Record<string, Row[]> = {
      categories: [
        // Seed another workspace's category to prove strict workspace scoping
        { id: "other-cat", workspace_id: "ws-other", code: "SC", name: "Scooter", active: true },
      ],
      vehicle_models: [],
      vehicle_variants: [],
      colour_groups: [],
      colours: [],
    };
    let seq = 1;
    let simulatedConflictOnce = true;

    const mockClient = {
      from(table: string) {
        const filters: Array<(r: Row) => boolean> = [];
        const builder: Record<string, unknown> = {
          select() {
            return builder;
          },
          eq(col: string, val: unknown) {
            filters.push((r) => r[col] === val);
            return builder;
          },
          order() {
            return builder;
          },
          range(from: number, to: number) {
            const matched = (db[table] ?? []).filter((r) => filters.every((f) => f(r)));
            return Promise.resolve({ data: matched.slice(from, to + 1), error: null });
          },
          then(resolve: (val: { data: Row[]; error: null }) => void) {
            const matched = (db[table] ?? []).filter((r) => filters.every((f) => f(r)));
            resolve({ data: matched, error: null });
          },
          insert(values: Row) {
            return {
              select() {
                return {
                  single() {
                    const list = db[table] ?? (db[table] = []);
                    // Simulate a concurrent 23505 race on the first colour insert
                    if (table === "colours" && simulatedConflictOnce) {
                      simulatedConflictOnce = false;
                      list.push({ id: `concurrent-${seq++}`, ...values });
                      return Promise.resolve({
                        data: null,
                        error: { code: "23505", message: "duplicate key value violates unique constraint" },
                      });
                    }
                    const rec = { id: `${table}-${seq++}`, ...values };
                    list.push(rec);
                    return Promise.resolve({ data: rec, error: null });
                  },
                };
              },
            };
          },
        };
        return builder;
      },
    } as unknown as DbClient;

    const wb = makeWorkbook([
      {
        name: "Products",
        aoa: [
          [...PRODUCT_EXPORT_COLUMNS],
          ["SKU-A", "Activa Black", "SC", "Scooter", "ACTIVA 125", "DISC", "Black", "P BLACK"],
          ["SKU-B", "Activa Grey", "SC", "Scooter", "ACTIVA 125", "DISC", "Grey", "MAT AXIS GRAY METALL"],
          ["SKU-C", "Ambiguous 1", "SC", "Scooter", "ACTIVA 125", "DISC", "Yellow", "DUAL TONE"],
          ["SKU-D", "Ambiguous 2", "SC", "Scooter", "ACTIVA 125", "DISC", "Multi", "DUAL TONE"],
        ],
      },
    ]);

    const parsed = extractSheetRowsSmartFromWorkbook(wb, {
      preferredSheetNames: ["Products"],
      headerAliases: PRODUCT_HEADER_ALIAS_GROUPS,
      raw: false,
    });

    const completedStages: string[] = [];
    const summary = await resolveMissingMastersInOrder({
      workspaceId: WS_ID,
      parsedSheet: parsed,
      columnMap: {},
      overrides: {},
      existingProducts: [],
      includeColours: true,
      onStageComplete: (stage) => {
        completedStages.push(stage);
      },
      client: mockClient,
    });

    expect(completedStages).toEqual(["categories", "models", "variants", "colourGroups", "colours"]);
    expect(summary.failures).toHaveLength(0);
    expect(summary.counts.categories.created).toBe(1);
    expect(summary.counts.models.created).toBe(1);
    expect(summary.counts.variants.created).toBe(1);
    expect(summary.counts.colourGroups.created).toBe(4);
    // 1 colour reused after simulated 23505 race + 3 created (including BOTH Yellow DUAL TONE and Multi DUAL TONE!)
    expect(summary.counts.colours.reused).toBe(1);
    expect(summary.counts.colours.created).toBe(3);
    expect(summary.skippedAmbiguousColours).toBe(0);
    // Ensure we never linked to ws-other's category
    expect(summary.updatedLookups.categories.every((c) => c.id !== "other-cat")).toBe(true);

    // Re-running Resolve All Missing Masters must be 100% idempotent (0 new records created!)
    const secondRun = await resolveMissingMastersInOrder({
      workspaceId: WS_ID,
      parsedSheet: parsed,
      columnMap: {},
      overrides: {},
      existingProducts: [],
      includeColours: true,
      client: mockClient,
    });
    expect(secondRun.failures).toHaveLength(0);
    expect(secondRun.counts.colours.created).toBe(0);
    expect(secondRun.updatedLookups.colours).toHaveLength(4);
  });
});
