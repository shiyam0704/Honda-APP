import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, ChevronDown, ChevronRight, ArrowLeft, Bike } from "lucide-react";
import {
  createTaxonomyRow,
  deleteVehicleModelCascade,
  deleteVehicleVariantSafe,
  formatTaxonomyDeleteError,
  selectOne,
  unwrap,
  updateById,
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
import { useVehicleCatalog, type VehicleModelRow, type VehicleVariantRow } from "@/components/app/VehicleFields";
import { ConfirmDeleteButton } from "@/components/app/ConfirmDeleteButton";

export const Route = createFileRoute("/c/$slug/settings/products/categories/$categoryId")({
  head: () => ({ meta: [{ title: "Models & Variants — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="products.view">
      <CategoryDetailPage />
    </AccessGuard>
  ),
});

type Kind = "model" | "variant";

interface FormState {
  id?: string;
  kind: Kind;
  parentId: string; // model: category_id; variant: model_id
  name: string;
  active: boolean;
}

function emptyForm(kind: Kind, parentId: string): FormState {
  return { kind, parentId, name: "", active: true };
}

function CategoryDetailPage() {
  const { slug, categoryId } = Route.useParams();
  const { currentWorkspace, hasPermission, isAdmin } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();
  const canManage = hasPermission("products.manage") || isAdmin;
  const { categories, models, variants, isLoading } = useVehicleCatalog(wsId);

  const currentCategory = categories.find((t) => t.id === categoryId);
  const categoryModels = useMemo(() => models.filter((m) => m.category_id === categoryId), [models, categoryId]);
  const variantsByModel = useMemo(() => {
    const m = new Map<string, VehicleVariantRow[]>();
    variants.forEach((v) => {
      const arr = m.get(v.vehicle_model_id) ?? [];
      arr.push(v);
      m.set(v.vehicle_model_id, arr);
    });
    return m;
  }, [variants]);

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm("model", categoryId));

  function toggle(id: string) {
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  function openNewModel() { setForm(emptyForm("model", categoryId)); setOpen(true); }
  function openNewVariant(modelId: string) {
    setExpanded((s) => new Set(s).add(modelId));
    setForm(emptyForm("variant", modelId));
    setOpen(true);
  }
  function openEditModel(m: VehicleModelRow) {
    setForm({ id: m.id, kind: "model", parentId: m.category_id, name: m.name, active: m.active });
    setOpen(true);
  }
  function openEditVariant(v: VehicleVariantRow) {
    setForm({ id: v.id, kind: "variant", parentId: v.vehicle_model_id, name: v.name, active: v.active });
    setOpen(true);
  }

  const save = useMutation({
    mutationFn: async () => {
      const table = form.kind === "model" ? "vehicle_models" : "vehicle_variants";
      const name = form.name.trim();

      if (!wsId) throw new Error("Workspace is still loading. Try again in a moment.");
      if (!name) throw new Error("Enter a name before saving.");
      if (!form.parentId) throw new Error(form.kind === "model" ? "Category is missing." : "Model is missing.");

      if (!form.id && form.kind === "variant") {
        const existing = unwrap(
          await selectOne<{ id: string }>({
            table: "vehicle_variants",
            columns: "id",
            filters: [
              { op: "eq", column: "workspace_id", value: wsId },
              { op: "eq", column: "vehicle_model_id", value: form.parentId },
              { op: "ilike", column: "name", value: name },
            ],
          }),
        );
        if (existing) return { kind: form.kind, parentId: form.parentId, alreadyExists: true };
      }

      const payload: Record<string, unknown> = { workspace_id: wsId, name, active: form.active };
      if (form.kind === "model") payload.category_id = form.parentId;
      if (form.kind === "variant") payload.vehicle_model_id = form.parentId;
      if (form.id) {
        unwrap(await updateById({ table, id: form.id, patch: payload, returning: "id" }));
      } else {
        unwrap(await createTaxonomyRow(table, payload, "id"));
      }
      return { kind: form.kind, parentId: form.parentId, alreadyExists: false };
    },
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["vehicle_models", wsId] });
      qc.invalidateQueries({ queryKey: ["vehicle_variants", wsId] });
      if (result.kind === "variant") {
        setExpanded((s) => new Set(s).add(result.parentId));
      }
      setOpen(false);
      toast.success(result.alreadyExists ? "Variant already exists" : "Saved");
    },
    onError: (e) => {
      const message = e instanceof Error ? e.message : "Unable to save. Check your connection and try again.";
      toast.error(message === "Failed to fetch" ? "Unable to reach the backend. Check your connection and try again." : message);
    },
  });

  const del = useMutation({
    mutationFn: async ({ kind, id, name }: { kind: Kind; id: string; name: string }) => {
      if (!wsId) throw new Error("Workspace is still loading. Try again in a moment.");
      if (kind === "model") {
        const res = await deleteVehicleModelCascade(wsId, id);
        return { kind, name, deletedVariants: res.deletedVariants };
      }
      await deleteVehicleVariantSafe(wsId, id);
      return { kind, name, deletedVariants: 0 };
    },
    onSuccess: ({ kind, name, deletedVariants }) => {
      qc.invalidateQueries({ queryKey: ["vehicle_models", wsId] });
      qc.invalidateQueries({ queryKey: ["vehicle_variants", wsId] });
      if (kind === "model" && deletedVariants > 0) {
        toast.success(`Deleted "${name}" (${deletedVariants} variant${deletedVariants === 1 ? "" : "s"})`);
      } else {
        toast.success(`Deleted "${name}"`);
      }
    },
    onError: (e, vars) => toast.error(formatTaxonomyDeleteError(e, vars.kind)),
  });

  return (
    <div>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Bike className="h-5 w-5 text-primary" />
            {currentCategory ? (
              <>
                <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-secondary/60 text-muted-foreground">{currentCategory.code}</span>
                <span>{currentCategory.name}</span>
              </>
            ) : (
              "Category"
            )}
          </span>
        }
        subtitle="Models and their variants"
        actions={
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/c/$slug/settings/products/categories" params={{ slug }}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Link>
            </Button>
            {canManage && (
              <Button onClick={openNewModel} className="bg-gradient-primary text-white shadow-glow">
                <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Add model</span>
              </Button>
            )}
          </div>
        }
      />
      <div className="p-4 sm:p-6">
        {isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : categoryModels.length === 0 ? (
          <EmptyState
            icon={Bike}
            title="No models yet"
            description={canManage ? "Add a model, then add variants inside it." : undefined}
            action={canManage ? <Button onClick={openNewModel} className="bg-gradient-primary text-white"><Plus className="h-4 w-4" /> Add model</Button> : undefined}
          />
        ) : (
          <div className="space-y-3">
            {categoryModels.map((m) => {
              const mVariants = variantsByModel.get(m.id) ?? [];
              const isOpen = expanded.has(m.id);
              return (
                <div key={m.id} className="glass rounded-2xl shadow-card overflow-hidden">
                  <div className="flex items-center gap-3 p-4">
                    <button type="button" onClick={() => toggle(m.id)} className="text-muted-foreground hover:text-foreground">
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{m.name}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {mVariants.length} variant{mVariants.length === 1 ? "" : "s"}{!m.active ? " · Inactive" : ""}
                      </div>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-1">
                        <Button variant="outline" size="sm" onClick={() => openNewVariant(m.id)}>
                          <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Variant</span>
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEditModel(m)}><Pencil className="h-4 w-4" /></Button>
                        <ConfirmDeleteButton
                          title="Delete model"
                          disabled={del.isPending}
                          description={
                            mVariants.length > 0 ? (
                              <>
                                Delete model <span className="font-medium">{m.name}</span> along with its{" "}
                                <span className="font-medium">{mVariants.length} variant{mVariants.length === 1 ? "" : "s"}</span>? Blocked if any products or sales allocations still reference them.
                              </>
                            ) : (
                              <>Delete model <span className="font-medium">{m.name}</span>? Blocked if products still reference it.</>
                            )
                          }
                          onConfirm={() => del.mutate({ kind: "model", id: m.id, name: m.name })}
                        />
                      </div>
                    )}
                  </div>
                  {isOpen && (
                    <div className="border-t border-glass-border/60 bg-background/30">
                      {mVariants.length === 0 ? (
                        <div className="px-14 py-3 text-xs text-muted-foreground">No variants yet.</div>
                      ) : (
                        <ul>
                          {mVariants.map((v) => (
                            <li key={v.id} className="flex items-center gap-3 pl-14 pr-4 py-3 border-b border-glass-border/40 last:border-0">
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-medium truncate">{v.name}</div>
                                <div className="text-xs text-muted-foreground truncate">{!v.active ? "Inactive" : "—"}</div>
                              </div>
                              {canManage && (
                                <div className="flex items-center gap-1">
                                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEditVariant(v)}><Pencil className="h-4 w-4" /></Button>
                                  <ConfirmDeleteButton
                                    title="Delete variant"
                                    disabled={del.isPending}
                                    description={<>Delete variant <span className="font-medium">{v.name}</span>? Blocked if products still reference it.</>}
                                    onConfirm={() => del.mutate({ kind: "variant", id: v.id, name: v.name })}
                                  />
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit" : "New"} {form.kind === "model" ? "model" : "variant"}</DialogTitle>
            <DialogDescription>
              {form.kind === "model" ? "A model belongs to this category." : "A variant belongs to a model."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3">
            <TextField label="Name" value={form.name} onChange={(v) => setForm((s) => ({ ...s, name: v }))} required />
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
