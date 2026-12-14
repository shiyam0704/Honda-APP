import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MapPin, Search } from "lucide-react";
import { toast } from "sonner";
import { listVehicleUnitsPaged, unwrap, updateVehicleUnitsWhere } from "@/services/database";
import { PageHeader } from "@/components/app/PageHeader";
import { AccessGuard } from "@/components/app/AccessGuard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useWorkspace } from "@/hooks/use-workspace";
import { useLocations, locationLabel, shortLocationLabel } from "@/components/app/DealerBranchFields";
import { useOperationalLocations, operationalOptions } from "@/lib/operational-locations";
import { isSold } from "@/lib/stock-fields";

export const Route = createFileRoute("/c/$slug/stocks/spot")({
  head: () => ({
    meta: [
      { title: "Spot Change — Stocks" },
      { name: "description", content: "Search units by frame or engine number and change their operational location in bulk." },
      { property: "og:title", content: "Spot Change — Stocks" },
      { property: "og:description", content: "Search units by frame or engine number and change their operational location in bulk." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AccessGuard require="stocks.current.view">
      <SpotChangePage />
    </AccessGuard>
  ),
});

interface SpotUnit {
  id: string;
  dealer_id: string | null;
  location_id: string | null;
  frame_number: string | null;
  engine_number: string | null;
  model_name: string | null;
  model_variant: string | null;
  colour_name: string | null;
  vehicle_status: string | null;
  inventory_location: string | null;
}

const DEFAULT_KEY = "__default__";

function Select({
  label, value, onChange, options, className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <div className={className}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <select
        className="mt-1 w-full h-9 rounded-md border border-input bg-background text-foreground px-2 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-background text-foreground">{o.label}</option>
        ))}
      </select>
    </div>
  );
}

