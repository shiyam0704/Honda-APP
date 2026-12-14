import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { fallback, zodValidator } from "@/lib/zod-search";
import { PageHeader } from "@/components/app/PageHeader";
import { FlowDashboardView } from "@/components/dashboard/flow/FlowDashboardView";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter } from "@/lib/scope";
import type { RangePreset } from "@/lib/dashboard";

const VALID_PRESETS: RangePreset[] = [
  "all",
  "today",
  "yesterday",
  "this_week",
  "last_week",
  "this_month",
  "last_month",
  "range",
];

const searchSchema = z.object({
  preset: fallback(z.string().optional(), undefined),
  from: fallback(z.string().optional(), undefined),
  to: fallback(z.string().optional(), undefined),
  dealer: fallback(z.string().optional(), undefined),
  branch: fallback(z.string().optional(), undefined),
});

export const Route = createFileRoute("/c/$slug/flow-dashboard")({
  head: () => ({
    meta: [
      { title: "Flow Dashboard — Smart Work Plus" },
      { name: "description", content: "Stage by stage sales and stock flow." },
    ],
  }),
  validateSearch: zodValidator(searchSchema),
  component: FlowDashboardPage,
});

function FlowDashboardPage() {
  const { scope: userScope } = useWorkspace();
  const search = Route.useSearch();
  const eff = scopedFilter(userScope, search.dealer, search.branch);

  const initialPreset = VALID_PRESETS.includes(search.preset as RangePreset)
    ? (search.preset as RangePreset)
    : undefined;

  return (
    <div>
      <PageHeader title="Flow Dashboard" subtitle="Stage by stage sales and stock flow" />
      <div className="px-3 py-3 sm:px-5 sm:py-4 min-w-0 overflow-x-hidden">
        <FlowDashboardView
          initialPreset={initialPreset}
          initialFrom={search.from}
          initialTo={search.to}
          initialDealerId={eff.dealerId ?? undefined}
          initialBranchId={eff.branchId ?? undefined}
        />
      </div>
    </div>
  );
}
