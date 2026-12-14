import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ChevronDown, ChevronRight, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { AccessGuard } from "@/components/app/AccessGuard";
import { listRolePermissions, unwrap, upsertRolePermissions } from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { ROLES, PERMISSIONS, PERMISSION_GROUP_ORDER, type AppRole } from "@/lib/roles";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/c/$slug/settings/roles")({
  head: () => ({ meta: [{ title: "Roles & Permissions — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="settings.roles">
      <RolesPage />
    </AccessGuard>
  ),
});

type TriState = "on" | "off" | "mixed";

function RolesPage() {
  const { slug } = Route.useParams();
  const { currentWorkspace, isPlatformAdmin, role } = useWorkspace();
  const canEdit = role === "admin" || isPlatformAdmin;
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();

  const rows = useQuery({
    queryKey: ["role-perms", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      return unwrap(await listRolePermissions(wsId!));
    },
  });

  const grants = useMemo(() => {
    const m = new Map<string, boolean>();
    (rows.data ?? []).forEach((r) => m.set(`${r.role}:${r.permission_key}`, r.allowed));
    return m;
  }, [rows.data]);

  const grouped = useMemo(
    () =>
      PERMISSION_GROUP_ORDER.map((g) => ({
        group: g,
        items: PERMISSIONS.filter((p) => p.group === g),
      })).filter((s) => s.items.length > 0),
    [],
  );

  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggleGroup = (g: string) =>
    setOpen((prev) => {
      const n = new Set(prev);
      if (n.has(g)) n.delete(g);
      else n.add(g);
      return n;
    });
  const expandAll = () => setOpen(new Set(grouped.map((g) => g.group)));
  const collapseAll = () => setOpen(new Set());

  const toggleOne = useMutation({
    mutationFn: async (v: { role: AppRole; key: string; on: boolean }) => {
      if (!wsId) throw new Error("No workspace");
      unwrap(
        await upsertRolePermissions([
          { workspace_id: wsId, role: v.role, permission_key: v.key, allowed: v.on },
        ]),
      );
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["role-perms", wsId] });
      qc.invalidateQueries({ queryKey: ["ws-bundle"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const toggleGroupForRole = useMutation({
    mutationFn: async (v: { role: AppRole; keys: string[]; on: boolean }) => {
      if (!wsId) throw new Error("No workspace");
      const payload = v.keys.map((k) => ({
        workspace_id: wsId,
        role: v.role,
        permission_key: k,
        allowed: v.on,
      }));
      unwrap(await upsertRolePermissions(payload));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["role-perms", wsId] });
      qc.invalidateQueries({ queryKey: ["ws-bundle"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const groupState = (roleKey: AppRole, keys: string[]): TriState => {
    let on = 0;
    for (const k of keys) if (grants.get(`${roleKey}:${k}`)) on++;
    if (on === 0) return "off";
    if (on === keys.length) return "on";
    return "mixed";
  };

  const busy = toggleOne.isPending || toggleGroupForRole.isPending;

  return (
    <div>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" /> Roles & Permissions
          </span>
        }
        subtitle="Configure what each role can do. Click a module to expand its permissions."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={expandAll}>Expand all</Button>
            <Button variant="outline" size="sm" onClick={collapseAll}>Collapse all</Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/c/$slug/settings" params={{ slug }}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Link>
            </Button>
          </div>
        }
      />
      <div className="p-4 sm:p-6 space-y-3">
        <div className="glass rounded-2xl shadow-card overflow-hidden">
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-glass-border bg-card/60 backdrop-blur">
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground sticky left-0 bg-card/80 backdrop-blur z-10 min-w-[240px]">
                    Module / Permission
                  </th>
                  {ROLES.map((r) => (
                    <th key={r.key} className="px-3 py-3 font-medium text-xs text-center min-w-[110px]">
                      <div>{r.label}</div>
                      <div className="text-[10px] font-normal text-muted-foreground">{r.tagline}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grouped.map((section) => {
                  const isOpen = open.has(section.group);
                  const keys = section.items.map((i) => i.key);
                  return (
                    <GroupBlock
                      key={section.group}
                      section={section}
                      keys={keys}
                      isOpen={isOpen}
                      onToggle={() => toggleGroup(section.group)}
                      grants={grants}
                      groupState={groupState}
                      canEdit={canEdit}
                      busy={busy}
                      onOne={(role, key, on) => toggleOne.mutate({ role, key, on })}
                      onMaster={(role, on) => toggleGroupForRole.mutate({ role, keys, on })}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="p-4 border-t border-glass-border/60 text-xs text-muted-foreground">
            Admin always has full access. Use the switch in each module header to enable or disable the whole module for a role at once.
          </div>
        </div>
      </div>
    </div>
  );
}

function GroupBlock({
  section,
  keys,
  isOpen,
  onToggle,
  grants,
  groupState,
  canEdit,
  busy,
  onOne,
  onMaster,
}: {
  section: { group: string; items: typeof PERMISSIONS };
  keys: string[];
  isOpen: boolean;
  onToggle: () => void;
  grants: Map<string, boolean>;
  groupState: (r: AppRole, keys: string[]) => TriState;
  canEdit: boolean;
  busy: boolean;
  onOne: (role: AppRole, key: string, on: boolean) => void;
  onMaster: (role: AppRole, on: boolean) => void;
}) {
  return (
    <>
      <tr className="bg-muted/50 border-b border-glass-border/60">
        <td className="px-4 py-2.5 sticky left-0 bg-muted/70 backdrop-blur z-10">
          <button
            type="button"
            onClick={onToggle}
            className="flex items-center gap-2 text-left font-semibold text-sm hover:text-primary transition-colors"
          >
            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            {section.group}
            <span className="text-[11px] font-normal text-muted-foreground">
              ({section.items.length})
            </span>
          </button>
        </td>
        {ROLES.map((r) => {
          if (r.key === "admin") {
            return (
              <td key={r.key} className="px-3 py-2.5 text-center">
                <span className="text-[11px] text-primary font-medium">All</span>
              </td>
            );
          }
          const st = groupState(r.key, keys);
          return (
            <td key={r.key} className="px-3 py-2.5 text-center">
              <div className="inline-flex flex-col items-center gap-0.5">
                <Switch
                  checked={st === "on"}
                  disabled={!canEdit || busy}
                  onCheckedChange={(c) => onMaster(r.key, c)}
                  className={st === "mixed" ? "opacity-70 ring-1 ring-primary/40 rounded-full" : ""}
                />
                {st === "mixed" && (
                  <span className="text-[9px] text-muted-foreground leading-none">partial</span>
                )}
              </div>
            </td>
          );
        })}
      </tr>
      {isOpen &&
        section.items.map((p) => (
          <tr key={p.key} className="border-b border-glass-border/40 last:border-0">
            <td className="px-4 py-2 sticky left-0 bg-card/80 backdrop-blur pl-10">
              <div className="font-medium text-sm">{p.label}</div>
              <div className="text-[11px] text-muted-foreground">{p.description}</div>
            </td>
            {ROLES.map((r) => {
              if (r.key === "admin") {
                return (
                  <td key={r.key} className="px-3 py-2 text-center">
                    <span className="text-[11px] text-primary font-medium">Always</span>
                  </td>
                );
              }
              const on = grants.get(`${r.key}:${p.key}`) ?? false;
              return (
                <td key={r.key} className="px-3 py-2 text-center">
                  <Switch
                    checked={on}
                    disabled={!canEdit || busy}
                    onCheckedChange={(c) => onOne(r.key, p.key, c)}
                  />
                </td>
              );
            })}
          </tr>
        ))}
    </>
  );
}
