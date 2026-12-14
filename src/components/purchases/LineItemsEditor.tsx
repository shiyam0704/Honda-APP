import { useMemo } from "react";
import { Trash2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useVehicleCatalog } from "@/components/app/VehicleFields";
import { useQuery } from "@tanstack/react-query";
import { listProducts, unwrap } from "@/services/database";
import type { LineItem } from "@/lib/purchases";
import { emptyLineItem } from "@/lib/purchases";

interface ProductRow {
  id: string;
  name: string;
  sku: string;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
}

export function LineItemsEditor({
  workspaceId,
  items,
  onChange,
}: {
  workspaceId: string | undefined;
  items: LineItem[];
  onChange: (items: LineItem[]) => void;
}) {

  const { models, variants, colours } = useVehicleCatalog(workspaceId);
  const prodsQ = useQuery({
    queryKey: ["purchases-products", workspaceId],
    enabled: !!workspaceId,
    queryFn: async () =>
      unwrap(
        await listProducts<ProductRow>(workspaceId!, {
          activeOnly: true,
          columns: "id, name, sku, vehicle_model_id, vehicle_variant_id, colour_id",
          orderBy: { column: "name", ascending: true },
        }),
      ),
  });
  const products = prodsQ.data ?? [];

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const qtyTotal = useMemo(() => items.reduce((sum, it) => sum + Number(it.quantity ?? 0), 0), [items]);

  function update(idx: number, patch: Partial<LineItem>) {
    const next = items.map((it, i) => (i !== idx ? it : { ...it, ...patch }));
    onChange(next);
  }


  function pickProduct(idx: number, productId: string) {
    const p = productMap.get(productId);
    update(idx, {
      product_id: productId || null,
      vehicle_model_id: p?.vehicle_model_id ?? null,
      vehicle_variant_id: p?.vehicle_variant_id ?? null,
      colour_id: p?.colour_id ?? null,
    });
  }

  function add() {
    onChange([...items, emptyLineItem()]);
  }

  function remove(idx: number) {
    onChange(items.filter((_, i) => i !== idx));
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm font-medium">Items</div>
          <div className="text-xs text-muted-foreground">Total quantity: {qtyTotal.toLocaleString()}</div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={add}>
          <Plus className="h-3.5 w-3.5" /> Add row
        </Button>
      </div>
      <div className="rounded-lg border border-glass-border overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-xs">
            <thead className="bg-muted/30">
              <tr>
                <th className="px-2 py-2 text-left font-medium">Product</th>
                <th className="px-2 py-2 text-left font-medium">Model</th>
                <th className="px-2 py-2 text-left font-medium">Variant</th>
                <th className="px-2 py-2 text-left font-medium">Colour</th>
                <th className="px-2 py-2 text-right font-medium w-20">Qty</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-muted-foreground">

                    No items yet. Click "Add row" to start.
                  </td>
                </tr>
              )}
              {items.map((it, idx) => {
                const modelName = it.vehicle_model_id ? models.find((m) => m.id === it.vehicle_model_id)?.name ?? "—" : "—";
                const variantName = it.vehicle_variant_id ? variants.find((v) => v.id === it.vehicle_variant_id)?.name ?? "—" : "—";
                const colourName = it.colour_id ? colours.find((c) => c.id === it.colour_id)?.name ?? "—" : "—";
                return (
                  <tr key={idx} className="border-t border-glass-border/60">
                    <td className="px-2 py-1.5">
                      <select
                        className="w-full h-8 rounded border border-input bg-transparent px-2 text-xs min-w-[140px]"
                        value={it.product_id ?? ""}
                        onChange={(e) => pickProduct(idx, e.target.value)}
                      >
                        <option value="">—</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 text-muted-foreground min-w-[120px]">{modelName}</td>
                    <td className="px-2 py-1.5 text-muted-foreground min-w-[110px]">{variantName}</td>
                    <td className="px-2 py-1.5 text-muted-foreground min-w-[110px]">{colourName}</td>
                    <td className="px-2 py-1.5">
                      <Input
                        type="number"
                        min={0}
                        step="1"
                        className="h-8 text-xs text-right"
                        value={it.quantity ?? 0}
                        onChange={(e) => update(idx, { quantity: Number(e.target.value) || 0 })}
                      />
                    </td>
                    <td className="px-2 py-1.5">

                      <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => remove(idx)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function computeQuantity(items: LineItem[]) {
  return items.reduce((s, it) => s + Number(it.quantity ?? 0), 0);
}
