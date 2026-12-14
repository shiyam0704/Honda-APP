import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { zodValidator, fallback } from "@/lib/zod-search";
import { z } from "zod";
import { PageHeader } from "@/components/app/PageHeader";
import { CurrentStockView, type CurrentStockPatch } from "@/components/stocks/CurrentStockView";

const searchSchema = z.object({
  view: fallback(z.enum(["grid", "list"]), "grid").default("grid"),
  model: fallback(z.string().optional(), undefined),
  variant: fallback(z.string().optional(), undefined),
  colour: fallback(z.string().optional(), undefined),
  q: fallback(z.string().optional(), undefined),
  category: fallback(z.string().optional(), undefined),
});

export const Route = createFileRoute("/c/$slug/stocks/current")({
  validateSearch: zodValidator(searchSchema),
  component: CurrentStock,
});

function CurrentStock() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const patch = (p: CurrentStockPatch) =>
    navigate({ search: (prev: Record<string, unknown>) => ({ ...prev, ...p }) });
  return (
    <div>
      <PageHeader title="Current Stock" subtitle="Live on-hand inventory — drill down by model, variant and colour" />
      <CurrentStockView search={search} onPatchSearch={patch} unscoped />
    </div>
  );
}
