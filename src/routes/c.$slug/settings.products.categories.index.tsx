import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bike, Plus, Pencil, Trash2, ArrowLeft, ChevronRight } from "lucide-react";
import {
  createTaxonomyRow,
  deleteCategoryCascade,
  formatTaxonomyDeleteError,
  unwrap,
  updateTaxonomyRow,
} from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { AccessGuard } from "@/components/app/AccessGuard";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextField } from "@/components/app/FormFields";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useVehicleCatalog, type CategoryRow } from "@/components/app/VehicleFields";
import { ConfirmDeleteButton } from "@/components/app/ConfirmDeleteButton";
import { ImportExportBar } from "@/components/app/ImportExportBar";
import { invalidateCategoryQueries } from "@/lib/product-categories";
import {
  downloadCategoriesTemplate,
  exportCategoriesWorkbook,
  importCategoriesWorkbook,
} from "@/lib/taxonomy-xlsx";

export const Route = createFileRoute("/c/$slug/settings/products/categories/")({
  head: () => ({ meta: [{ title: "Category — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="products.view">
      <CategoriesPage />
    </AccessGuard>
  ),
});

interface FormState {
  id?: string;
  name: string;
  code: string;
  active: boolean;
}

function normalizeCode(v: string) {
  return v.toUpperCase().replace(/\s+/g, "").trim();
}

function CategoriesPage() {
  const { slug } = Route.useParams();
  const { currentWorkspace, hasPermission, isAdmin } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();
  const canManage =
    hasPermission("products.manage") ||
    hasPermission("settings.product_categories.manage") ||
    isAdmin;
  const { categories, models, variants, isLoading } = useVehicleCatalog(wsId);

  const modelCountByCategory = useMemo(() => {
    const m = new Map<string, number>();
    models.forEach((x) => m.set(x.category_id, (m.get(x.category_id) ?? 0) + 1));
    return m;
  }, [models]);

  const variantCountByCategory = useMemo(() => {
    const modelToCat = new Map<string, string>();
    models.forEach((x) => modelToCat.set(x.id, x.category_id));
    const m = new Map<string, number>();
    variants.forEach((v) => {
      const catId = modelToCat.get(v.vehicle_model_id);
      if (catId) m.set(catId, (m.get(catId) ?? 0) + 1);
    });
    return m;
  }, [models, variants]);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>({ name: "", code: "", active: true });

  function openNew() { setForm({ name: "", code: "", active: true }); setOpen(true); }
  function openEdit(t: CategoryRow) { setForm({ id: t.id, name: t.name, code: t.code, active: t.active }); setOpen(true); }

  const save = useMutation({
    mutationFn: async () => {
      const name = form.name.trim();
      const code = normalizeCode(form.code);
      if (!name) throw new Error("Name is required");
      if (!code) throw new Error("Code is required");
      const payload = { workspace_id: wsId, name, code, active: form.active };
      if (form.id) {
        unwrap(await updateTaxonomyRow("categories", form.id, payload));
      } else {
        unwrap(await createTaxonomyRow("categories", payload));
      }
    },
    onSuccess: () => {
      invalidateCategoryQueries(qc, wsId);
      setOpen(false);
      toast.success("Saved");
    },
    onError: (e) => {
      const msg = e instanceof Error ? e.message : "Failed";
      toast.error(/duplicate|unique/i.test(msg) ? "That code is already used in this workspace" : msg);
    },
  });

  const del = useMutation({
    mutationFn: async (cat: CategoryRow) => {
      if (!wsId) throw new Error("Workspace is still loading. Try again in a moment.");
      const res = await deleteCategoryCascade(wsId, cat.id);
      return { name: cat.name, ...res };
    },
    onSuccess: ({ name, deletedModels, deletedVariants }) => {
      invalidateCategoryQueries(qc, wsId);
      qc.invalidateQueries({ queryKey: ["vehicle_models", wsId] });
      qc.invalidateQueries({ queryKey: ["vehicle_variants", wsId] });
      const extra: string[] = [];
      if (deletedModels > 0) extra.push(`${deletedModels} model${deletedModels === 1 ? "" : "s"}`);
      if (deletedVariants > 0) extra.push(`${deletedVariants} variant${deletedVariants === 1 ? "" : "s"}`);
      toast.success(extra.length > 0 ? `Deleted "${name}" (${extra.join(", ")})` : `Deleted "${name}"`);
    },
    onError: (e) => toast.error(formatTaxonomyDeleteError(e, "category")),
  });

  return (
    <div>
      <PageHeader
        title="Category"
        subtitle="Categories, models & variants"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/c/$slug/settings/products" params={{ slug }}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Link>
            </Button>
            {canManage && (
              <ImportExportBar
                entity="categories"
                disabled={!wsId}
                onTemplate={() => downloadCategoriesTemplate()}
                onExport={() => {
                  if (categories.length === 0) { toast.error("Nothing to export"); return; }
                  exportCategoriesWorkbook(categories, models, variants);
                }}
                onImport={async (file) => {
                  const res = await importCategoriesWorkbook(file, wsId!, {
                    categories, models, variants,
                  });
                  invalidateCategoryQueries(qc, wsId);
                  qc.invalidateQueries({ queryKey: ["vehicle_models", wsId] });
                  qc.invalidateQueries({ queryKey: ["vehicle_variants", wsId] });
                  return res;
                }}
              />
            )}
            {canManage && (
              <Button onClick={openNew} className="bg-gradient-primary text-white shadow-glow">
                <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Add category</span>
              </Button>
            )}
          </div>
        }
      />
      <div className="p-4 sm:p-6">
        {isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : categories.length === 0 ? (
          <EmptyState
            icon={Bike}
            title="No categories yet"
            description={canManage ? "Add a category like Scooter, Motorcycle or Electric, then models and variants inside it." : undefined}
            action={canManage ? <Button onClick={openNew} className="bg-gradient-primary text-white"><Plus className="h-4 w-4" /> Add category</Button> : undefined}
          />
        ) : (
          <div className="space-y-3">
            {categories.map((t) => {
              const count = modelCountByCategory.get(t.id) ?? 0;
              const vCount = variantCountByCategory.get(t.id) ?? 0;
              return (
                <div key={t.id} className="glass rounded-2xl shadow-card overflow-hidden">
                  <div className="flex items-center gap-3 p-4">
                    <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <Bike className="h-4 w-4" />
                    </div>
                    <Link
                      to="/c/$slug/settings/products/categories/$categoryId"
                      params={{ slug, categoryId: t.id }}
                      className="flex-1 min-w-0"
                    >
                      <div className="font-medium truncate flex items-center gap-2">
                        <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-secondary/60 text-muted-foreground shrink-0">{t.code}</span>
                        <span className="truncate">{t.name}</span>
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {count} model{count === 1 ? "" : "s"}{!t.active ? " · Inactive" : ""}
                      </div>
                    </Link>
                    {canManage && (
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(t)}><Pencil className="h-4 w-4" /></Button>
                        <ConfirmDeleteButton
                          title="Delete category"
                          disabled={del.isPending}
                          description={
                            count > 0 ? (
                              <>
                                Delete category <span className="font-medium">{t.name}</span> along with its{" "}
                                <span className="font-medium">{count} model{count === 1 ? "" : "s"}</span>
                                {vCount > 0 ? (
                                  <>
                                    {" "}and <span className="font-medium">{vCount} variant{vCount === 1 ? "" : "s"}</span>
                                  </>
                                ) : null}
                                ? Blocked if any products or sales allocations still reference them.
                              </>
                            ) : (
                              <>Delete category <span className="font-medium">{t.name}</span>? Blocked if products still reference it.</>
                            )
                          }
                          onConfirm={() => del.mutate(t)}
                        />
                      </div>
                    )}
                    <Link
                      to="/c/$slug/settings/products/categories/$categoryId"
                      params={{ slug, categoryId: t.id }}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit category" : "New category"}</DialogTitle>
            <DialogDescription>Top-level group like Scooter, Motorcycle or Electric. Code is used in Excel import/export.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3">
            <TextField label="Name *" value={form.name} onChange={(v) => setForm((s) => ({ ...s, name: v }))} required />
            <TextField
              label="Code *"
              value={form.code}
              onChange={(v) => setForm((s) => ({ ...s, code: normalizeCode(v) }))}
              required
              maxLength={16}
              placeholder="e.g. SCT, MC, EV"
            />
            <div className="flex items-center justify-between">
              <Label>Active</Label>
              <Switch checked={form.active} onCheckedChange={(v) => setForm((s) => ({ ...s, active: v }))} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={save.isPending} className="bg-gradient-primary text-white">
                {save.isPending ? "…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
