import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MapPin, Plus, Pencil } from "lucide-react";
import {
  countRows,
  createOperationalLocation,
  deleteOperationalLocation,
  unwrap,
  updateOperationalLocation,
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
import { ConfirmDeleteButton } from "@/components/app/ConfirmDeleteButton";
import { useOperationalLocations, type OperationalLocationRow } from "@/lib/operational-locations";

export const Route = createFileRoute("/c/$slug/settings/operational-locations")({
  head: () => ({ meta: [{ title: "Operational Locations — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="locations.view">
      <OperationalLocationsPage />
    </AccessGuard>
  ),
});

type FormState = { id?: string; name: string; active: boolean; sort_order: number };

function OperationalLocationsPage() {
  const { currentWorkspace, hasPermission, isAdmin } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();
  const canManage = hasPermission("locations.manage") || isAdmin;

  const rows = useOperationalLocations(wsId);
  const list = rows.data ?? [];

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>({ name: "", active: true, sort_order: 0 });

  function openNew() {
    const next = list.length ? Math.max(...list.map((r) => r.sort_order)) + 1 : 1;
    setForm({ name: "", active: true, sort_order: next });
    setOpen(true);
  }
  function openEdit(row: OperationalLocationRow) {
    setForm({ id: row.id, name: row.name, active: row.active, sort_order: row.sort_order });
    setOpen(true);
  }

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["operational-locations", wsId] });
  };

  const save = useMutation({
    mutationFn: async () => {
      const name = form.name.trim();
      if (!name) throw new Error("Enter a name");
      const payload = { workspace_id: wsId, name, active: form.active, sort_order: form.sort_order };
      const res = form.id
        ? await updateOperationalLocation(form.id, payload)
        : await createOperationalLocation(payload);
      if (!res.ok) {
        if (res.error?.code === "23505") throw new Error("That operational location already exists.");
        throw new Error(res.error?.message ?? "Failed");
      }
    },
    onSuccess: () => {
      invalidate();
      setOpen(false);
      toast.success("Saved");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const del = useMutation({
    mutationFn: async (row: OperationalLocationRow) => {
      const count = unwrap(
        await countRows({
          table: "vehicle_units",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "eq", column: "inventory_location", value: row.name },
          ],
        }),
      );
      if ((count ?? 0) > 0) {
        throw new Error(`${count} vehicle${count === 1 ? " is" : "s are"} still at "${row.name}". Switch it off instead of deleting.`);
      }
      unwrap(await deleteOperationalLocation(row.id));
    },
    onSuccess: () => {
      invalidate();
      toast.success("Deleted");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to delete"),
  });

  return (
    <div>
      <PageHeader
        title="Operational Locations"
        subtitle="Spots a vehicle can sit at within a branch"
        actions={canManage && (
          <Button onClick={openNew} className="bg-gradient-primary text-white shadow-glow">
            <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Add</span>
          </Button>
        )}
      />
      <div className="p-4 sm:p-6">
        {rows.isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title="No operational locations yet"
            description={canManage ? "Add spots like Showroom Display or Demo Van." : undefined}
            action={canManage ? <Button onClick={openNew} className="bg-gradient-primary text-white"><Plus className="h-4 w-4" /> Add</Button> : undefined}
          />
        ) : (
          <div className="glass rounded-2xl shadow-card overflow-hidden">
            <ul>
              {list.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-4 py-3 border-b border-glass-border/40 last:border-0">
                  <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{r.name}</div>
                    <div className="text-xs text-muted-foreground">{r.active ? "Active" : "Inactive"}</div>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(r)}><Pencil className="h-4 w-4" /></Button>
                      <ConfirmDeleteButton
                        title="Delete operational location"
                        description={<>Delete <span className="font-medium">{r.name}</span>?</>}
                        onConfirm={() => del.mutate(r)}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          "Default (same location)" is always available on a vehicle and means no special spot.
        </p>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit" : "New"} operational location</DialogTitle>
            <DialogDescription>Shown in the list staff pick from on a vehicle.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3">
            <TextField label="Name" value={form.name} onChange={(v) => setForm((s) => ({ ...s, name: v }))} required maxLength={60} placeholder="e.g. Showroom Display" />
            <div className="flex items-center justify-between">
              <Label htmlFor="op-active">Active</Label>
              <Switch id="op-active" checked={form.active} onCheckedChange={(v) => setForm((s) => ({ ...s, active: v }))} />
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
