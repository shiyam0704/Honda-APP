import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ImageIcon, Search, Upload, Pencil } from "lucide-react";
import { listProducts, updateTaxonomyRow } from "@/services/database";
import { uploadOptimizedProductPhoto } from "@/lib/product-image-cache";
import {
  OptimizedProductImage,
  ProductImageLightbox,
  type ProductImagePreviewTarget,
} from "@/components/products/OptimizedProductImage";
import { useWorkspace } from "@/hooks/use-workspace";
import { AccessGuard } from "@/components/app/AccessGuard";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useVehicleCatalog, ColourSwatch } from "@/components/app/VehicleFields";
import { useModelsFull, useUsps, type ModelExtra } from "@/lib/product-extras";
import {
  availableColourIdsForSelection,
  resolveCataloguePhoto,
  type CatalogueProductPhoto,
} from "@/lib/catalogue-photo";

export const Route = createFileRoute("/c/$slug/products/catalogue")({
  head: () => ({ meta: [{ title: "Product Catalogue — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="products.catalogue.view">
      <CataloguePage />
    </AccessGuard>
  ),
});

function CataloguePage() {
  const { slug } = Route.useParams();
  const { currentWorkspace, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const canManage = hasPermission("products.catalogue.manage");
  const qc = useQueryClient();
  const { categories, variants, colours } = useVehicleCatalog(wsId);
  const models = useModelsFull(wsId);
  const usps = useUsps(wsId);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [open, setOpen] = useState<ModelExtra | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [selectedColourId, setSelectedColourId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [desc, setDesc] = useState("");
  const [uploading, setUploading] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<ProductImagePreviewTarget | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // products per model for colour chips + dynamic variant/colour image switching
  const [catalogProducts, setCatalogProducts] = useState<CatalogueProductPhoto[]>([]);
  const [modelColours, setModelColours] = useState<Record<string, Set<string>>>({});
  useEffect(() => {
    if (!wsId) return;
    listProducts<{
      id: string;
      vehicle_model_id: string | null;
      vehicle_variant_id: string | null;
      colour_id: string | null;
      photo_url: string | null;
    }>(wsId, {
      activeOnly: true,
      columns: "id, vehicle_model_id, vehicle_variant_id, colour_id, photo_url",
    }).then((res) => {
      if (!res.ok || !res.data) return;
      setCatalogProducts(res.data);
      const m: Record<string, Set<string>> = {};
      res.data.forEach((p) => { if (p.vehicle_model_id && p.colour_id) (m[p.vehicle_model_id] ??= new Set()).add(p.colour_id); });
      setModelColours(m);
    });
  }, [wsId]);

  const modelPhotoFallback = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of catalogProducts) {
      if (p.vehicle_model_id && p.photo_url && !map.has(p.vehicle_model_id)) {
        map.set(p.vehicle_model_id, p.photo_url);
      }
    }
    return map;
  }, [catalogProducts]);

  const list = (models.data ?? []).filter((m) => m.active && (!cat || m.category_id === cat) && m.name.toLowerCase().includes(q.toLowerCase()));
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? "";

  function resolveDynamicPhoto(model: ModelExtra, variantId: string | null, colourId: string | null): string | null {
    return resolveCataloguePhoto(catalogProducts, model, variantId, colourId);
  }

  function pickDefaultColour(modelId: string, variantId: string | null): string | null {
    const ids = availableColourIdsForSelection(catalogProducts, modelId, variantId);
    if (!ids.length) return null;
    // Prefer a colour that already has an exact photo for this variant so opening the modal shows a photo immediately
    const withPhoto = ids.find((cid) =>
      catalogProducts.some(
        (p) =>
          p.vehicle_model_id === modelId &&
          (!variantId || p.vehicle_variant_id === variantId) &&
          p.colour_id === cid &&
          !!p.photo_url,
      ),
    );
    return withPhoto ?? ids[0] ?? null;
  }

  async function save(patch: Partial<ModelExtra>) {
    if (!open) return;
    const res = await updateTaxonomyRow("vehicle_models", open.id, patch);
    if (!res.ok) { toast.error(res.error?.message ?? "Failed to save"); return; }
    setOpen({ ...open, ...patch });
    qc.invalidateQueries({ queryKey: ["vehicle_models_full", wsId] });
    toast.success("Saved.");
  }

  async function upload(f: File | null) {
    if (!f || !wsId) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) return toast.error("Use PNG, JPG or WEBP.");
    if (f.size > 5 * 1024 * 1024) return toast.error("Photo must be under 5MB.");
    setUploading(true);
    try {
      const { path } = await uploadOptimizedProductPhoto({
        workspaceId: wsId,
        file: f,
        previousPath: open?.image_url,
      });
      await save({ image_url: path });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const cur = open;
  return (
    <div>
      <PageHeader
        title="Product Catalogue"
        subtitle={`${list.length} models`}
        actions={<Button asChild variant="outline" size="sm"><Link to="/c/$slug/products" params={{ slug }}><ArrowLeft className="h-4 w-4" /> Back</Link></Button>}
      />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search model" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">All categories</option>
            {categories.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        {list.length === 0 ? (
          <EmptyState icon={ImageIcon} title="No models" description="Add models in Settings › Product Setup." />
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {list.map((m, idx) => {
              const vs = variants.filter((v) => v.active && v.vehicle_model_id === m.id);
              const cs = colours.filter((c) => modelColours[m.id]?.has(c.id));
              const cardPhotoPath = m.image_url || modelPhotoFallback.get(m.id) || null;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    const initialVarId = vs[0]?.id ?? null;
                    setOpen(m);
                    setSelectedVariantId(initialVarId);
                    setSelectedColourId(pickDefaultColour(m.id, initialVarId));
                    setEditing(false);
                    setDesc(m.description ?? "");
                  }}
                  className="glass rounded-2xl overflow-hidden shadow-card hover:shadow-glow transition-shadow text-left"
                >
                  <div className="aspect-[4/3] bg-gradient-to-b from-slate-50 to-slate-100 p-2.5 flex items-center justify-center overflow-hidden">
                    <OptimizedProductImage
                      path={cardPhotoPath}
                      alt={m.name}
                      variant="medium"
                      priority={idx < 12 ? "high" : "low"}
                      className="h-full w-full flex items-center justify-center"
                      fallbackIconClassName="h-8 w-8 text-slate-400"
                    />
                  </div>
                  <div className="p-3 space-y-1">
                    <div className="text-xs text-muted-foreground">{catName(m.category_id)}</div>
                    <div className="font-medium text-sm">{m.name}</div>
                    <div className="text-xs text-muted-foreground">{vs.length} variant{vs.length === 1 ? "" : "s"}</div>
                    <div className="flex gap-1.5 flex-wrap pt-0.5">
                      {cs.slice(0, 8).map((c) => <span key={c.id} title={c.name} className="h-3.5 w-3.5 rounded-full ring-1 ring-black/25 dark:ring-white/45 shadow-xs" style={{ backgroundColor: c.hex ?? "transparent" }} />)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={!!cur} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {cur && (
            <>
              <DialogHeader><DialogTitle>{cur.name}</DialogTitle></DialogHeader>
              <div className="aspect-[4/3] bg-gradient-to-b from-slate-50 to-slate-100 rounded-xl overflow-hidden flex items-center justify-center p-3">
                {(() => {
                  const activePath = resolveDynamicPhoto(cur, selectedVariantId, selectedColourId);
                  return activePath ? (
                    <OptimizedProductImage
                      path={activePath}
                      alt={cur.name}
                      variant="medium"
                      priority="high"
                      className="h-full w-full flex items-center justify-center"
                      fallbackIconClassName="h-9 w-9 text-slate-400"
                      onPreviewClick={() => setPreviewTarget({ path: activePath, name: cur.name })}
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-slate-500 text-xs text-center px-4">
                      <ImageIcon className="h-9 w-9 opacity-60" />
                      <span>
                        {selectedColourId
                          ? "No image uploaded for this variant & colour"
                          : "No model image available"}
                      </span>
                    </div>
                  );
                })()}
              </div>
              {canManage && (
                <>
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => upload(e.target.files?.[0] ?? null)} />
                  <Button variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> {uploading ? "Uploading…" : cur.image_url ? "Replace photo" : "Upload photo"}</Button>
                </>
              )}
              <div className="text-xs text-muted-foreground">{catName(cur.category_id)}</div>
              {editing ? (
                <Textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Short description" />
              ) : (
                <p className="text-sm whitespace-pre-wrap">{cur.description || <span className="text-muted-foreground">No description.</span>}</p>
              )}
              {canManage && !editing && <Button variant="ghost" size="sm" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Edit description</Button>}
              <div>
                <div className="text-xs font-medium mb-1">Variants</div>
                <div className="flex flex-wrap gap-1">
                  {variants.filter((v) => v.active && v.vehicle_model_id === cur.id).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedVariantId(v.id);
                        const validCols = availableColourIdsForSelection(catalogProducts, cur.id, v.id);
                        if (!selectedColourId || !validCols.includes(selectedColourId)) {
                          setSelectedColourId(pickDefaultColour(cur.id, v.id));
                        }
                      }}
                      className={`text-xs px-2.5 py-0.5 rounded-full transition-colors ${
                        selectedVariantId === v.id
                          ? "bg-primary text-primary-foreground font-medium"
                          : "bg-secondary hover:bg-secondary/80"
                      }`}
                    >
                      {v.name}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium mb-1">Colours</div>
                <div className="flex flex-wrap gap-2">
                  {(() => {
                    const allowedIds = new Set(
                      availableColourIdsForSelection(catalogProducts, cur.id, selectedVariantId),
                    );
                    return colours
                      .filter((c) => allowedIds.has(c.id))
                      .map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedColourId(c.id)}
                          className={`rounded-full px-2 py-1 border transition-colors ${
                            selectedColourId === c.id
                              ? "border-primary bg-primary/10"
                              : "border-transparent hover:border-border"
                          }`}
                        >
                          <ColourSwatch hex={c.hex} name={c.name} />
                        </button>
                      ));
                  })()}
                </div>
              </div>
              {(usps.data ?? []).some((u) => u.vehicle_model_id === cur.id) && (
                <div>
                  <div className="text-xs font-medium mb-1">Selling points</div>
                  <ul className="text-sm list-disc pl-5 space-y-0.5">{(usps.data ?? []).filter((u) => u.vehicle_model_id === cur.id).map((u) => <li key={u.id}>{u.title}</li>)}</ul>
                </div>
              )}
              {editing && (
                <DialogFooter>
                  <Button variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
                  <Button onClick={async () => { await save({ description: desc.trim() || null }); setEditing(false); }}>Save</Button>
                </DialogFooter>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <ProductImageLightbox target={previewTarget} onClose={() => setPreviewTarget(null)} />
    </div>
  );
}
