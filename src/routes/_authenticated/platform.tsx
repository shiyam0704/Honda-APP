import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState, useRef } from "react";
import { useTableSort } from "@/hooks/use-table-sort";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ShieldCheck, Plus, LogOut, Building2, Users, Layers,
  MoreHorizontal, KeyRound, Trash2, Sparkles, Pencil,
} from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { DataTable } from "@/components/app/DataTable";

import { useWorkspace } from "@/hooks/use-workspace";
import { verifyAdminAccess } from "@/lib/access.functions";
import {
  getPublicStorageUrl,
  listAllWorkspaces,
  listWorkspaceModules,
  signOutUser,
  uploadStorageFile,
  upsertWorkspaceModule,
} from "@/services/database";
import { createWorkspace, deleteWorkspace, resetWorkspaceAdminPassword, updateWorkspace, setWorkspaceActive } from "@/lib/platform.functions";
import { MODULES } from "@/lib/modules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/app/PasswordInput";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DATE_FORMAT_OPTIONS, TIME_FORMAT_OPTIONS, TIMEZONE_OPTIONS } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/platform")({
  head: () => ({ meta: [{ title: "Platform Admin — Smart Work Plus" }] }),
  beforeLoad: async () => {
    try {
      const access = await verifyAdminAccess();
      return { serverIsPlatformAdmin: access.isPlatformAdmin };
    } catch {
      throw redirect({ to: "/auth" });
    }
  },
  component: PlatformPage,
});
type WorkspaceRow = { id: string; name: string; slug: string; created_at: string; timezone: string; is_active: boolean; logo_url: string | null; date_format: string; time_format: string };


