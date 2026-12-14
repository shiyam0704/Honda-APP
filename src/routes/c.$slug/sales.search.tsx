import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { zodValidator, fallback } from "@/lib/zod-search";
import { z } from "zod";
import { Search } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { AccessGuard } from "@/components/app/AccessGuard";
import { CurrentStockView, type CurrentStockPatch } from "@/components/stocks/CurrentStockView";

const searchSchema = z.object({
  view: fallback(z.enum(["grid", "list"]), "grid").default("grid"),
  model: fallback(z.string().optional(), undefined),
  variant: fallback(z.string().optional(), undefined),
  colour: fallback(z.string().optional(), undefined),
  q: fallback(z.string().optional(), undefined),
  category: fallback(z.string().optional(), undefined),
});

export const Route = createFileRoute("/c/$slug/sales/search")({
  head: () => ({ meta: [{ title: "Stock Search — Smart Work Plus" }] }),
  validateSearch: zodValidator(searchSchema),
  component: () => (
    <AccessGuard require="sales.search.view">
      <StockSearchPage />
    </AccessGuard>
  ),
});

function StockSearchPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const patch = (p: CurrentStockPatch) =>
    navigate({ search: (prev: Record<string, unknown>) => ({ ...prev, ...p }) });
  return (
    <div>
      <PageHeader
        title={<span className="flex items-center gap-2"><Search className="h-5 w-5 text-primary" /> Stock Search</span>}
        subtitle="Company-wide stock across dealers & branches — drill down by model, variant and colour"
      />
      <CurrentStockView search={search} onPatchSearch={patch} unscoped />
    </div>
  );
}
