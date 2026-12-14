import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "@/hooks/use-workspace";
import { AccessGuard } from "@/components/app/AccessGuard";
import { PageHeader } from "@/components/app/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useVehicleCatalog } from "@/components/app/VehicleFields";
import { useModelsFull, useUsps, type Usp } from "@/lib/product-extras";
import { OptimizedProductImage } from "@/components/products/OptimizedProductImage";
import { createTaxonomyRow, deleteTaxonomyRow, listProducts, updateTaxonomyRow } from "@/services/database";

export const Route = createFileRoute("/c/$slug/products/usp")({
  head: () => ({ meta: [{ title: "Unique Selling Points — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="products.usp.view">
      <UspPage />
    </AccessGuard>
  ),
});

const selCls = "h-9 rounded-md border border-input bg-background px-3 text-sm";

function UspPage() {
  const { slug } = Route.useParams();
  const { currentWorkspace, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const canManage = hasPermission("products.usp.manage");
  const qc = useQueryClient();
  const models = (useModelsFull(wsId).data ?? []).filter((m) => m.active);
  const { variants } = useVehicleCatalog(wsId);
  const usps = useUsps(wsId).data ?? [];
  const [tab, setTab] = useState<"points" | "compare">("points");
  const [modelId, setModelId] = useState("");
  const [cmp, setCmp] = useState<string[]>(["", "", ""]);
  const [form, setForm] = useState<{ id?: string; title: string; detail: string } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["product_usps", wsId] });

  const points = usps.filter((u) => u.vehicle_model_id === modelId);

  async function saveForm() {
    if (!form || !form.title.trim()) return toast.error("Title is required.");
    const row = { title: form.title.trim(), detail: form.detail.trim() || null };
    const res = form.id
      ? await updateTaxonomyRow("product_usps", form.id, row)
      : await createTaxonomyRow("product_usps", { ...row, workspace_id: wsId, vehicle_model_id: modelId, sort_order: points.length ? Math.max(...points.map((p) => p.sort_order)) + 1 : 0 });
    if (!res.ok) return toast.error(res.error?.message ?? "Failed to save");
    setForm(null); refresh(); toast.success("Saved.");
  }
  async function remove(u: Usp) {
    if (!confirm(`Delete "${u.title}"?`)) return;
    const res = await deleteTaxonomyRow("product_usps", u.id);
    if (!res.ok) return toast.error(res.error?.message ?? "Failed to delete");
    refresh();
  }
  async function move(i: number, d: -1 | 1) {
    const a = points[i], b = points[i + d];
    if (!a || !b) return;
    const [r1, r2] = await Promise.all([
      updateTaxonomyRow("product_usps", a.id, { sort_order: b.sort_order === a.sort_order ? a.sort_order + d : b.sort_order }),
      updateTaxonomyRow("product_usps", b.id, { sort_order: a.sort_order }),
    ]);
    if (!r1.ok || !r2.ok) return toast.error(r1.error?.message ?? r2.error?.message ?? "Failed to reorder");
    refresh();
  }

  const [modelPhotoFallback, setModelPhotoFallback] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!wsId) return;
    listProducts<{ vehicle_model_id: string | null; photo_url: string | null }>(wsId, {
      activeOnly: true,
      columns: "vehicle_model_id, photo_url",
    }).then((res) => {
      if (!res.ok || !res.data) return;
      const map = new Map<string, string>();
      for (const p of res.data) {
        if (p.vehicle_model_id && p.photo_url && !map.has(p.vehicle_model_id)) {
          map.set(p.vehicle_model_id, p.photo_url);
        }
      }
      setModelPhotoFallback(map);
    });
  }, [wsId]);

  const chosen = cmp.filter(Boolean).map((id) => models.find((m) => m.id === id)!).filter(Boolean);

  return (
    <div>
      <PageHeader
        title="Unique Selling Points"
        subtitle="Why customers should choose each model"
        actions={<Button asChild variant="outline" size="sm"><Link to="/c/$slug/products" params={{ slug }}><ArrowLeft className="h-4 w-4" /> Back</Link></Button>}
      />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="inline-flex rounded-md border border-input overflow-hidden">
          {(["points", "compare"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`px-4 h-9 text-sm ${tab === t ? "bg-secondary text-foreground" : "text-muted-foreground"}`}>{t === "points" ? "Selling points" : "Compare"}</button>
          ))}
        </div>

        {tab === "points" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 items-center">
              <select className={selCls} value={modelId} onChange={(e) => setModelId(e.target.value)}>
                <option value="">Choose a model</option>
                {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              {canManage && modelId && <Button size="sm" onClick={() => setForm({ title: "", detail: "" })}><Plus className="h-4 w-4" /> Add point</Button>}
            </div>
            {!modelId ? (
              <p className="text-sm text-muted-foreground">Pick a model to see its selling points.</p>
            ) : points.length === 0 ? (
              <p className="text-sm text-muted-foreground">No selling points yet.</p>
            ) : (
              <div className="space-y-2">
                {points.map((u, i) => (
                  <div key={u.id} className="glass rounded-xl p-3 flex gap-3 items-start">
                    <div className="h-7 w-7 rounded-full bg-primary/10 text-primary text-xs flex items-center justify-center shrink-0">{i + 1}</div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm">{u.title}</div>
                      {u.detail && <div className="text-xs text-muted-foreground whitespace-pre-wrap">{u.detail}</div>}
                    </div>
                    {canManage && (
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" disabled={i === points.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" onClick={() => setForm({ id: u.id, title: u.title, detail: u.detail ?? "" })} aria-label="Edit"><Pencil className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" onClick={() => remove(u)} aria-label="Delete"><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {cmp.map((v, i) => (
                <select key={i} className={selCls} value={v} onChange={(e) => setCmp(cmp.map((x, j) => (j === i ? e.target.value : x)))}>
                  <option value="">Model {i + 1}</option>
                  {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              ))}
            </div>
            {chosen.length < 2 ? (
              <p className="text-sm text-muted-foreground">Choose at least two models to compare.</p>
            ) : (
              <div className="glass rounded-2xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-glass-border">
                      <th className="p-3 text-left text-muted-foreground font-medium w-28"></th>
                      {chosen.map((m) => {
                        const photoPath = m.image_url || modelPhotoFallback.get(m.id) || null;
                        return (
                          <th key={m.id} className="p-3 text-left align-top min-w-[180px]">
                            <div className="aspect-[4/3] bg-gradient-to-b from-slate-50 to-slate-100 rounded-lg overflow-hidden flex items-center justify-center p-2 mb-2">
                              <OptimizedProductImage
                                path={photoPath}
                                alt={m.name}
                                variant="medium"
                                priority="high"
                                className="h-full w-full flex items-center justify-center"
                                fallbackIconClassName="h-6 w-6 text-slate-400"
                              />
                            </div>
                            {m.name}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-glass-border">
                      <td className="p-3 text-muted-foreground">Variants</td>
                      {chosen.map((m) => <td key={m.id} className="p-3 align-top">{variants.filter((v) => v.active && v.vehicle_model_id === m.id).map((v) => v.name).join(", ") || "—"}</td>)}
                    </tr>
                    <tr className="border-b border-glass-border">
                      <td className="p-3 text-muted-foreground">About</td>
                      {chosen.map((m) => <td key={m.id} className="p-3 align-top text-xs">{m.description || "—"}</td>)}
                    </tr>
                    <tr>
                      <td className="p-3 text-muted-foreground align-top">Selling points</td>
                      {chosen.map((m) => (
                        <td key={m.id} className="p-3 align-top">
                          <ul className="list-disc pl-4 space-y-1">{usps.filter((u) => u.vehicle_model_id === m.id).map((u) => <li key={u.id}>{u.title}</li>)}</ul>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form?.id ? "Edit selling point" : "Add selling point"}</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-3">
              <div className="space-y-1.5"><Label>Title *</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>Detail</Label><Textarea value={form.detail} onChange={(e) => setForm({ ...form, detail: e.target.value })} /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            <Button onClick={saveForm}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
