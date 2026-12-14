import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Palette, Plus, Pencil, Trash2, ArrowLeft, ChevronRight } from "lucide-react";
import {
  createTaxonomyRow,
  deleteColourGroupCascade,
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
import { useVehicleCatalog, type ColourGroupRow } from "@/components/app/VehicleFields";
import { ConfirmDeleteButton } from "@/components/app/ConfirmDeleteButton";
import { ImportExportBar } from "@/components/app/ImportExportBar";
import {
  downloadColoursTemplate,
  exportColoursWorkbook,
  importColoursWorkbook,
} from "@/lib/taxonomy-xlsx";

export const Route = createFileRoute("/c/$slug/settings/products/colours/")({
  head: () => ({ meta: [{ title: "Colours — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="products.view">
      <ColourGroupsPage />
    </AccessGuard>
  ),
});

interface FormState {
  id?: string;
  name: string;
  active: boolean;
}

function ColourGroupsPage() {
  const { slug } = Route.useParams();
  const { currentWorkspace, hasPermission, isAdmin } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();
  const canManage = hasPermission("products.manage") || isAdmin;
  const { colourGroups, colours, isLoading } = useVehicleCatalog(wsId);

  const colourCountByGroup = useMemo(() => {
    const m = new Map<string, number>();
    colours.forEach((c) => m.set(c.colour_group_id, (m.get(c.colour_group_id) ?? 0) + 1));
    return m;
  }, [colours]);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>({ name: "", active: true });

  function openNew() { setForm({ name: "", active: true }); setOpen(true); }
  function openEdit(g: ColourGroupRow) { setForm({ id: g.id, name: g.name, active: g.active }); setOpen(true); }

  const save = useMutation({
    mutationFn: async () => {
      const payload = { workspace_id: wsId, name: form.name.trim(), active: form.active };
      if (form.id) {
        unwrap(await updateTaxonomyRow("colour_groups", form.id, payload));
      } else {
        unwrap(await createTaxonomyRow("colour_groups", payload));
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["colour_groups", wsId] });
      setOpen(false);
      toast.success("Saved");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const del = useMutation({
    mutationFn: async (group: ColourGroupRow) => {
      if (!wsId) throw new Error("Workspace is still loading. Try again in a moment.");
      const res = await deleteColourGroupCascade(wsId, group.id);
      return { name: group.name, ...res };
    },
    onSuccess: ({ name, deletedColours }) => {
      qc.invalidateQueries({ queryKey: ["colour_groups", wsId] });
      qc.invalidateQueries({ queryKey: ["colours", wsId] });
      toast.success(
        deletedColours > 0
          ? `Deleted "${name}" (${deletedColours} colour${deletedColours === 1 ? "" : "s"})`
          : `Deleted "${name}"`,
      );
    },
    onError: (e) => toast.error(formatTaxonomyDeleteError(e, "colour group")),
  });

  return (
    <div>
      <PageHeader
        title="Colours"
        subtitle="Colour groups & colours"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/c/$slug/settings/products" params={{ slug }}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Link>
            </Button>
            {canManage && (
              <ImportExportBar
                entity="colours"
                disabled={!wsId}
                onTemplate={() => downloadColoursTemplate()}
                onExport={() => {
                  if (colourGroups.length === 0) { toast.error("Nothing to export"); return; }
                  exportColoursWorkbook(colourGroups, colours);
                }}
                onImport={async (file) => {
                  const res = await importColoursWorkbook(file, wsId!, {
                    groups: colourGroups, colours,
                  });
                  qc.invalidateQueries({ queryKey: ["colour_groups", wsId] });
                  qc.invalidateQueries({ queryKey: ["colours", wsId] });
                  return res;
                }}
              />
            )}
            {canManage && (
              <Button onClick={openNew} className="bg-gradient-primary text-white shadow-glow">
                <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Add group</span>
              </Button>
            )}
          </div>
        }
      />
      <div className="p-4 sm:p-6">
        {isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : colourGroups.length === 0 ? (
          <EmptyState
            icon={Palette}
            title="No colour groups yet"
            description={canManage ? "Create a group like Black Group, White Group or Red Group, then add colours inside it." : undefined}
            action={canManage ? <Button onClick={openNew} className="bg-gradient-primary text-white"><Plus className="h-4 w-4" /> Add group</Button> : undefined}
          />
        ) : (
          <div className="space-y-3">
            {colourGroups.map((g) => {
              const count = colourCountByGroup.get(g.id) ?? 0;
              return (
                <div key={g.id} className="glass rounded-2xl shadow-card overflow-hidden">
                  <div className="flex items-center gap-3 p-4">
                    <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <Palette className="h-4 w-4" />
                    </div>
                    <Link
                      to="/c/$slug/settings/products/colours/$groupId"
                      params={{ slug, groupId: g.id }}
                      className="flex-1 min-w-0"
                    >
                      <div className="font-medium truncate">{g.name}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {count} colour{count === 1 ? "" : "s"}{!g.active ? " · Inactive" : ""}
                      </div>
                    </Link>
                    {canManage && (
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(g)}><Pencil className="h-4 w-4" /></Button>
                        <ConfirmDeleteButton
                          title="Delete colour group"
                          disabled={del.isPending}
                          description={
                            count > 0 ? (
                              <>
                                Delete group <span className="font-medium">{g.name}</span> along with its{" "}
                                <span className="font-medium">{count} colour{count === 1 ? "" : "s"}</span>? Blocked if any products or sales allocations still reference them.
                              </>
                            ) : (
                              <>Delete group <span className="font-medium">{g.name}</span>? Blocked if products still reference it.</>
                            )
                          }
                          onConfirm={() => del.mutate(g)}
                        />
                      </div>
                    )}
                    <Link
                      to="/c/$slug/settings/products/colours/$groupId"
                      params={{ slug, groupId: g.id }}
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
            <DialogTitle>{form.id ? "Edit colour group" : "New colour group"}</DialogTitle>
            <DialogDescription>Group like Black Group, White Group or Red Group.</DialogDescription>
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
