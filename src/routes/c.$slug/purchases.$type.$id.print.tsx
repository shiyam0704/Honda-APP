import { createFileRoute } from "@tanstack/react-router";
import { workspaceLogoSrc } from "@/lib/logo";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useEffect } from "react";
import {
  getPurchaseDocById,
  listColours,
  listProducts,
  listPurchaseDocItems,
  listVehicleModels,
  listVehicleVariants,
  unwrap,
} from "@/services/database";
import { Button } from "@/components/ui/button";
import { useWorkspaceFormat } from "@/lib/format";
import { useLocations } from "@/components/app/DealerBranchFields";
import { useWorkspace } from "@/hooks/use-workspace";
import { DOCS, type DocType, useProfileMap, STATUS_LABELS } from "@/lib/purchases";

export const Route = createFileRoute("/c/$slug/purchases/$type/$id/print")({
  head: () => ({ meta: [{ title: "Print — Smart Work Plus" }] }),
  component: PrintDoc,
});

interface DocData {
  id: string; number: string; date?: string; planned_date?: string;
  status: string; supplier?: string | null; carrier?: string | null;
  period?: string | null; remark?: string | null; notes?: string | null;
  received_at?: string | null; dealer_id: string;
  created_by?: string | null; approved_by?: string | null; approved_at?: string | null;
}
interface ItemData {
  id: string; product_id: string | null; vehicle_model_id: string | null;
  vehicle_variant_id: string | null; colour_id: string | null;
  quantity: number; note?: string | null;
}

