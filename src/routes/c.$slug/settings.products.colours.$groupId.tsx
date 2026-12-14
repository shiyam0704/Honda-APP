import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Palette, Plus, Pencil, Trash2, ArrowLeft } from "lucide-react";
import {
  createTaxonomyRow,
  deleteColourSafe,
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
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useVehicleCatalog, ColourSwatch, type ColourRow } from "@/components/app/VehicleFields";
import { ConfirmDeleteButton } from "@/components/app/ConfirmDeleteButton";

export const Route = createFileRoute("/c/$slug/settings/products/colours/$groupId")({
  head: () => ({ meta: [{ title: "Colour Group — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="products.view">
      <ColourGroupDetail />
    </AccessGuard>
  ),
});

interface FormState {
  id?: string;
  name: string;
  hex: string;
  active: boolean;
}

function ColourGroupDetail() {
  const { slug, groupId } = Route.useParams();
  const { currentWorkspace, hasPermission, isAdmin } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();
  const canManage = hasPermission("products.manage") || isAdmin;
  const { colourGroups, colours, isLoading } = useVehicleCatalog(wsId);

  const currentGroup = colourGroups.find((g) => g.id === groupId);
  const groupColours = useMemo(() => colours.filter((c) => c.colour_group_id === groupId), [colours, groupId]);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>({ name: "", hex: "#000000", active: true });

  function openNew() { setForm({ name: "", hex: "#000000", active: true }); setOpen(true); }
  function openEdit(c: ColourRow) { setForm({ id: c.id, name: c.name, hex: c.hex ?? "#000000", active: c.active }); setOpen(true); }

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        workspace_id: wsId,
        colour_group_id: groupId,
        name: form.name.trim(),
        hex: form.hex || null,
        active: form.active,
      };
      if (form.id) {
        unwrap(await updateTaxonomyRow("colours", form.id, payload));
      } else {
        unwrap(await createTaxonomyRow("colours", payload));
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["colours", wsId] });
      setOpen(false);
      toast.success("Saved");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const del = useMutation({
    mutationFn: async (colour: ColourRow) => {
      if (!wsId) throw new Error("Workspace is still loading. Try again in a moment.");
      await deleteColourSafe(wsId, colour.id);
      return colour.name;
    },
    onSuccess: (name) => {
      qc.invalidateQueries({ queryKey: ["colours", wsId] });
      toast.success(`Deleted "${name}"`);
    },
    onError: (e) => toast.error(formatTaxonomyDeleteError(e, "colour")),
  });

  return (
    <div>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-primary" /> {currentGroup?.name ?? "Colour Group"}
          </span>
        }
        subtitle="Colours in this group"
        actions={
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/c/$slug/settings/products/colours" params={{ slug }}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Link>
            </Button>
            {canManage && (
              <Button onClick={openNew} className="bg-gradient-primary text-white shadow-glow">
                <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Add colour</span>
              </Button>
            )}
          </div>
        }
      />
      <div className="p-4 sm:p-6">
        {isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : groupColours.length === 0 ? (
          <EmptyState
            icon={Palette}
            title="No colours yet"
            description={canManage ? "Add colours like Black H or Metallic Grey to this group." : undefined}
            action={canManage ? <Button onClick={openNew} className="bg-gradient-primary text-white"><Plus className="h-4 w-4" /> Add colour</Button> : undefined}
          />
        ) : (
          <div className="glass rounded-2xl shadow-card overflow-hidden">
            <ul>
              {groupColours.map((c) => (
                <li key={c.id} className="flex items-center gap-3 p-4 border-b border-glass-border/40 last:border-0">
                  <ColourSwatch hex={c.hex} name={null} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{c.name}</div>
                    <div className="text-xs text-muted-foreground truncate">{c.hex ?? "—"}{!c.active ? " · Inactive" : ""}</div>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(c)}><Pencil className="h-4 w-4" /></Button>
                      <ConfirmDeleteButton
                        title="Delete colour"
                        disabled={del.isPending}
                        description={<>Delete colour <span className="font-medium">{c.name}</span>? Blocked if products still reference it.</>}
                        onConfirm={() => del.mutate(c)}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit colour" : "New colour"}</DialogTitle>
            <DialogDescription>Reusable across all products in this group.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3">
            <TextField label="Name" value={form.name} onChange={(v) => setForm((s) => ({ ...s, name: v }))} required />
            <div className="space-y-1.5">
              <Label>Hex</Label>
              <div className="flex items-center gap-2">
                <Input type="color" value={form.hex} onChange={(e) => setForm((s) => ({ ...s, hex: e.target.value }))} className="h-9 w-14 p-1" />
                <Input value={form.hex} onChange={(e) => setForm((s) => ({ ...s, hex: e.target.value }))} placeholder="#000000" />
              </div>
            </div>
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