function PlatformPage() {
  const { serverIsPlatformAdmin } = Route.useRouteContext();
  const { isPlatformAdmin, user, loading } = useWorkspace();
  const allowedPlatformAdmin = serverIsPlatformAdmin && isPlatformAdmin;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [modulesFor, setModulesFor] = useState<string | null>(null);
  const [resetFor, setResetFor] = useState<{ id: string; name: string } | null>(null);
  const [deleteFor, setDeleteFor] = useState<{ id: string; name: string } | null>(null);
  const [editFor, setEditFor] = useState<WorkspaceRow | null>(null);

  const workspaces = useQuery({
    queryKey: ["platform-workspaces"],
    enabled: allowedPlatformAdmin,
    queryFn: async () => {
      const { data } = await listAllWorkspaces<WorkspaceRow>();
      return data ?? [];
    },
  });

  const toggleActive = useMutation({
    mutationFn: (v: { id: string; on: boolean }) => setWorkspaceActive({ data: { workspaceId: v.id, isActive: v.on } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["platform-workspaces"] }); toast.success("Updated"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const create = useMutation({
    mutationFn: (v: { companyName: string; adminName: string; adminEmail: string; adminPassword: string }) =>
      createWorkspace({ data: { ...v, timezone: "Asia/Kolkata" } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-workspaces"] });
      setOpen(false);
      toast.success("Company created");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not create"),
  });

  async function handleLogout() {
    await qc.cancelQueries();
    qc.clear();
    await signOutUser();
    navigate({ to: "/auth", replace: true });
  }

  const { sort, toggleSort, sortRows } = useTableSort<WorkspaceRow>({
    name: (w) => w.name,
    slug: (w) => w.slug,
    status: (w) => (w.is_active ? "Active" : "Inactive"),
    created: (w) => w.created_at,
  });

  if (loading && serverIsPlatformAdmin) return <div className="p-8 text-sm text-muted-foreground">Loading…</div>;

  if (!allowedPlatformAdmin) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-4 p-6">
        <EmptyState icon={ShieldCheck} title="Platform access only" description="You don't have platform admin rights." />
        <Button variant="outline" onClick={handleLogout}><LogOut className="h-4 w-4" /> Sign out</Button>
      </div>
    );
  }

  const rows = workspaces.data ?? [];

  return (
    <div className="min-h-dvh">
      <PageHeader
        title={<span className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-primary" /> Platform Admin</span>}
        subtitle="Manage company workspaces"
        actions={
          <div className="flex items-center gap-2">
            <Button onClick={() => setOpen(true)} className="bg-gradient-primary text-white shadow-glow">
              <Plus className="h-4 w-4" /> <span className="hidden sm:inline">New company</span>
            </Button>
          </div>
        }
      />
      <div className="p-4 sm:p-6 space-y-6">
        <div className="flex items-center justify-end gap-3 text-sm">
          <span className="text-muted-foreground truncate max-w-[200px]">{user?.email}</span>
          <button onClick={handleLogout} className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground border border-glass-border rounded-lg px-3 py-1.5">
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <StatCard icon={Building2} label="Companies" value={rows.length} color="var(--neon-purple)" />
          <StatCard icon={Users} label="Modules available" value={MODULES.length} color="var(--neon-cyan)" />
          <StatCard icon={Layers} label="Roles" value={7} color="var(--neon-amber)" />
        </div>

        {rows.length === 0 ? (
          <EmptyState icon={Building2} title="No companies yet" description="Create the first company workspace." action={
            <Button onClick={() => setOpen(true)} className="bg-gradient-primary text-white"><Plus className="h-4 w-4" /> New company</Button>
          } />
        ) : (
          <DataTable
            columns={[
              { label: "Company", sortKey: "name" },
              { label: "Slug", sortKey: "slug" },
              { label: "Status", sortKey: "status" },
              { label: "Created", sortKey: "created" },
              { label: "Actions" },
            ]}
            sort={sort}
            onSortChange={toggleSort}
          >
            {sortRows(rows).map((w) => (
              <tr key={w.id} className="border-b border-glass-border/60 last:border-0">
                <td className="px-4 py-3 font-medium">{w.name}</td>
                <td className="px-4 py-3 text-muted-foreground font-mono text-xs">{w.slug}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={w.is_active}
                      disabled={toggleActive.isPending}
                      onCheckedChange={(c) => toggleActive.mutate({ id: w.id, on: c })}
                    />
                    <span className={`text-xs ${w.is_active ? "text-emerald-500" : "text-muted-foreground"}`}>
                      {w.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3 text-muted-foreground text-xs">{new Date(w.created_at).toLocaleDateString()}</td>
                <td className="px-4 py-3">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8"><MoreHorizontal className="h-4 w-4" /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setEditFor(w)}><Pencil className="h-4 w-4" /> Edit details</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setModulesFor(w.id)}><Layers className="h-4 w-4" /> Modules</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setResetFor({ id: w.id, name: w.name })}><KeyRound className="h-4 w-4" /> Reset admin password</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setDeleteFor({ id: w.id, name: w.name })}>
                        <Trash2 className="h-4 w-4" /> Delete company
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </div>


      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New company</DialogTitle>
            <DialogDescription>Create the company and its first Admin login.</DialogDescription>
          </DialogHeader>
          <CreateForm onSubmit={(v) => create.mutate(v)} pending={create.isPending} />
        </DialogContent>
      </Dialog>

      {modulesFor && <ModulesDialog workspaceId={modulesFor} onClose={() => setModulesFor(null)} />}
      {resetFor && <ResetPasswordDialog {...resetFor} onClose={() => setResetFor(null)} />}
      {deleteFor && <DeleteDialog {...deleteFor} onClose={() => setDeleteFor(null)} />}
      {editFor && <EditCompanyDialog workspace={editFor} onClose={() => setEditFor(null)} />}
    </div>
  );
}

function StatCard({ icon: Icon, label, value, color }: { icon: typeof Building2; label: string; value: number | string; color: string }) {
  return (
    <div className="glass rounded-2xl p-5 shadow-card">
      <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ background: `color-mix(in oklch, ${color} 15%, transparent)`, color }}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="text-2xl font-display font-bold">{value}</div>
      <div className="text-xs text-muted-foreground mt-0.5">{label}</div>
    </div>
  );
}

function CreateForm({ onSubmit, pending }: { onSubmit: (v: { companyName: string; adminName: string; adminEmail: string; adminPassword: string }) => void; pending: boolean }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        onSubmit({
          companyName: String(fd.get("companyName")).trim(),
          adminName: String(fd.get("adminName")).trim(),
          adminEmail: String(fd.get("adminEmail")).trim(),
          adminPassword: String(fd.get("adminPassword")),
        });
      }}
      className="space-y-4"
    >
      <div className="space-y-1.5"><Label>Company name</Label><Input name="companyName" required /></div>
      <div className="space-y-1.5"><Label>Admin name</Label><Input name="adminName" required /></div>
      <div className="space-y-1.5"><Label>Admin email</Label><Input name="adminEmail" type="email" required /></div>
      <div className="space-y-1.5"><Label>Admin password</Label><PasswordInput name="adminPassword" required minLength={6} /></div>
      <DialogFooter>
        <Button type="submit" disabled={pending} className="bg-gradient-primary text-white">
          {pending ? "Creating…" : "Create company"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ModulesDialog({ workspaceId, onClose }: { workspaceId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const mods = useQuery({
    queryKey: ["ws-mod-toggle", workspaceId],
    queryFn: async () => {
      const { data } = await listWorkspaceModules(workspaceId);
      return new Map((data ?? []).map((m) => [m.module_key, m.enabled]));
    },
  });
  const toggle = useMutation({
    mutationFn: async ({ key, on }: { key: string; on: boolean }) => {
      const { ok, error } = await upsertWorkspaceModule(workspaceId, key, on);
      if (!ok) throw new Error(error?.message ?? "Could not update");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ws-mod-toggle", workspaceId] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update"),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto scrollbar-thin">
        <DialogHeader>
          <DialogTitle>Module access</DialogTitle>
          <DialogDescription>Enable or disable modules for this company.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {MODULES.map((m) => {
            const Icon = m.icon;
            const on = mods.data?.get(m.key) ?? false;
            return (
              <div key={m.key} className="flex items-center gap-3 glass rounded-xl p-3">
                <Icon className="h-5 w-5 text-primary" />
                <div className="flex-1">
                  <div className="text-sm font-medium">{m.label}</div>
                  <div className="text-xs text-muted-foreground">{m.description}</div>
                </div>
                <Switch checked={on} disabled={toggle.isPending} onCheckedChange={(c) => toggle.mutate({ key: m.key, on: c })} />
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const mut = useMutation({
    mutationFn: () => resetWorkspaceAdminPassword({ data: { workspaceId: id, newPassword: pw } }),
    onSuccess: () => { toast.success("Password reset"); onClose(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reset admin password</DialogTitle>
          <DialogDescription>{name}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5"><Label>New password</Label><PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} minLength={6} /></div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => mut.mutate()} disabled={pw.length < 6 || mut.isPending} className="bg-gradient-primary text-white">
            {mut.isPending ? "…" : "Reset"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: () => deleteWorkspace({ data: { workspaceId: id } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["platform-workspaces"] }); toast.success("Deleted"); onClose(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete company</DialogTitle>
          <DialogDescription>Permanently remove <span className="font-semibold">{name}</span> and all of its data. This can't be undone.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" onClick={() => mut.mutate()} disabled={mut.isPending}>
            {mut.isPending ? "…" : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;
const RESERVED = new Set(["auth","platform","c","api","admin","settings","login","signin","signup","dashboard"]);

function validateSlug(v: string): string | null {
  if (!v) return "URL slug is required.";
  if (v.length < 3) return "Must be at least 3 characters.";
  if (v.length > 32) return "Must be 32 characters or fewer.";
  if (!SLUG_REGEX.test(v)) return "Lowercase letters, digits, and hyphens only. No leading/trailing hyphen.";
  if (RESERVED.has(v)) return "This word is reserved. Pick another.";
  return null;
}

function EditCompanyDialog({ workspace, onClose }: { workspace: WorkspaceRow; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(workspace.name);
  const [slug, setSlug] = useState(workspace.slug);
  const [tz, setTz] = useState(workspace.timezone ?? "Asia/Kolkata");
  const [logoUrl, setLogoUrl] = useState<string | null>(workspace.logo_url);
  const [dateFormat, setDateFormat] = useState(workspace.date_format ?? "dd MMM yyyy");
  const [timeFormat, setTimeFormat] = useState(workspace.time_format ?? "HH:mm");
  const [slugError, setSlugError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function onPickFile(f: File | null) {
    if (!f) return;
    if (!["image/png","image/jpeg","image/webp","image/svg+xml"].includes(f.type)) { toast.error("Use PNG/JPG/WEBP/SVG."); return; }
    if (f.size > 2 * 1024 * 1024) { toast.error("Max 2MB."); return; }
    setUploading(true);
    try {
      const ext = f.name.split(".").pop()?.toLowerCase() || "png";
      const path = `${workspace.id}/logo-${Date.now()}.${ext}`;
      const res = await uploadStorageFile({
        bucket: "workspace-logos",
        path,
        file: f,
        cacheControl: "3600",
        upsert: false,
        contentType: f.type,
      });
      if (!res.ok) throw new Error(res.error?.message ?? "Upload failed");
      setLogoUrl(getPublicStorageUrl({ bucket: "workspace-logos", path }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const mut = useMutation({
    mutationFn: () => updateWorkspace({ data: { workspaceId: workspace.id, name, slug, timezone: tz, logoUrl, dateFormat, timeFormat } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-workspaces"] });
      toast.success("Company updated");
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto scrollbar-thin">
        <DialogHeader>
          <DialogTitle>Edit company</DialogTitle>
          <DialogDescription>Update branding, URL, and formats.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Logo</Label>
            <div className="flex items-center gap-3">
              <div className="h-16 w-16 rounded-2xl border border-glass-border bg-background/40 flex items-center justify-center overflow-hidden shrink-0">
                {logoUrl ? <img src={logoUrl} alt="" className="h-full w-full object-contain" /> : <Building2 className="h-6 w-6 text-muted-foreground" />}
              </div>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => onPickFile(e.target.files?.[0] ?? null)} />
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                  {uploading ? "…" : logoUrl ? "Replace" : "Upload"}
                </Button>
                {logoUrl && <Button type="button" variant="ghost" size="sm" onClick={() => setLogoUrl(null)}><Trash2 className="h-4 w-4" /></Button>}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Company name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Company URL slug</Label>
            <Input
              value={slug}
              onChange={(e) => {
                const v = e.target.value.toLowerCase().trim();
                setSlug(v);
                setSlugError(validateSlug(v));
              }}
              className="font-mono"
            />
            <p className="text-[11px] text-muted-foreground break-all">
              Sign-in URL: <span className="font-mono text-foreground">{origin}/c/{slug || "your-slug"}/auth</span>
            </p>
            {slugError && <p className="text-[11px] text-destructive">{slugError}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Timezone</Label>
            <Select value={tz} onValueChange={setTz}>
              <SelectTrigger><SelectValue placeholder="Select timezone" /></SelectTrigger>
              <SelectContent>
                {TIMEZONE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Date format</Label>
              <Select value={dateFormat} onValueChange={setDateFormat}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DATE_FORMAT_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Time format</Label>
              <Select value={timeFormat} onValueChange={setTimeFormat}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TIME_FORMAT_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => mut.mutate()} disabled={mut.isPending || !!slugError || !name.trim() || !slug.trim()} className="bg-gradient-primary text-white">
            {mut.isPending ? "…" : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