function PrintDoc() {
  const { type, id } = Route.useParams();
  const docType = type as DocType;
  const meta = DOCS[docType];
  const { currentWorkspace } = useWorkspace();
  const { formatDate } = useWorkspaceFormat();
  const { byId } = useLocations(currentWorkspace?.id);

  const doc = useQuery({
    queryKey: ["print-doc", meta.table, id],
    queryFn: async () => unwrap(await getPurchaseDocById<DocData>(meta.table, id)) as DocData,
  });
  const items = useQuery({
    queryKey: ["print-items", meta.itemsTable, id],
    queryFn: async () => unwrap(await listPurchaseDocItems<ItemData>(meta.itemsTable, meta.itemsFk, id)),
  });
  const catalog = useQuery({
    queryKey: ["print-catalog", currentWorkspace?.id],
    enabled: !!currentWorkspace?.id,
    queryFn: async () => {
      const [prods, models, variants, colours] = await Promise.all([
        listProducts<{ id: string; name: string; sku: string }>(currentWorkspace!.id, { columns: "id, name, sku" }),
        listVehicleModels<{ id: string; name: string }>(currentWorkspace!.id, { columns: "id, name" }),
        listVehicleVariants<{ id: string; name: string }>(currentWorkspace!.id, { columns: "id, name" }),
        listColours<{ id: string; name: string; hex: string | null }>(currentWorkspace!.id, { columns: "id, name, hex" }),
      ]);
      return {
        products: new Map<string, string>((prods.data ?? []).map((p) => [p.id, `${p.sku} — ${p.name}`] as [string, string])),
        models: new Map<string, string>((models.data ?? []).map((m) => [m.id, m.name] as [string, string])),
        variants: new Map<string, string>((variants.data ?? []).map((v) => [v.id, v.name] as [string, string])),
        colours: new Map<string, string>((colours.data ?? []).map((c) => [c.id, c.name] as [string, string])),
      };
    },
  });
  const profiles = useProfileMap([doc.data?.created_by, doc.data?.approved_by]);

  useEffect(() => {
    document.body.classList.add("print-body");
    return () => document.body.classList.remove("print-body");
  }, []);

  if (doc.isLoading || !doc.data) {
    return <div className="p-8 text-sm text-muted-foreground">Loading…</div>;
  }

  const d = doc.data;
  const dealer = byId.get(d.dealer_id);
  const totalQty = (items.data ?? []).reduce((s, it) => s + Number(it.quantity ?? 0), 0);

  return (
    <div className="min-h-dvh bg-white text-neutral-900">
      <style>{`
        @media print {
          .no-print { display: none !important; }
          @page { margin: 14mm; }
        }
        .print-body { background: white !important; }
      `}</style>
      <div className="no-print sticky top-0 z-10 border-b bg-white/95 backdrop-blur px-6 py-3 flex items-center justify-between">
        <div className="text-sm text-neutral-600">Preview — use browser print to save as PDF</div>
        <Button onClick={() => window.print()} className="bg-neutral-900 text-white hover:bg-neutral-800">
          <Printer className="h-4 w-4" /> Print / Save PDF
        </Button>
      </div>
      <div className="max-w-4xl mx-auto p-10">
        {/* Header */}
        <div className="flex items-start justify-between gap-8 border-b border-neutral-200 pb-6">
          <div className="flex items-center gap-3">
            {workspaceLogoSrc(currentWorkspace) ? (
              <img src={workspaceLogoSrc(currentWorkspace)!} alt="" className="h-12 w-12 rounded-lg object-contain border border-neutral-200" />
            ) : (
              <div className="h-12 w-12 rounded-lg bg-neutral-100 border border-neutral-200" />
            )}
            <div>
              <div className="text-lg font-semibold">{currentWorkspace?.name ?? ""}</div>
              {dealer?.name && <div className="text-sm text-neutral-600">{dealer.name}</div>}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs uppercase tracking-wide text-neutral-500">{meta.singular}</div>
            <div className="text-2xl font-semibold tracking-tight">{d.number}</div>
            <div className="text-xs text-neutral-500 mt-1">Status: {STATUS_LABELS[d.status] ?? d.status}</div>
          </div>
        </div>

        {/* Meta */}
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-3 py-6 border-b border-neutral-200 text-sm">
          <MetaItem label="Date" value={formatDate(d.date ?? d.planned_date ?? "")} />
          {d.supplier && <MetaItem label="Supplier" value={d.supplier} />}
          {d.carrier && <MetaItem label="Carrier" value={d.carrier} />}
          {d.period && <MetaItem label="Period" value={d.period} />}
          {d.received_at && <MetaItem label="Received" value={formatDate(d.received_at.slice(0, 10))} />}
          <MetaItem label="Created by" value={profiles.data?.get(d.created_by ?? "") ?? "—"} />
          {d.approved_by && (
            <MetaItem label="Approved by" value={`${profiles.data?.get(d.approved_by) ?? "—"}${d.approved_at ? ` · ${formatDate(d.approved_at.slice(0, 10))}` : ""}`} />
          )}
        </dl>

        {/* Items */}
        <div className="py-6">
          <div className="text-sm font-medium mb-3">Items</div>
          <table className="w-full text-sm border border-neutral-200">
            <thead className="bg-neutral-50">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Product</th>
                <th className="px-3 py-2 text-left font-medium">Model</th>
                <th className="px-3 py-2 text-left font-medium">Variant</th>
                <th className="px-3 py-2 text-left font-medium">Colour</th>
                <th className="px-3 py-2 text-right font-medium">Qty</th>
              </tr>
            </thead>
            <tbody>
              {(items.data ?? []).map((it) => (
                <tr key={it.id} className="border-t border-neutral-200">
                  <td className="px-3 py-2">{catalog.data?.products.get(it.product_id ?? "") ?? "—"}</td>
                  <td className="px-3 py-2">{catalog.data?.models.get(it.vehicle_model_id ?? "") ?? "—"}</td>
                  <td className="px-3 py-2">{catalog.data?.variants.get(it.vehicle_variant_id ?? "") ?? "—"}</td>
                  <td className="px-3 py-2">{catalog.data?.colours.get(it.colour_id ?? "") ?? "—"}</td>
                  <td className="px-3 py-2 text-right">{Number(it.quantity ?? 0)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-neutral-300 bg-neutral-50 font-medium">
                <td colSpan={4} className="px-3 py-2 text-right">Totals</td>
                <td className="px-3 py-2 text-right">{totalQty}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {(d.remark || d.notes) && (
          <div className="py-4 border-t border-neutral-200">
            <div className="text-xs uppercase tracking-wide text-neutral-500">Remark</div>
            <div className="text-sm mt-1 whitespace-pre-wrap">{d.remark || d.notes}</div>
          </div>
        )}

        {/* Signatures */}
        <div className="grid grid-cols-3 gap-6 pt-16">
          <SigBlock label="Prepared by" />
          <SigBlock label="Approved by" />
          <SigBlock label="Received by" />
        </div>
      </div>
    </div>
  );
}

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-neutral-500">{label}</dt>
      <dd className="text-sm mt-0.5">{value}</dd>
    </div>
  );
}

function SigBlock({ label }: { label: string }) {
  return (
    <div>
      <div className="h-16 border-b border-neutral-400" />
      <div className="text-xs text-neutral-500 mt-2">{label}</div>
    </div>
  );
}
