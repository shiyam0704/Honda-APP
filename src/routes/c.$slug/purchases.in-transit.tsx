import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Upload, Truck, PackageCheck, MapPin, Search } from "lucide-react";
import {
  countRows,
  pagedSelect,
  unwrap,
  updateVehicleUnitsWhere,
  updateWhere,
  type QueryFilter,
} from "@/services/database";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/app/PageHeader";
import { AccessGuard } from "@/components/app/AccessGuard";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { SupplierImportDialog } from "@/components/purchases/SupplierImportDialog";
import { useWorkspace } from "@/hooks/use-workspace";
import { useWorkspaceFormat } from "@/lib/format";
import { scopedFilter } from "@/lib/scope";
import { ymd } from "@/lib/dashboard";


export const Route = createFileRoute("/c/$slug/purchases/in-transit")({
  head: () => ({
    meta: [
      { title: "In Transit Stock — Smart Work Plus" },
      { name: "description", content: "Upload dispatch files and receive in-transit vehicles into the correct branch." },
      { property: "og:title", content: "In Transit Stock — Smart Work Plus" },
      { property: "og:description", content: "Track dispatched vehicles and receive them into branches in bulk." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AccessGuard require="purchases.data.view">
      <InTransitPage />
    </AccessGuard>
  ),
});

interface TransitUnit {
  id: string;
  frame_number: string;
  engine_number: string | null;
  model_name: string | null;
  model_variant: string | null;
  colour_name: string | null;
  vehicle_status: string | null;
  dispatch_date: string | null;
  hmsi_invoice_no: string | null;
  hmsi_load_ref: string | null;
  truck_number: string | null;
  dealer_id: string | null;
  location_id: string | null;
  purchase_id: string | null;
}

function InTransitPage() {
  const { currentWorkspace, hasPermission, scope } = useWorkspace();
  const { formatDate } = useWorkspaceFormat();
  const qc = useQueryClient();
  const wsId = currentWorkspace?.id;
  const canManage = hasPermission("purchases.transit.upload") || hasPermission("purchases.data.manage");

  const { dealers, branchesByDealer } = useLocations(wsId);
  const [dealerFilter, setDealerFilter] = useState<string>("");
  const [loadRefFilter, setLoadRefFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [targetBranch, setTargetBranch] = useState<string>("");
  const [importOpen, setImportOpen] = useState(false);

  const sf = scopedFilter(scope, dealerFilter || null, null);
  const effDealer = sf.dealerId ?? null;

  // NOTE: the API caps a response at 1000 rows — page through with pagedSelect.
  const unitsQ = useQuery({
    queryKey: ["vehicle_units", "in-transit", wsId, effDealer],
    enabled: !!wsId,
    queryFn: async () => {
      const filters: QueryFilter[] = [
        { op: "eq", column: "workspace_id", value: wsId! },
        { op: "is", column: "location_id", value: null },
        { op: "or", value: "vehicle_status.ilike.%transit%,vehicle_status.ilike.allocated" },
      ];
      if (effDealer) filters.push({ op: "eq", column: "dealer_id", value: effDealer });
      return unwrap(
        await pagedSelect<TransitUnit>({
          table: "vehicle_units",
          columns:
            "id, frame_number, engine_number, model_name, model_variant, colour_name, vehicle_status, dispatch_date, hmsi_invoice_no, hmsi_load_ref, truck_number, dealer_id, location_id, purchase_id",
          filters,
          orderBy: [
            { column: "dispatch_date", ascending: false },
            { column: "id", ascending: true },
          ],
          label: "vehicle_units-in-transit",
        }),
      );
    },
  });


  /** Distinct load refs with unit counts, for the filter dropdown. */
  const loadRefOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of unitsQ.data ?? []) {
      if (u.hmsi_load_ref) counts.set(u.hmsi_load_ref, (counts.get(u.hmsi_load_ref) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [unitsQ.data]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    let list = unitsQ.data ?? [];
    if (loadRefFilter) list = list.filter((u) => u.hmsi_load_ref === loadRefFilter);
    if (!term) return list;
    return list.filter((u) =>
      [u.frame_number, u.engine_number, u.model_name, u.model_variant, u.colour_name, u.hmsi_invoice_no, u.hmsi_load_ref, u.truck_number]
        .some((v) => (v ?? "").toLowerCase().includes(term)),
    );
  }, [unitsQ.data, search, loadRefFilter]);

  const dealerName = (id: string | null) => {
    const d = dealers.find((x) => x.id === id);
    return d ? locationLabel(d) : "—";
  };

  /** Branches available for the current selection (single dealer only). */
  const selectedDealers = useMemo(() => {
    const s = new Set<string>();
    rows.filter((r) => selected.has(r.id)).forEach((r) => s.add(r.dealer_id ?? ""));
    return [...s];
  }, [rows, selected]);

  const branchOptions = selectedDealers.length === 1
    ? branchesByDealer.get(selectedDealers[0]) ?? []
    : effDealer
      ? branchesByDealer.get(effDealer) ?? []
      : [];

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => (prev.size === rows.length ? new Set() : new Set(rows.map((r) => r.id))));
  }

  const receiveMut = useMutation({
    mutationFn: async (mode: "receive" | "relocate") => {
      const ids = [...selected];
      if (ids.length === 0) throw new Error("Select at least one unit");
      if (!targetBranch) throw new Error("Choose the destination branch");
      const branch = branchOptions.find((b) => b.id === targetBranch);
      if (!branch) throw new Error("Choose a branch that belongs to the selected dealer");

      const today = ymd(new Date());
      const patch = mode === "receive"
        ? {
            location_id: targetBranch,
            vehicle_status: "Available",
            physical_status: "Available",
            inventory_location: null,
            received_date: today,
            mrn_date: today,
          }
        : { inventory_location: null };

      // Allocated units stay allocated when received — only the branch is stamped.
      const allocatedIds = new Set(
        rows.filter((r) => selected.has(r.id) && (r.vehicle_status ?? "").toLowerCase() === "allocated").map((r) => r.id),
      );
      const groups: [string[], Record<string, unknown>][] = mode === "receive"
        ? [
            [ids.filter((id) => !allocatedIds.has(id)), patch],
            [ids.filter((id) => allocatedIds.has(id)), { ...patch, vehicle_status: "allocated", physical_status: "Allocated" }],
          ]
        : [[ids, patch]];
      const CHUNK = 200;
      for (const [groupIds, groupPatch] of groups) {
        for (let i = 0; i < groupIds.length; i += CHUNK) {
          unwrap(
            await updateVehicleUnitsWhere(
              [{ op: "in", column: "id", value: groupIds.slice(i, i + CHUNK) }],
              groupPatch,
            ),
          );
        }
      }

      if (mode === "receive") {
        // Mark the linked dispatch purchases as received so stock posts through.
        const purchaseIds = [...new Set(
          rows.filter((r) => selected.has(r.id)).map((r) => r.purchase_id).filter((p): p is string => !!p),
        )];
        for (const pid of purchaseIds) {
          const countRes = await countRows({
            table: "vehicle_units",
            filters: [
              { op: "eq", column: "purchase_id", value: pid },
              { op: "is", column: "location_id", value: null },
            ],
          });
          if ((countRes.data ?? 0) === 0) {
            await updateWhere({
              table: "purchases",
              patch: { status: "received", received_at: new Date().toISOString(), location_id: targetBranch },
              filters: [
                { op: "eq", column: "id", value: pid },
                { op: "neq", column: "status", value: "received" },
              ],
            });
          }
        }
      }
      return { count: ids.length, mode, branch: branch.name };
    },
    onSuccess: (res) => {
      toast.success(
        res.mode === "receive"
          ? `Received ${res.count} unit(s) into ${res.branch}`
          : `Destination updated to ${res.branch} for ${res.count} unit(s)`,
      );
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["vehicle_units"] });
      qc.invalidateQueries({ queryKey: ["stocks"] });
      qc.invalidateQueries({ queryKey: ["purchases"] });
      qc.invalidateQueries({ queryKey: ["dashboard-counts", wsId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Update failed"),
  });

  return (
    <div>
      <PageHeader
        title="In Transit"
        subtitle="Dispatched vehicles not yet received into a branch"
        actions={
          canManage ? (
            <Button onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" /> Upload Transit File
            </Button>
          ) : undefined
        }
      />

      <div className="p-4 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="glass rounded-2xl p-4 flex items-center gap-3">
            <Truck className="h-5 w-5 text-primary" />
            <div>
              <div className="text-xl font-semibold">{unitsQ.data?.length ?? 0}</div>
              <div className="text-xs text-muted-foreground">Units in transit</div>
            </div>
          </div>
          <div className="glass rounded-2xl p-4 flex items-center gap-3">
            <PackageCheck className="h-5 w-5 text-emerald-500" />
            <div>
              <div className="text-xl font-semibold">{selected.size}</div>
              <div className="text-xs text-muted-foreground">Selected</div>
            </div>
          </div>
          <div className="glass rounded-2xl p-4 flex items-center gap-3">
            <MapPin className="h-5 w-5 text-amber-500" />
            <div>
              <div className="text-xl font-semibold">
                {new Set((unitsQ.data ?? []).map((u) => u.hmsi_invoice_no ?? "—")).size}
              </div>
              <div className="text-xs text-muted-foreground">Dispatch invoices</div>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          {!sf.lockDealer && (
            <Select
              value={dealerFilter || "__all__"}
              onValueChange={(v) => {
                setDealerFilter(v === "__all__" ? "" : v);
                setSelected(new Set());
                setTargetBranch("");
              }}
            >
              <SelectTrigger aria-label="Dealer" className="h-10 sm:h-9 w-full sm:w-[165px]">
                <SelectValue placeholder="All dealers" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All dealers</SelectItem>
                {dealers.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {locationLabel(d)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select
            value={loadRefFilter || "__all__"}
            onValueChange={(v) => {
              const ref = v === "__all__" ? "" : v;
              setLoadRefFilter(ref);
              if (ref) {
                setSelected(
                  new Set((unitsQ.data ?? []).filter((u) => u.hmsi_load_ref === ref).map((u) => u.id)),
                );
              }
            }}
          >
            <SelectTrigger aria-label="Load reference" className="h-10 sm:h-9 w-full sm:w-64">
              <SelectValue placeholder="All load references" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All load references</SelectItem>
              {loadRefOptions.map(([ref, count]) => (
                <SelectItem key={ref} value={ref}>
                  {ref} ({count} units)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              className="w-full h-9 rounded-md border border-input bg-background text-foreground pl-8 pr-3 text-sm"
              placeholder="Search frame, engine, model, invoice, load ref or truck"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {canManage && (
          <div className="glass rounded-2xl p-3 flex flex-col sm:flex-row gap-2 sm:items-center">
            <select
              className="h-9 rounded-md border border-input bg-background text-foreground px-3 text-sm sm:w-64"
              value={targetBranch}
              onChange={(e) => setTargetBranch(e.target.value)}
              disabled={branchOptions.length === 0}
            >
              <option value="">
                {selectedDealers.length > 1 ? "Select units from one dealer" : "Destination branch…"}
              </option>
              {branchOptions.map((b) => <option key={b.id} value={b.id}>{locationLabel(b)}</option>)}
            </select>
            <Button
              onClick={() => receiveMut.mutate("receive")}
              disabled={receiveMut.isPending || selected.size === 0 || !targetBranch}
            >
              <PackageCheck className="h-4 w-4" /> Receive {selected.size > 0 ? `(${selected.size})` : ""}
            </Button>
            <Button
              variant="outline"
              onClick={() => receiveMut.mutate("relocate")}
              disabled={receiveMut.isPending || selected.size === 0 || !targetBranch}
            >
              <MapPin className="h-4 w-4" /> Change destination
            </Button>
            <div className="text-xs text-muted-foreground">
              Receiving sets the branch, marks the unit Available and stamps today's received date.
            </div>
          </div>
        )}

        <div className="rounded-xl border border-glass-border bg-card overflow-hidden">
          {unitsQ.isLoading ? (
            <div className="p-4 text-sm text-muted-foreground">Loading…</div>
          ) : rows.length === 0 ? (
            <div className="p-8 text-sm text-muted-foreground text-center">
              Nothing in transit. Use "Upload Transit File" when the supplier sends the next dispatch.
            </div>
          ) : (
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-xs">
                <thead className="bg-muted/30 text-left">
                  <tr>
                    <th className="px-3 py-2 w-8">
                      <input type="checkbox" checked={selected.size === rows.length} onChange={toggleAll} />
                    </th>
                    <th className="px-3 py-2 font-medium">Frame No</th>
                    <th className="px-3 py-2 font-medium">Engine No</th>
                    <th className="px-3 py-2 font-medium">Model</th>
                    <th className="px-3 py-2 font-medium">Variant</th>
                    <th className="px-3 py-2 font-medium">Colour</th>
                    <th className="px-3 py-2 font-medium">Dealer</th>
                    <th className="px-3 py-2 font-medium">Dispatch</th>
                    <th className="px-3 py-2 font-medium">Invoice</th>
                    <th className="px-3 py-2 font-medium">Load Ref</th>
                    <th className="px-3 py-2 font-medium">Truck</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((u) => (
                    <tr key={u.id} className="border-t border-glass-border/60 hover:bg-muted/20">
                      <td className="px-3 py-1.5">
                        <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggle(u.id)} />
                      </td>
                      <td className="px-3 py-1.5 font-mono">
                        {u.frame_number}
                        {(u.vehicle_status ?? "").toLowerCase() === "allocated" && (
                          <span className="ml-2 rounded-full bg-primary/15 text-primary px-1.5 py-0.5 text-[10px] font-sans">Allocated</span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-muted-foreground">{u.engine_number ?? "—"}</td>
                      <td className="px-3 py-1.5">{u.model_name ?? "—"}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{u.model_variant ?? "—"}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{u.colour_name ?? "—"}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{dealerName(u.dealer_id)}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{u.dispatch_date ? formatDate(u.dispatch_date) : "—"}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{u.hmsi_invoice_no ?? "—"}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{u.hmsi_load_ref ?? "—"}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{u.truck_number ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <SupplierImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        workspaceId={wsId}
        defaultDealerId={effDealer}
      />
    </div>
  );
}
