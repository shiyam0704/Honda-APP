import type { ValidatorAdapter } from "@tanstack/react-router";
import { z } from "zod";

/**
 * TanStack Router search-param adapter for Zod v4 schemas.
 * Preserves schema input/output typing without relying on `@tanstack/zod-adapter` (which targets Zod v3).
 */
export function zodValidator<TSchema extends z.ZodType>(
  schema: TSchema,
): ValidatorAdapter<z.input<TSchema>, z.output<TSchema>> {
  return {
    types: {
      input: undefined as unknown as z.input<TSchema>,
      output: undefined as unknown as z.output<TSchema>,
    },
    parse: (input) => schema.parse(input),
  };
}

/**
 * Falls back to `fallbackValue` on invalid input while preserving the wrapped schema's
 * input/output and optionality types for type-safe `<Link search={...} />` props.
 */
export function fallback<TSchema extends z.ZodType>(
  schema: TSchema,
  fallbackValue: z.output<TSchema>,
): TSchema {
  return schema.catch(fallbackValue) as unknown as TSchema;
}
