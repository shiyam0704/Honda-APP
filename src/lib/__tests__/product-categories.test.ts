import { describe, expect, it } from "vitest";
import {
  buildCategorySelectOptions,
  computeProductCountsByCategory,
  normalizeCategoryCode,
  normalizeCategoryName,
  validateCategoryInput,
  type CategoryIdentityLike,
} from "@/lib/product-categories";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS } from "@/lib/roles";
import { resolvePermission, ROUTE_PERMISSIONS } from "@/lib/nav";

const SAMPLE_CATEGORIES: CategoryIdentityLike[] = [
  { id: "c-sc", code: "SC", name: "Scooter", active: true, display_order: 1 },
  { id: "c-mc", code: "MC", name: "Motorcycle", active: true, display_order: 2 },
  { id: "c-ev", code: "EV", name: "Electric Vehicle", active: false, display_order: 3 },
];

describe("product-categories helpers", () => {
  it("normalizes category codes and names by trimming whitespace", () => {
    expect(normalizeCategoryCode("  sc  ")).toBe("SC");
    expect(normalizeCategoryCode("b w")).toBe("BW");
    expect(normalizeCategoryName("  Electric   Vehicle  ")).toBe("Electric Vehicle");
  });

  it("validates required fields and rejects duplicate names or codes case-insensitively", () => {
    expect(validateCategoryInput({ name: "  ", code: "BW" }, SAMPLE_CATEGORIES).ok).toBe(false);
    expect(validateCategoryInput({ name: "Big Wing", code: " " }, SAMPLE_CATEGORIES).ok).toBe(false);

    const dupCode = validateCategoryInput({ name: "Scooters New", code: " sc " }, SAMPLE_CATEGORIES);
    expect(dupCode.ok).toBe(false);
    expect(dupCode.error).toMatch(/Code "SC" already exists/i);

    const dupName = validateCategoryInput({ name: "  scooter ", code: "SC2" }, SAMPLE_CATEGORIES);
    expect(dupName.ok).toBe(false);
    expect(dupName.error).toMatch(/Name "scooter" already exists/i);

    // Negative or non-integer display order rejected
    expect(
      validateCategoryInput({ name: "Big Wing", code: "BW", displayOrder: "-1" }, SAMPLE_CATEGORIES).ok,
    ).toBe(false);
  });

  it("allows editing an existing category without triggering self-duplicate errors", () => {
    const res = validateCategoryInput(
      { name: "Scooter", code: "SC", description: "  2W Scooters ", displayOrder: "5" },
      SAMPLE_CATEGORIES,
      "c-sc",
    );
    expect(res.ok).toBe(true);
    expect(res.normalized).toEqual({
      name: "Scooter",
      code: "SC",
      description: "2W Scooters",
      displayOrder: 5,
    });
  });

  it("aggregates linked product counts without double-counting direct + model links", () => {
    const models = [
      { id: "m-activa", category_id: "c-sc" },
      { id: "m-shine", category_id: "c-mc" },
    ];
    const products = [
      { id: "p1", category_id: "c-sc", vehicle_model_id: "m-activa" },
      { id: "p2", category_id: null, vehicle_model_id: "m-activa" }, // linked via model
      { id: "p3", category_id: "c-mc", vehicle_model_id: "m-shine" },
      { id: "p4", category_id: null, vehicle_model_id: null },
    ];
    const { productCountByCategory, modelCountByCategory, totalProducts } =
      computeProductCountsByCategory(products, models);

    expect(productCountByCategory.get("c-sc")).toBe(2);
    expect(productCountByCategory.get("c-mc")).toBe(1);
    expect(modelCountByCategory.get("c-sc")).toBe(1);
    expect(totalProducts).toBe(4);
  });

  it("excludes inactive categories for new product assignments but keeps them visible on existing linked records", () => {
    const newOptions = buildCategorySelectOptions(SAMPLE_CATEGORIES, null);
    expect(newOptions.map((o) => o.value)).toEqual(["c-sc", "c-mc"]);

    const editExistingInactive = buildCategorySelectOptions(SAMPLE_CATEGORIES, "c-ev");
    expect(editExistingInactive.map((o) => o.value)).toEqual(["c-sc", "c-mc", "c-ev"]);
    expect(editExistingInactive.find((o) => o.value === "c-ev")?.label).toBe(
      "EV · Electric Vehicle (Inactive)",
    );
  });

  it("wires Settings → Product Categories permissions and route protection correctly", () => {
    const keys = new Set(PERMISSIONS.map((p) => p.key));
    expect(keys.has("settings.product_categories.view")).toBe(true);
    expect(keys.has("settings.product_categories.manage")).toBe(true);

    expect(ROUTE_PERMISSIONS["/settings/product-categories"]).toBe("settings.product_categories.view");
    expect(
      resolvePermission("settings.view", (k) => k === "settings.product_categories.view", "staff"),
    ).toBe(true);

    expect(DEFAULT_ROLE_PERMISSIONS.senior_manager).toContain("settings.product_categories.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.general_manager).toContain("settings.product_categories.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.manager).toContain("settings.product_categories.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.officer).toContain("settings.product_categories.view");
    expect(DEFAULT_ROLE_PERMISSIONS.officer).not.toContain("settings.product_categories.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.staff).toContain("settings.product_categories.view");
    expect(DEFAULT_ROLE_PERMISSIONS.staff).not.toContain("settings.product_categories.manage");
  });
});
