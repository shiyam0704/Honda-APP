import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MapPin, Plus, Pencil, Trash2, ChevronDown, ChevronRight, Store, Building2 } from "lucide-react";
import {
  createLocation,
  deleteLocation,
  listLocations,
  unwrap,
  updateLocation,
  type DbError,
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

export const Route = createFileRoute("/c/$slug/settings/locations")({
  head: () => ({ meta: [{ title: "Locations — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="locations.view">
      <LocationsPage />
    </AccessGuard>
  ),
});

interface LocRow {
  id: string;
  workspace_id: string;
  name: string;
  code: string | null;
  address: string | null;
  phone: string | null;
  active: boolean;
  kind: "dealer" | "branch";
  parent_id: string | null;
}

type FormState = {
  id?: string;
  kind: "dealer" | "branch";
  parent_id: string | null;
  name: string;
  code: string;
  address: string;
  phone: string;
  active: boolean;
};

function emptyForm(kind: "dealer" | "branch", parent_id: string | null = null): FormState {
  return { kind, parent_id, name: "", code: "", address: "", phone: "", active: true };
}

function LocationsPage() {
  const { currentWorkspace, hasPermission, isAdmin } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();
  const canManage = hasPermission("locations.manage") || isAdmin;

  const rows = useQuery({
    queryKey: ["locations-tree", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      return unwrap(
        await listLocations<LocRow>(wsId!, {
          columns: "id, workspace_id, name, code, address, phone, active, kind, parent_id",
        }),
      );
    },
  });

  const dealers = useMemo(() => (rows.data ?? []).filter((l) => l.kind === "dealer"), [rows.data]);
  const branchesByDealer = useMemo(() => {
    const m = new Map<string, LocRow[]>();
    (rows.data ?? []).filter((l) => l.kind === "branch" && l.parent_id).forEach((b) => {
      const arr = m.get(b.parent_id!) ?? [];
      arr.push(b);
      m.set(b.parent_id!, arr);
    });
    return m;
  }, [rows.data]);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm("dealer"));
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  function toggle(id: string) {
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  function openNewDealer() { setForm(emptyForm("dealer")); setOpen(true); }
  function openNewBranch(dealerId: string) {
    setExpanded((s) => new Set(s).add(dealerId));
    setForm(emptyForm("branch", dealerId));
    setOpen(true);
  }
  function openEdit(row: LocRow) {
    setForm({
      id: row.id, kind: row.kind, parent_id: row.parent_id,
      name: row.name, code: row.code ?? "", address: row.address ?? "", phone: row.phone ?? "", active: row.active,
    });
    setOpen(true);
  }

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        workspace_id: wsId,
        kind: form.kind,
        parent_id: form.kind === "branch" ? form.parent_id : null,
        name: form.name,
        code: form.code.trim().toUpperCase(),
        address: form.address || null,
        phone: form.phone || null,
        active: form.active,
      };
      const fail = (error: DbError | null) => {
        if (error?.code === "23505" && String(error?.message ?? "").includes("locations_workspace_code_unique")) {
          throw new Error("This location code is already used. Choose a different one.");
        }
        throw new Error(error?.message ?? "Failed");
      };
      const res = form.id
        ? await updateLocation(form.id, payload)
        : await createLocation(payload);
      if (!res.ok) fail(res.error);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["locations-tree", wsId] });
      qc.invalidateQueries({ queryKey: ["locations-hierarchy", wsId] });
      qc.invalidateQueries({ queryKey: ["dashboard-counts", wsId] });
      setOpen(false);
      toast.success("Saved");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      unwrap(await deleteLocation(id));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["locations-tree", wsId] });
      qc.invalidateQueries({ queryKey: ["locations-hierarchy", wsId] });
      qc.invalidateQueries({ queryKey: ["dashboard-counts", wsId] });
      toast.success("Deleted");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to delete"),
  });

  return (
    <div>
      <PageHeader
        title="Locations"
        subtitle="Dealers and their branches"
        actions={canManage && (
          <Button onClick={openNewDealer} className="bg-gradient-primary text-white shadow-glow">
            <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Add dealer</span>
          </Button>
        )}
      />
      <div className="p-4 sm:p-6">
        {rows.isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : dealers.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title="No dealers yet"
            description={canManage ? "Add your first dealer, then add branches under it." : undefined}
            action={canManage ? <Button onClick={openNewDealer} className="bg-gradient-primary text-white"><Plus className="h-4 w-4" /> Add dealer</Button> : undefined}
          />
        ) : (
          <div className="space-y-3">
            {dealers.map((d) => {
              const branches = branchesByDealer.get(d.id) ?? [];
              const isOpen = expanded.has(d.id);
              return (
                <div key={d.id} className="glass rounded-2xl shadow-card overflow-hidden">
                  <div className="flex items-center gap-3 p-4">
                    <button type="button" onClick={() => toggle(d.id)} className="text-muted-foreground hover:text-foreground">
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                    <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <Store className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate flex items-center gap-2">
                        <span className="truncate">{d.name}</span>
                        {d.code && <span className="shrink-0 rounded-md bg-primary/10 text-primary text-[11px] font-semibold px-1.5 py-0.5 tracking-wide">{d.code}</span>}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {branches.length} branch{branches.length === 1 ? "" : "es"}
                        {d.address ? ` · ${d.address}` : ""}
                        {!d.active ? " · Inactive" : ""}
                      </div>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-1">
                        <Button variant="outline" size="sm" onClick={() => openNewBranch(d.id)}>
                          <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Branch</span>
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(d)}><Pencil className="h-4 w-4" /></Button>
                        <ConfirmDeleteButton title="Delete dealer" description={<>Delete dealer <span className="font-medium">{d.name}</span>? This is blocked if branches remain.</>} onConfirm={() => del.mutate(d.id)} />
                      </div>
                    )}
                  </div>
                  {isOpen && (
                    <div className="border-t border-glass-border/60 bg-background/30">
                      {branches.length === 0 ? (
                        <div className="px-14 py-3 text-xs text-muted-foreground">No branches yet.</div>
                      ) : (
                        <ul>
                          {branches.map((b) => (
                            <li key={b.id} className="flex items-center gap-3 pl-14 pr-4 py-3 border-b border-glass-border/40 last:border-0">
                              <div className="h-8 w-8 rounded-lg bg-secondary/40 text-foreground/70 flex items-center justify-center shrink-0">
                                <Building2 className="h-4 w-4" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-medium truncate flex items-center gap-2">
                                  <span className="truncate">{b.name}</span>
                                  {b.code && <span className="shrink-0 rounded-md bg-secondary/60 text-foreground/80 text-[11px] font-semibold px-1.5 py-0.5 tracking-wide">{b.code}</span>}
                                </div>
                                <div className="text-xs text-muted-foreground truncate">
                                  {b.address ?? "—"}{b.phone ? ` · ${b.phone}` : ""}{!b.active ? " · Inactive" : ""}
                                </div>
                              </div>
                              {canManage && (
                                <div className="flex items-center gap-1">
                                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(b)}><Pencil className="h-4 w-4" /></Button>
                                  <ConfirmDeleteButton title="Delete branch" description={<>Delete branch <span className="font-medium">{b.name}</span>?</>} onConfirm={() => del.mutate(b.id)} />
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
        <DialogContent className="max-h-[85vh] overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle>
              {form.id ? "Edit" : "New"} {form.kind === "dealer" ? "dealer" : "branch"}
            </DialogTitle>
            <DialogDescription>
              {form.kind === "branch"
                ? "Branches belong to a dealer and inherit its group."
                : "A dealer is a top-level location that groups its branches."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3">
            {form.kind === "branch" && (
              <div className="text-xs text-muted-foreground">
                Parent dealer: <span className="font-medium text-foreground">
                  {dealers.find((d) => d.id === form.parent_id)?.name ?? "—"}
                </span>
              </div>
            )}
            <TextField label="Name" value={form.name} onChange={(v) => setForm((s) => ({ ...s, name: v }))} required />
            <TextField
              label="Location code"
              value={form.code}
              onChange={(v) => setForm((s) => ({ ...s, code: v.toUpperCase() }))}
              required
              maxLength={16}
              placeholder="e.g. BLH-KOV"
            />
            <TextField label="Address" value={form.address} onChange={(v) => setForm((s) => ({ ...s, address: v }))} />
            <TextField label="Phone" value={form.phone} onChange={(v) => setForm((s) => ({ ...s, phone: v }))} />
            <div className="flex items-center justify-between">
              <Label htmlFor="active">Active</Label>
              <Switch id="active" checked={form.active} onCheckedChange={(v) => setForm((s) => ({ ...s, active: v }))} />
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
