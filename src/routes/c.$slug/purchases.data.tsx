import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Upload, RefreshCw } from "lucide-react";
import { selectMany, unwrap, type QueryFilter } from "@/services/database";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/app/FormFields";
import { PurchaseDocPage } from "@/components/purchases/PurchaseDocPage";
import { SupplierImportDialog } from "@/components/purchases/SupplierImportDialog";
import { StockSyncDialog } from "@/components/stocks/StockSyncDialog";
import { useWorkspace } from "@/hooks/use-workspace";
import { useDealerScope } from "@/lib/purchases";
import { useWorkspaceFormat } from "@/lib/format";
import { ymd } from "@/lib/dashboard";

export const Route = createFileRoute("/c/$slug/purchases/data")({
  head: () => ({ meta: [{ title: "Purchases — Smart Work Plus" }] }),
  component: PurchaseDataPage,
});

interface UnitRow {
  id: string;
  frame_number: string;
  engine_number: string | null;
  product_id: string | null;
  model_name: string | null;
  colour_name: string | null;
  vehicle_status: string | null;
  dispatch_date: string | null;
  purchase_id: string | null;
  created_at: string;
}

function PurchaseDataPage() {
  const { currentWorkspace, hasPermission } = useWorkspace();
  const { formatDate } = useWorkspaceFormat();
  const wsId = currentWorkspace?.id;
  const { dealerId } = useDealerScope(wsId);
  const [importOpen, setImportOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const canManage = hasPermission("purchases.data.manage");

  const unitsQ = useQuery({
    queryKey: ["vehicle_units", wsId, dealerId],
    enabled: !!wsId,
    queryFn: async () => {
      const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: wsId! }];
      if (dealerId) filters.push({ op: "eq", column: "dealer_id", value: dealerId });
      return unwrap(
        await selectMany<UnitRow>({
          table: "vehicle_units",
          columns:
            "id, frame_number, engine_number, product_id, model_name, colour_name, vehicle_status, dispatch_date, purchase_id, created_at",
          filters,
          orderBy: { column: "created_at", ascending: false },
          limit: 50,
        }),
      );
    },
  });

  return (
    <>
      <PurchaseDocPage
        docType="purchase"
        headerExtraActions={
          canManage ? (
            <>
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Upload className="h-4 w-4" /> Import Supplier File
              </Button>
              <Button variant="outline" onClick={() => setSyncOpen(true)}>
                <RefreshCw className="h-4 w-4" /> Sync Stock File
              </Button>
            </>
          ) : undefined
        }
        extraFieldsInitial={(r) => ({
          supplier: r?.supplier ?? "",
          date: r?.date ?? ymd(new Date()),
          remark: r?.notes ?? r?.remark ?? "",
          notes: r?.notes ?? r?.remark ?? "",
          status: r?.status ?? "draft",
          purchase_order_id: r?.purchase_order_id ?? null,
          load_plan_id: r?.load_plan_id ?? null,
          purchase_request_id: r?.purchase_request_id ?? null,
          reference: r?.number ?? null,
        })}
        renderExtraFields={(s, set) => (
          <>
            <TextField label="Supplier *" value={s.supplier} onChange={(v) => set({ supplier: v })} required />
            <TextField label="Date *" type="date" value={s.date} onChange={(v) => set({ date: v })} required />
          </>
        )}
      />

      <div className="px-4 sm:px-6 pb-8">
        <div className="rounded-xl border border-glass-border bg-card overflow-hidden">
          <div className="px-4 py-3 border-b border-glass-border flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold">Recent Vehicle Units</div>
              <div className="text-xs text-muted-foreground">
                {(() => {
                  const n = unitsQ.data?.length ?? 0;
                  const scope = dealerId ? " for this dealer" : "";
                  if (n === 0) return `No units received yet${scope}`;
                  if (n >= 50) return `Last 50 units received${scope} (showing most recent)`;
                  return `Last ${n} unit${n === 1 ? "" : "s"} received${scope}`;
                })()}
              </div>
            </div>
          </div>
          {unitsQ.isLoading ? (
            <div className="p-4 text-sm text-muted-foreground">Loading…</div>
          ) : (unitsQ.data?.length ?? 0) === 0 ? (
            <div className="p-6 text-sm text-muted-foreground text-center">
              No vehicle units yet. Use "Import Supplier File" to upload the supplier's dispatch file.
            </div>
          ) : (
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-xs">
                <thead className="bg-muted/30 text-left">
                  <tr>
                    <th className="px-3 py-2 font-medium">Frame No</th>
                    <th className="px-3 py-2 font-medium">Engine No</th>
                    <th className="px-3 py-2 font-medium">Model</th>
                    <th className="px-3 py-2 font-medium">Colour</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Dispatch</th>
                  </tr>
                </thead>
                <tbody>
                  {(unitsQ.data ?? []).map((u) => (
                    <tr key={u.id} className="border-t border-glass-border/60">
                      <td className="px-3 py-1.5 font-mono">{u.frame_number}</td>
                      <td className="px-3 py-1.5 font-mono text-muted-foreground">{u.engine_number ?? "—"}</td>
                      <td className="px-3 py-1.5">{u.model_name ?? "—"}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{u.colour_name ?? "—"}</td>
                      <td className="px-3 py-1.5">
                        <span className="inline-flex rounded-full px-2 py-0.5 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-medium">
                          {u.vehicle_status ?? "—"}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-muted-foreground">{u.dispatch_date ? formatDate(u.dispatch_date) : "—"}</td>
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
        defaultDealerId={dealerId}
      />

      <StockSyncDialog
        open={syncOpen}
        onOpenChange={setSyncOpen}
        workspaceId={wsId}
        defaultDealerId={dealerId}
      />
    </>
  );
}
