import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PackageSearch, Building2, Download } from "lucide-react";
import {
  listCategories,
  listColours,
  listSalesRowsPaged,
  listVehicleModels,
  listVehicleUnitsPaged,
  listVehicleVariants,
  unwrap,
  type QueryFilter,
} from "@/services/database";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/hooks/use-workspace";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { useDealerScope } from "@/lib/purchases";
import { unitBucket } from "@/lib/stock-fields";
import { ymd } from "@/lib/dashboard";
import { fetchLoadPlanProgress, type PendingPlanLine } from "@/lib/load-plan-progress";
import { normalizeVehicleCategory } from "@/lib/vehicle-category";

export const Route = createFileRoute("/c/$slug/stocks/free-stock")({
  head: () => ({
    meta: [
      { title: "Free Stock — Smart Work Plus" },
      { name: "description", content: "Free stock ahead: on-hand units, in transit, planned loads and open bookings by model, variant and colour." },
      { property: "og:title", content: "Free Stock — Smart Work Plus" },
      { property: "og:description", content: "Free stock ahead: on-hand units, in transit, planned loads and open bookings by model, variant and colour." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FreeStockPage,
});

const OPEN_BOOKING_STATUSES = ["draft", "confirmed", "booked"];

interface Row {
  key: string;
  model: string;
  variant: string;
  colour: string;
  category: string;
  onHand: number;
  transit: number;
  planned: number;
  booked: number;
}

function FreeStockPage() {
  const { currentWorkspace } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { dealers } = useLocations(wsId);
  const { dealerId, setDealerId } = useDealerScope(wsId);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [model, setModel] = useState("");
  const [variant, setVariant] = useState("");
  const [colour, setColour] = useState("");
  const [onlyShort, setOnlyShort] = useState(false);

  const q = useQuery({
    queryKey: ["future-stock", wsId, dealerId],
    enabled: !!wsId,
    queryFn: async () => {
      const dealerFilter: QueryFilter[] = dealerId ? [{ op: "eq", column: "dealer_id", value: dealerId }] : [];

      const [unitsRes, progress, bookingsRes, modelsRes, variantsRes, coloursRes, catsRes] = await Promise.all([
        listVehicleUnitsPaged(wsId!, {
          columns:
            "id, vehicle_model_id, vehicle_variant_id, colour_id, model_name, model_variant, colour_name, model_category, vehicle_status, booking_status, location_id",
          filters: dealerFilter,
          label: "free-stock-units",
        }),
        fetchLoadPlanProgress(wsId!).then((lines) => lines.filter((l) => !dealerId || l.dealerId === dealerId)),
        listSalesRowsPaged("sales_bookings", wsId!, {
          columns: "id, vehicle_variant_id, colour_id, dealer_id",
          filters: [{ op: "in", column: "status", value: OPEN_BOOKING_STATUSES }, ...dealerFilter],
          label: "free-stock-bookings",
        }),
        listVehicleModels(wsId!, { columns: "id, name, category_id" }),
        listVehicleVariants(wsId!, { columns: "id, name, vehicle_model_id" }),
        listColours(wsId!, { columns: "id, name" }),
        listCategories(wsId!, { columns: "id, name" }),
      ]);
      return {
        units: unwrap(unitsRes),
        plans: progress,
        bookings: unwrap(bookingsRes),
        models: unwrap(modelsRes),
        variants: unwrap(variantsRes),
        colours: unwrap(coloursRes),
        cats: unwrap(catsRes),
      };
    },
  });

  const rows = useMemo<Row[]>(() => {
    const d = q.data;
    if (!d) return [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const catName = new Map<string, string>((d.cats as any[]).map((c) => [c.id, normalizeVehicleCategory(c.name)]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const modelById = new Map<string, { name: string; category: string }>((d.models as any[]).map((m) => [m.id, { name: m.name, category: catName.get(m.category_id) ?? "" }]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const variantById = new Map<string, { name: string; modelId: string | null }>((d.variants as any[]).map((v) => [v.id, { name: v.name, modelId: v.vehicle_model_id }]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const colourById = new Map<string, string>((d.colours as any[]).map((c) => [c.id, c.name]));

    const map = new Map<string, Row>();
    const touch = (
      modelId: string | null, variantId: string | null, colourId: string | null,
      fallback: { model?: string | null; variant?: string | null; colour?: string | null; category?: string | null },
    ) => {
      const model = modelId ? modelById.get(modelId)?.name ?? fallback.model ?? "—" : fallback.model ?? "—";
      const variant = variantId ? variantById.get(variantId)?.name ?? fallback.variant ?? "" : fallback.variant ?? "";
      const colour = colourId ? colourById.get(colourId) ?? fallback.colour ?? "—" : fallback.colour ?? "—";
      const category = normalizeVehicleCategory((modelId ? modelById.get(modelId)?.category : "") || fallback.category);
      const key = `${model.toLowerCase()}|${variant.toLowerCase()}|${colour.toLowerCase()}`;
      let row = map.get(key);
      if (!row) {
        row = { key, model, variant, colour, category, onHand: 0, transit: 0, planned: 0, booked: 0 };
        map.set(key, row);
      }
      if (!row.category && category) row.category = category;
      return row;
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const u of d.units as any[]) {
      const bucket = unitBucket(u);
      if (bucket === "out") continue;
      const row = touch(u.vehicle_model_id, u.vehicle_variant_id, u.colour_id, {
        model: u.model_name, variant: u.model_variant, colour: u.colour_name, category: u.model_category,
      });
      if (bucket === "transit") row.transit += 1;
      else row.onHand += 1; // available + allocated are physically on the floor
    }

    for (const l of d.plans as PendingPlanLine[]) {
      if (l.pending <= 0) continue;
      const row = touch(l.modelId, l.variantId, l.colourId, { model: l.modelName, variant: l.variantName, colour: l.colourName, category: l.category });
      row.planned += l.pending;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const b of d.bookings as any[]) {
      const modelId = b.vehicle_variant_id ? variantById.get(b.vehicle_variant_id)?.modelId ?? null : null;
      const row = touch(modelId, b.vehicle_variant_id, b.colour_id, {});
      row.booked += 1;
    }

    return Array.from(map.values());
  }, [q.data]);

  const categories = useMemo(
    () => Array.from(new Set(rows.map((r) => r.category).filter(Boolean))).sort(),
    [rows],
  );

  /** Rows still in play for the cascading dropdowns above each level. */
  const byCategory = useMemo(
    () => rows.filter((r) => !category || r.category === category),
    [rows, category],
  );
  const modelOptions = useMemo(
    () => Array.from(new Set(byCategory.map((r) => r.model).filter((m) => m && m !== "—"))).sort(),
    [byCategory],
  );
  const variantOptions = useMemo(
    () => Array.from(new Set(byCategory.filter((r) => !model || r.model === model).map((r) => r.variant).filter(Boolean))).sort(),
    [byCategory, model],
  );
  const colourOptions = useMemo(
    () => Array.from(new Set(
      byCategory
        .filter((r) => (!model || r.model === model) && (!variant || r.variant === variant))
        .map((r) => r.colour)
        .filter((c) => c && c !== "—"),
    )).sort(),
    [byCategory, model, variant],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return byCategory
      .filter((r) => !model || r.model === model)
      .filter((r) => !variant || r.variant === variant)
      .filter((r) => !colour || r.colour === colour)
      .filter((r) => !term || `${r.model} ${r.variant} ${r.colour}`.toLowerCase().includes(term))
      .map((r) => ({ ...r, free: r.onHand + r.transit + r.planned - r.booked }))
      .filter((r) => !onlyShort || r.free < 0)
      .sort((a, b) => a.free - b.free || a.model.localeCompare(b.model) || a.colour.localeCompare(b.colour));
  }, [byCategory, search, model, variant, colour, onlyShort]);

  const totals = useMemo(() => filtered.reduce(
    (s, r) => ({
      onHand: s.onHand + r.onHand, transit: s.transit + r.transit,
      planned: s.planned + r.planned, booked: s.booked + r.booked, free: s.free + r.free,
    }),
    { onHand: 0, transit: 0, planned: 0, booked: 0, free: 0 },
  ), [filtered]);

  const hasFilters = !!(category || model || variant || colour || search || onlyShort);

  function clearFilters() {
    setCategory(""); setModel(""); setVariant(""); setColour(""); setSearch(""); setOnlyShort(false);
  }

  async function download() {
    const XLSX = await import("xlsx");
    const head = ["Model", "Variant", "Colour", "Category", "In stock", "In transit", "Planned loads", "Open bookings", "Free ahead"];
    const body = filtered.map((r) => [r.model, r.variant, r.colour, r.category, r.onHand, r.transit, r.planned, r.booked, r.free]);
    const ws = XLSX.utils.aoa_to_sheet([["Free Stock Availability"], [], head, ...body]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Free Stock");
    XLSX.writeFile(wb, `free-stock-${ymd(new Date())}.xlsx`);
  }

  const selectCls = "h-9 rounded-md border border-input bg-transparent px-3 text-sm";

  return (
    <div>
      <PageHeader
        title="Free Stock"
        subtitle="Stock on hand, in transit and planned loads against open bookings"
        actions={
          <Button variant="outline" onClick={download} disabled={filtered.length === 0}>
            <Download className="h-4 w-4" /> Excel
          </Button>
        }
      />

      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-muted-foreground" />
            <select
              className={selectCls}
              value={dealerId ?? ""}
              onChange={(e) => setDealerId(e.target.value || null)}
            >
              <option value="">All dealers</option>
              {dealers.map((dl) => <option key={dl.id} value={dl.id}>{locationLabel(dl)}</option>)}
            </select>
          </div>
          <select
            className={selectCls}
            value={category}
            onChange={(e) => { setCategory(e.target.value); setModel(""); setVariant(""); setColour(""); }}
          >
            <option value="">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select
            className={selectCls}
            value={model}
            onChange={(e) => { setModel(e.target.value); setVariant(""); setColour(""); }}
          >
            <option value="">All models</option>
            {modelOptions.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <select
            className={selectCls}
            value={variant}
            onChange={(e) => { setVariant(e.target.value); setColour(""); }}
          >
            <option value="">All variants</option>
            {variantOptions.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
          <select
            className={selectCls}
            value={colour}
            onChange={(e) => setColour(e.target.value)}
          >
            <option value="">All colours</option>
            {colourOptions.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <Input
            placeholder="Search model or colour…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full sm:w-56"
          />
          <Button size="sm" variant={onlyShort ? "secondary" : "ghost"} onClick={() => setOnlyShort((v) => !v)}>
            Short only
          </Button>
          {hasFilters && (
            <Button size="sm" variant="ghost" onClick={clearFilters}>Clear</Button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: "In stock", value: totals.onHand },
            { label: "In transit", value: totals.transit },
            { label: "Planned loads", value: totals.planned },
            { label: "Open bookings", value: totals.booked },
            { label: "Free ahead", value: totals.free },
          ].map((t) => (
            <div key={t.label} className="glass rounded-2xl p-4 shadow-card">
              <div className="text-xs text-muted-foreground">{t.label}</div>
              <div className="text-xl font-semibold tabular-nums">{t.value}</div>
            </div>
          ))}
        </div>

        {q.isLoading ? (
          <div className="text-sm text-muted-foreground p-6">Working out free availability…</div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={PackageSearch}
            title="Nothing to show"
            description="Upload a load plan or clear the filters to see availability by model, variant and colour."
          />
        ) : (
          <div className="glass rounded-2xl shadow-card overflow-x-auto scrollbar-thin">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-glass-border text-left text-muted-foreground">
                  <th className="px-4 py-3 font-medium">Model / Colour</th>
                  <th className="px-3 py-3 font-medium text-right">In stock</th>
                  <th className="px-3 py-3 font-medium text-right">In transit</th>
                  <th className="px-3 py-3 font-medium text-right">Planned</th>
                  <th className="px-3 py-3 font-medium text-right">Booked</th>
                  <th className="px-4 py-3 font-medium text-right">Free ahead</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.key} className="border-b border-glass-border/50 last:border-0">
                    <td className="px-4 py-2">
                      <div className="font-medium">{r.model}{r.variant ? ` ${r.variant}` : ""}</div>
                      <div className="text-xs text-muted-foreground">{r.colour}</div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.onHand}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.transit}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.planned}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.booked}</td>
                    <td className="px-4 py-2 text-right">
                      <span className={`inline-flex min-w-10 justify-center rounded-md px-2 py-0.5 text-sm font-semibold tabular-nums ${
                        r.free < 0
                          ? "bg-destructive/10 text-destructive"
                          : r.free === 0
                            ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                            : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      }`}>
                        {r.free}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
