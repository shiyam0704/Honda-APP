import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Send } from "lucide-react";
import { selectMany, unwrap } from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { PageHeader } from "@/components/app/PageHeader";
import { AccessGuard } from "@/components/app/AccessGuard";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDealerBranch, useLocations } from "@/components/app/DealerBranchFields";
import { useWorkspaceFormat } from "@/lib/format";
import { writeWorkbook } from "@/components/app/ImportExportBar";
import { ymd } from "@/lib/dashboard";

export const Route = createFileRoute("/c/$slug/stocks/transferred-out")({
  head: () => ({ meta: [{ title: "Transferred to Other Dealers — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="stocks.transfers.view">
      <TransferredOutPage />
    </AccessGuard>
  ),
});

type Row = {
  key: string; transferId: string; number: string; date: string;
  outside: string; outsideId: string; fromDealer: string | null; from: string;
  frame: string; engine: string; model: string; variant: string; colour: string;
};

function TransferredOutPage() {
  const { slug } = Route.useParams();
  const { currentWorkspace } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { byId } = useLocations(wsId);
  const { formatDate } = useWorkspaceFormat();
  const [q, setQ] = useState("");
  const [outsideF, setOutsideF] = useState("");
  const [dealerF, setDealerF] = useState("");
  const [fromD, setFromD] = useState("");
  const [toD, setToD] = useState("");

  const data = useQuery({
    queryKey: ["transferred-out", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await selectMany<any>({
          table: "stock_transfers",
          columns:
            "id, number, transfer_date, dispatched_at, from_dealer_id, from_location_id, to_external_dealer_id, external_dealers(name), stock_transfer_items(id, vehicle_units(frame_number, engine_number, model_name, model_variant, colour_name))",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "eq", column: "status", value: "sent_out" },
            { op: "not", column: "to_external_dealer_id", notOp: "is", value: null },
          ],
          orderBy: { column: "dispatched_at", ascending: false },
        }),
      ),
  });

  const rows: Row[] = useMemo(() => (data.data ?? []).flatMap((t) =>
    (t.stock_transfer_items ?? []).map((it: any) => ({
      key: it.id, transferId: t.id, number: t.number ?? "",
      date: (t.dispatched_at ?? t.transfer_date ?? "").slice(0, 10),
      outside: t.external_dealers?.name ?? "", outsideId: t.to_external_dealer_id,
      fromDealer: t.from_dealer_id,
      from: formatDealerBranch(t.from_dealer_id, t.from_location_id, byId),
      frame: it.vehicle_units?.frame_number ?? "", engine: it.vehicle_units?.engine_number ?? "",
      model: it.vehicle_units?.model_name ?? "", variant: it.vehicle_units?.model_variant ?? "",
      colour: it.vehicle_units?.colour_name ?? "",
    }))), [data.data, byId]);

  const outsideOpts = useMemo(() => [...new Map(rows.map((r) => [r.outsideId, r.outside])).entries()], [rows]);
  const dealerOpts = useMemo(() => [...new Set(rows.map((r) => r.fromDealer).filter(Boolean) as string[])], [rows]);

  const filtered = rows.filter((r) => {
    if (outsideF && r.outsideId !== outsideF) return false;
    if (dealerF && r.fromDealer !== dealerF) return false;
    if (fromD && r.date < fromD) return false;
    if (toD && r.date > toD) return false;
    const s = q.trim().toLowerCase();
    if (s && !r.frame.toLowerCase().includes(s) && !r.engine.toLowerCase().includes(s)) return false;
    return true;
  });

  const summary = useMemo(() => {
    const m = new Map<string, number>();
    filtered.forEach((r) => m.set(r.outside, (m.get(r.outside) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [filtered]);

  const download = () => writeWorkbook(`transferred-to-other-dealers-${ymd(new Date())}.xlsx`, [{
    name: "Transferred Out",
    header: ["Number", "Dispatch Date", "Outside Dealer", "From", "Frame No", "Engine No", "Model", "Variant", "Colour"],
    rows: filtered.map((r) => ({
      Number: r.number, "Dispatch Date": r.date ? formatDate(r.date) : "", "Outside Dealer": r.outside, From: r.from,
      "Frame No": r.frame, "Engine No": r.engine, Model: r.model, Variant: r.variant, Colour: r.colour,
    })),
  }]);

  const dealerCode = (id: string) => (byId as any)?.get?.(id)?.code ?? (byId as any)?.[id]?.code ?? id.slice(0, 6);
  const sel = "h-9 rounded-md border border-input bg-background px-2 text-sm";

  return (
    <div>
      <PageHeader
        title={<span className="flex items-center gap-2"><Send className="h-5 w-5 text-primary" /> Transferred to Other Dealers</span>}
        subtitle="Vehicles sent to outside dealers — no longer part of our stock"
      />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap gap-2 items-center">
          <Input className="w-56" placeholder="Search frame / engine" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={sel} value={outsideF} onChange={(e) => setOutsideF(e.target.value)}>
            <option value="">All outside dealers</option>
            {outsideOpts.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
          <select className={sel} value={dealerF} onChange={(e) => setDealerF(e.target.value)}>
            <option value="">All dealers</option>
            {dealerOpts.map((id) => <option key={id} value={id}>{dealerCode(id)}</option>)}
          </select>
          <Input type="date" className="w-40" value={fromD} onChange={(e) => setFromD(e.target.value)} />
          <Input type="date" className="w-40" value={toD} onChange={(e) => setToD(e.target.value)} />
          <Button variant="outline" onClick={download} disabled={!filtered.length} className="ml-auto">
            <Download className="h-4 w-4" /> Excel
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="glass rounded-xl px-4 py-2 text-sm"><span className="text-muted-foreground">Total </span><b>{filtered.length}</b></div>
          {summary.map(([n, c]) => (
            <div key={n} className="glass rounded-xl px-4 py-2 text-sm"><span className="text-muted-foreground">{n} </span><b>{c}</b></div>
          ))}
        </div>

        {data.isLoading ? <div className="text-sm text-muted-foreground">Loading…</div> : !filtered.length ? (
          <EmptyState icon={Send} title="No vehicles transferred out" description="Vehicles sent to outside dealers will appear here." />
        ) : (
          <div className="glass rounded-2xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>{["Transfer", "Dispatch date", "Outside dealer", "From", "Frame", "Engine", "Model", "Variant", "Colour"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.key} className="border-t border-border">
                    <td className="px-3 py-2">
                      <Link to="/c/$slug/stocks/transfers" params={{ slug }} className="text-primary hover:underline">{r.number || "—"}</Link>
                    </td>
                    <td className="px-3 py-2">{r.date ? formatDate(r.date) : "—"}</td>
                    <td className="px-3 py-2">{r.outside}</td>
                    <td className="px-3 py-2">{r.from}</td>
                    <td className="px-3 py-2 font-mono">{r.frame}</td>
                    <td className="px-3 py-2 font-mono">{r.engine}</td>
                    <td className="px-3 py-2">{r.model}</td>
                    <td className="px-3 py-2">{r.variant}</td>
                    <td className="px-3 py-2">{r.colour}</td>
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