function SpotChangePage() {
  const { currentWorkspace, hasPermission, role, isPlatformAdmin } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const isAdmin = role === "admin" || isPlatformAdmin;
  const canManage = isAdmin || hasPermission("stocks.current.manage") || hasPermission("stocks.transfers.manage");

  const qc = useQueryClient();
  const { dealers, branchesByDealer, byId } = useLocations(wsId, { unscoped: true });
  const opLocs = useOperationalLocations(wsId);

  const [q, setQ] = useState("");
  const [dealer, setDealer] = useState("");
  const [branch, setBranch] = useState("");
  const [model, setModel] = useState("");
  const [spot, setSpot] = useState("");
  const [target, setTarget] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const units = useQuery({
    queryKey: ["spot-units", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      const rows = unwrap(
        await listVehicleUnitsPaged<SpotUnit>(wsId!, {
          columns:
            "id, dealer_id, location_id, frame_number, engine_number, model_name, model_variant, colour_name, vehicle_status, inventory_location",
          label: "spot-units",
        }),
      );
      return rows.filter((u) => !isSold(u.vehicle_status));
    },
  });

  const all = useMemo(() => units.data ?? [], [units.data]);

  const modelOptions = useMemo(() => {
    const set = new Set<string>();
    all.forEach((u) => { if (u.model_name) set.add(u.model_name); });
    return [{ value: "", label: "All models" }, ...[...set].sort().map((m) => ({ value: m, label: m }))];
  }, [all]);

  const spotOptions = useMemo(() => {
    const set = new Set<string>();
    all.forEach((u) => set.add((u.inventory_location ?? "").trim() || DEFAULT_KEY));
    const named = [...set].filter((s) => s !== DEFAULT_KEY).sort();
    return [
      { value: "", label: "All spots" },
      ...(set.has(DEFAULT_KEY) ? [{ value: DEFAULT_KEY, label: "Default" }] : []),
      ...named.map((s) => ({ value: s, label: s })),
    ];
  }, [all]);

  const terms = useMemo(
    () => q.split(/[\s,;\n]+/).map((t) => t.trim().toLowerCase()).filter(Boolean),
    [q],
  );

  const rows = useMemo(() => {
    return all.filter((u) => {
      if (dealer && u.dealer_id !== dealer) return false;
      if (branch && u.location_id !== branch) return false;
      if (model && u.model_name !== model) return false;
      if (spot) {
        const k = (u.inventory_location ?? "").trim() || DEFAULT_KEY;
        if (k !== spot) return false;
      }
      if (terms.length) {
        const hay = `${u.frame_number ?? ""} ${u.engine_number ?? ""}`.toLowerCase();
        if (!terms.some((t) => hay.includes(t))) return false;
      }
      return true;
    }).slice(0, 2000);
  }, [all, dealer, branch, model, spot, terms]);

  const selectedRows = rows.filter((r) => selected.has(r.id));

  const applyMut = useMutation({
    mutationFn: async ({ ids, value }: { ids: string[]; value: string }) => {
      const patch = { inventory_location: value ? value : null };
      for (let i = 0; i < ids.length; i += 200) {
        unwrap(
          await updateVehicleUnitsWhere(
            [{ op: "in", column: "id", value: ids.slice(i, i + 200) }],
            patch,
          ),
        );
      }
      return ids.length;
    },
    onSuccess: (count) => {
      toast.success(`Spot updated on ${count} unit${count === 1 ? "" : "s"}`);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["spot-units", wsId] });
      qc.invalidateQueries({ queryKey: ["vehicle_units-stock", wsId] });
      qc.invalidateQueries({ queryKey: ["aged-units", wsId] });
      qc.invalidateQueries({ queryKey: ["vehicle_unit", wsId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not change spot"),
  });

  const targetOptions = operationalOptions(opLocs.data);
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)));
  }
  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  return (
    <div className="pb-28">
      <PageHeader title="Spot Change" subtitle="Find units by frame or engine number and change their operational location" />

      <div className="p-4 sm:p-6 space-y-4">
        <div className="glass rounded-2xl p-4 shadow-card space-y-3">
          <div>
            <Label className="text-xs text-muted-foreground">Frame / engine number</Label>
            <div className="relative mt-1">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Type or paste one or many frame / engine numbers"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Select
              label="Dealer"
              value={dealer}
              onChange={(v) => { setDealer(v); setBranch(""); }}
              options={[{ value: "", label: "All dealers" }, ...dealers.map((d) => ({ value: d.id, label: locationLabel(d) }))]}
            />
            <Select
              label="Branch"
              value={branch}
              onChange={setBranch}
              options={[
                { value: "", label: "All branches" },
                ...(dealer ? branchesByDealer.get(dealer) ?? [] : [...branchesByDealer.values()].flat())
                  .map((b) => ({ value: b.id, label: locationLabel(b) })),
              ]}
            />
            <Select label="Model" value={model} onChange={setModel} options={modelOptions} />
            <Select label="Current spot" value={spot} onChange={setSpot} options={spotOptions} />
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{units.isLoading ? "Loading units…" : `${rows.length} unit${rows.length === 1 ? "" : "s"} listed`}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { setQ(""); setDealer(""); setBranch(""); setModel(""); setSpot(""); setSelected(new Set()); }}
            >
              Clear
            </Button>
          </div>
        </div>

        <div className="glass rounded-2xl shadow-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b border-glass-border/60">
                <th className="p-2 w-10">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Select all" />
                </th>
                <th className="p-2 text-left">Frame</th>
                <th className="p-2 text-left">Engine</th>
                <th className="p-2 text-left">Model</th>
                <th className="p-2 text-left">Colour</th>
                <th className="p-2 text-left">Branch</th>
                <th className="p-2 text-left">Status</th>
                <th className="p-2 text-left">Spot</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className="border-b border-glass-border/40 last:border-0">
                  <td className="p-2">
                    <input
                      type="checkbox"
                      checked={selected.has(u.id)}
                      onChange={() => toggleOne(u.id)}
                      aria-label={`Select ${u.frame_number ?? "unit"}`}
                    />
                  </td>
                  <td className="p-2 font-mono text-xs">{u.frame_number ?? "—"}</td>
                  <td className="p-2 font-mono text-xs">{u.engine_number ?? "—"}</td>
                  <td className="p-2">{[u.model_name, u.model_variant].filter(Boolean).join(" ") || "—"}</td>
                  <td className="p-2">{u.colour_name ?? "—"}</td>
                  <td className="p-2">{shortLocationLabel(u.location_id, byId, "—")}</td>
                  <td className="p-2">{u.vehicle_status ?? "—"}</td>
                  <td className="p-2">
                    {canManage ? (
                      <select
                        className="h-8 rounded-md border border-input bg-background text-foreground px-2 text-xs"
                        value={u.inventory_location ?? ""}
                        onChange={(e) => applyMut.mutate({ ids: [u.id], value: e.target.value })}
                      >
                        {operationalOptions(opLocs.data, u.inventory_location).map((o) => (
                          <option key={o.value} value={o.value} className="bg-background text-foreground">{o.label}</option>
                        ))}
                      </select>
                    ) : (
                      (u.inventory_location ?? "").trim() || "Default"
                    )}
                  </td>
                </tr>
              ))}
              {!units.isLoading && rows.length === 0 && (
                <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">No units match these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {canManage && selectedRows.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 glass rounded-2xl shadow-glow px-4 py-3 flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium flex items-center gap-2">
            <MapPin className="h-4 w-4 text-primary" />
            {selectedRows.length} selected
          </span>
          <select
            className="h-9 rounded-md border border-input bg-background text-foreground px-2 text-sm"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            {targetOptions.map((o) => (
              <option key={o.value} value={o.value} className="bg-background text-foreground">{o.label}</option>
            ))}
          </select>
          <Button
            disabled={applyMut.isPending}
            onClick={() => applyMut.mutate({ ids: selectedRows.map((r) => r.id), value: target })}
          >
            {applyMut.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Change spot
          </Button>
          <Button variant="ghost" onClick={() => setSelected(new Set())}>Cancel</Button>
        </div>
      )}
    </div>
  );
}
