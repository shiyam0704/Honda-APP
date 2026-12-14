import { describe, expect, it } from "vitest";
import { z } from "zod";
import { fallback, zodValidator } from "./zod-search";

describe("zod-search", () => {
  const schema = z.object({
    preset: fallback(z.string(), "this_month").default("this_month"),
    view: fallback(z.enum(["grid", "list"]), "grid").default("grid"),
    dealer: fallback(z.string().optional(), undefined),
  });

  const validator = zodValidator(schema);

  it("applies defaults when search params are empty", () => {
    expect(validator.parse({})).toEqual({
      preset: "this_month",
      view: "grid",
      dealer: undefined,
    });
  });

  it("preserves valid search params", () => {
    expect(validator.parse({ preset: "last_month", view: "list", dealer: "balu" })).toEqual({
      preset: "last_month",
      view: "list",
      dealer: "balu",
    });
  });

  it("falls back cleanly on invalid search param values", () => {
    expect(validator.parse({ preset: 123, view: "invalid", dealer: 999 })).toEqual({
      preset: "this_month",
      view: "grid",
      dealer: undefined,
    });
  });
});
