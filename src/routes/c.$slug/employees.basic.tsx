import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Users, KeyRound, ShieldCheck, ShieldOff, Wand2, FileSpreadsheet, Download, Upload } from "lucide-react";
import { PasswordInput } from "@/components/app/PasswordInput";
import { Label } from "@/components/ui/label";
import { CrudPage } from "@/components/app/CrudPage";
import { TextField, SelectField } from "@/components/app/FormFields";
import { listDepartments, listEmployees, unwrap, updateEmployee } from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter } from "@/lib/scope";
import { ROLES, assignableRolesFor, outranks, type AppRole } from "@/lib/roles";
import { Switch } from "@/components/ui/switch";
import {
  listWorkspaceMemberEmails,
  upsertWorkspaceMember,
  resetWorkspaceMemberPassword,
  revokeWorkspaceMember,
} from "@/lib/platform.functions";
import { DealerBranchSelect, formatDealerBranch, useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { Button } from "@/components/ui/button";
import type { SmartSheetResult } from "@/components/app/ImportExportBar";
import { EmployeeImportModal } from "@/components/app/EmployeeImportModal";
import {
  downloadEmployeeTemplate,
  exportEmployees,
  parseEmployeeImportFile,
} from "@/lib/employees-xlsx";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";

interface Employee {
  id: string; name: string; email: string | null; phone: string | null; designation: string | null;
  department_id: string | null; location_id: string | null; dealer_id: string | null;
  joined_at: string | null; active: boolean;
}

export const Route = createFileRoute("/c/$slug/employees/basic")({
  head: () => ({ meta: [{ title: "Employees · Basic Details — Smart Work Plus" }] }),
  component: EmpPage,
});

function EmpPage() {
  const { currentWorkspace, isAdmin, hasPermission, scope: userScope, role: myRole } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();
  const canAssignRoleBase = isAdmin || hasPermission("employees.logins") || hasPermission("settings.users");

  const fetchMemberEmails = useServerFn(listWorkspaceMemberEmails);
  const upsertMember = useServerFn(upsertWorkspaceMember);
  const resetPassword = useServerFn(resetWorkspaceMemberPassword);
  const revokeMember = useServerFn(revokeWorkspaceMember);

  const { byId, all: allLocations, dealers, branchesByDealer } = useLocations(wsId);
  const canManage = isAdmin || hasPermission("employees.manage");
  const canCreateLocations = isAdmin || hasPermission("locations.manage");
  const canCreateDepartments = isAdmin || hasPermission("departments.manage");
  const importFileRef = useRef<HTMLInputElement>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importFileName, setImportFileName] = useState("");
  const [importSheet, setImportSheet] = useState<SmartSheetResult | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  /** Removing staff / logins stays with Admin & Senior Manager. */
  const canRemove = isAdmin || myRole === "senior_manager";
  /** True when the signed-in user outranks this login and may reset it. */
  const canActOn = (targetRole?: AppRole | null) =>
    canAssignRoleBase && (isAdmin || (!!targetRole && !!myRole && !outranks(myRole, targetRole)));

  const employeesQuery = useQuery({
    queryKey: ["employees", wsId, "list-for-export"],
    enabled: !!wsId,
    queryFn: async () => {
      return unwrap(
        await listEmployees<Employee>(wsId!, {
          columns: "id, name, email, phone, designation, department_id, dealer_id, location_id, joined_at, active",
        }),
      );
    },
  });

  const lookups = useQuery({
    queryKey: ["emp-lookups", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      const [deps] = await Promise.all([
        listDepartments<{ id: string; name: string }>(wsId!, "id, name"),
      ]);
      const emailToMember = new Map<string, { user_id: string; role: AppRole }>();
      try {
        const mems = await fetchMemberEmails({ data: { workspaceId: wsId! } });
        for (const m of mems ?? []) {
          emailToMember.set(m.email.toLowerCase(), { user_id: m.user_id, role: m.role as AppRole });
        }
      } catch {
        // Server enforces manager-only access; non-managers get an empty map.
      }
      return { deps: unwrap(deps), emailToMember };
    },
  });


  const depOptions = (lookups.data?.deps ?? []).map((d) => ({ value: d.id, label: d.name }));
  const depMap = new Map((lookups.data?.deps ?? []).map((d) => [d.id, d.name]));
  const emailToMember = useMemo(
    () => lookups.data?.emailToMember ?? new Map<string, { user_id: string; role: AppRole }>(),
    [lookups.data?.emailToMember],
  );

  const assignable = assignableRolesFor(myRole);
  const roleOptions = assignable.map((r) => ({ value: r.key, label: r.label }));
  const canAssignRole = canAssignRoleBase && roleOptions.length > 0;
  const lowestRole = roleOptions.length ? roleOptions[roleOptions.length - 1].value : "";



  function generatePassword() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    const bytes = new Uint32Array(10);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join("") + "@1";
  }

  // Active/inactive state change
  const [statusTarget, setStatusTarget] = useState<Employee | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  function loginOf(email: string | null | undefined) {
    return email ? emailToMember.get(email.toLowerCase()) : undefined;
  }

  /** Sets employment status; deactivating also removes the company login. */
  async function applyStatus(row: Employee, next: boolean) {
    if (!wsId) return;
    setStatusBusy(true);
    try {
      unwrap(await updateEmployee(row.id, { active: next }));
      if (!next && canRemove && loginOf(row.email)) {
        await revokeMember({ data: { workspaceId: wsId, email: row.email! } });
      }
      toast.success(
        next
          ? `${row.name} is now active`
          : loginOf(row.email)
            ? `${row.name} is inactive — app access removed`
            : `${row.name} is now inactive`,
      );
      setStatusTarget(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not change status");
    } finally {
      setStatusBusy(false);
      qc.invalidateQueries({ queryKey: ["employees", wsId] });
      qc.invalidateQueries({ queryKey: ["emp-lookups", wsId] });
    }
  }

  function requestStatusChange(row: Employee, next: boolean) {
    // Deactivating a login holder is destructive — confirm first.
    if (!next && loginOf(row.email)) { setStatusTarget(row); return; }
    void applyStatus(row, next);
  }


  // Reset-password dialog state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<{ userId: string; email: string } | null>(null);
  const [resetPw, setResetPw] = useState("");
  const [resetting, setResetting] = useState(false);

  async function doReset() {
    if (!wsId || !resetTarget || resetPw.length < 6) return;
    setResetting(true);
    try {
      await resetPassword({ data: { workspaceId: wsId, userId: resetTarget.userId, newPassword: resetPw } });
      toast.success(`Password reset for ${resetTarget.email}`);
      setResetOpen(false);
      setResetPw("");
      setResetTarget(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to reset password");
    } finally {
      setResetting(false);
    }
  }


  // Directory filters
  const [search, setSearch] = useState("");
  const [dealer, setDealer] = useState("");
  const [branch, setBranch] = useState("");
  const effScope = scopedFilter(userScope, dealer || undefined, branch || undefined);
  const effDealer = effScope.dealerId ?? "";
  const effBranch = effScope.branchId ?? "";
  const [department, setDepartment] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");

  const scopeDealer = effScope.lockDealer ? effScope.dealerId ?? "" : "";
  const scopeBranch = effScope.lockBranch ? effScope.branchId ?? "" : "";
  const dealerOptions = scopeDealer ? dealers.filter((d) => d.id === scopeDealer) : dealers;
  const branchOptions = effDealer
    ? (branchesByDealer.get(effDealer) ?? []).filter((b) => !scopeBranch || b.id === scopeBranch)
    : [];
  const filtersOn = !!(search || dealer || branch || department || status !== "all");

  const transformRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (list: Employee[]) => {
      let arr = list;
      if (q) {
        arr = arr.filter((e) =>
          [e.name, e.designation, e.email, e.phone].some((v) => (v ?? "").toLowerCase().includes(q)),
        );
      }
      if (effDealer) arr = arr.filter((e) => e.dealer_id === effDealer);
      if (effBranch) arr = arr.filter((e) => e.location_id === effBranch);
      if (department) arr = arr.filter((e) => e.department_id === department);
      if (status !== "all") arr = arr.filter((e) => (status === "active" ? e.active : !e.active));
      return [...arr].sort(
        (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name),
      );
    };
  }, [search, effDealer, effBranch, department, status]);

  /** Every employee the signed-in user is allowed to see (scope only, no filters). */
  const scopedEmployees = useMemo(() => {
    let arr = (employeesQuery.data ?? []) as Employee[];
    if (scopeDealer) arr = arr.filter((e) => e.dealer_id === scopeDealer);
    if (scopeBranch) arr = arr.filter((e) => e.location_id === scopeBranch);
    return arr;
  }, [employeesQuery.data, scopeDealer, scopeBranch]);

  const totalEmployees = scopedEmployees.length;
  const visibleEmployees = transformRows(scopedEmployees);
  const shownEmployees = visibleEmployees.length;

  const selectCls = "h-9 rounded-md border border-input bg-background text-foreground px-3 text-sm";

  const toolbar = (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, designation, email or phone"
          className="h-9 w-full sm:w-72 rounded-md border border-input bg-background text-foreground px-3 text-sm"
        />
        <select
          className={selectCls}
          value={effDealer}
          disabled={effScope.lockDealer}
          onChange={(e) => { setDealer(e.target.value); setBranch(""); }}
        >
          {!effScope.lockDealer && <option value="">All dealers</option>}
          {dealerOptions.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
        </select>
        <select
          className={selectCls}
          value={effBranch}
          onChange={(e) => setBranch(e.target.value)}
          disabled={!effDealer || effScope.lockBranch}
        >
          {!effScope.lockBranch && <option value="">All branches</option>}
          {branchOptions.map((b) => <option key={b.id} value={b.id}>{locationLabel(b)}</option>)}
        </select>
        <select className={selectCls} value={department} onChange={(e) => setDepartment(e.target.value)}>
          <option value="">All departments</option>
          {depOptions.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
        <select className={selectCls} value={status} onChange={(e) => setStatus(e.target.value as "all" | "active" | "inactive")}>
          <option value="all">All statuses</option>
          <option value="active">Active only</option>
          <option value="inactive">Inactive only</option>
        </select>
        {filtersOn && (
          <Button
            variant="ghost"
            size="sm"
            className="h-9"
            onClick={() => { setSearch(""); setDealer(""); setBranch(""); setDepartment(""); setStatus("all"); }}
          >
            Clear
          </Button>
        )}
      </div>
      <div className="text-xs text-muted-foreground">
        Showing {shownEmployees} of {totalEmployees} employees
        {filtersOn && totalEmployees > 0 && shownEmployees === 0 && (
          <span className="ml-2 text-amber-500">
            (active filters are hiding all {totalEmployees} employees — click Clear to show them)
          </span>
        )}
      </div>
    </div>
  );

  return (
    <>
      <CrudPage<Employee>
        allowDelete={canRemove}
        title="Employees"
        subtitle="Staff directory"
        icon={Users}
        table="employees"
        viewPerm="employees.view"
        managePerm="employees.manage"
        extraQueryKey={[emailToMember.size]}
        toolbar={toolbar}
        transformRows={transformRows}
        stableGroup={(r) => (r.active ? 0 : 1)}
        rowClassName={(r) => (r.active ? "" : "opacity-60")}
        headerActions={canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={importFileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file || !wsId) return;
                setParsingFile(true);
                try {
                  const parsed = await parseEmployeeImportFile(file);
                  setImportFileName(file.name);
                  setImportSheet(parsed);
                  setImportOpen(true);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Could not read Excel file");
                } finally {
                  setParsingFile(false);
                }
              }}
            />
            <Button variant="outline" size="sm" disabled={!wsId} onClick={() => downloadEmployeeTemplate()}>
              <FileSpreadsheet className="h-4 w-4" />
              <span className="hidden sm:inline">Template</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!wsId}
              onClick={() => {
                const emps = visibleEmployees;
                if (emps.length === 0) { toast.error("Nothing to export"); return; }
                exportEmployees(emps, {
                  departments: lookups.data?.deps ?? [],
                  locations: allLocations,
                  roleByEmail: new Map(
                    Array.from(emailToMember.entries()).map(([email, m]) => [email, m.role as string]),
                  ),
                });
              }}
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">Export</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!wsId || parsingFile}
              onClick={() => importFileRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              <span className="hidden sm:inline">{parsingFile ? "Reading…" : "Import"}</span>
            </Button>
          </div>
        )}
        columns={[
          { header: "Name", cell: (r) => (
            <div>
              <div className="font-medium flex items-center gap-2">
                {r.name}
                {!r.active && (
                  <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">Inactive</span>
                )}
              </div>
              <div className="text-xs text-muted-foreground">{r.designation ?? "—"}</div>
            </div>
          ), sortValue: (r) => r.name },
          { header: "Contact", cell: (r) => <div className="text-xs"><div>{r.email ?? "—"}</div><div className="text-muted-foreground">{r.phone ?? ""}</div></div>, sortValue: (r) => r.email ?? "" },
          { header: "Department", cell: (r) => <span className="text-xs">{r.department_id ? depMap.get(r.department_id) ?? "—" : "—"}</span>, sortValue: (r) => (r.department_id ? depMap.get(r.department_id) ?? "" : "") },
          { header: "Dealer / Branch", cell: (r) => <span className="text-xs">{formatDealerBranch(r.dealer_id, r.location_id, byId)}</span>, sortValue: (r) => formatDealerBranch(r.dealer_id, r.location_id, byId) },
          { header: "Login", cell: (r) => {
            const m = r.email ? emailToMember.get(r.email.toLowerCase()) : undefined;
            if (!m) {
              return (
                <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">
                  <ShieldOff className="h-3 w-3" /> No login
                </span>
              );
            }
            const label = ROLES.find((x) => x.key === m.role)?.label ?? m.role;
            return (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2 py-0.5 text-[10px] font-medium">
                  <ShieldCheck className="h-3 w-3" /> {label}
                </span>
                {canActOn(m.role) && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    title="Reset password"
                    onClick={() => {
                      setResetTarget({ userId: m.user_id, email: r.email! });
                      setResetPw("");
                      setResetOpen(true);
                    }}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            );
          } },
          ...(canManage
            ? [{
                header: "Status",
                cell: (r: Employee) => (
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={r.active}
                      disabled={statusBusy}
                      onCheckedChange={(v) => requestStatusChange(r, v)}
                      aria-label={`${r.name} active`}
                    />
                    <span className="text-xs text-muted-foreground">{r.active ? "Active" : "Inactive"}</span>
                  </div>
                ),
                sortValue: (r: Employee) => (r.active ? "Active" : "Inactive"),
              }]
            : []),
        ]}
        formInitial={(r) => {
          const email = r?.email ?? "";
          const match = email ? emailToMember.get(email.toLowerCase()) : undefined;
          return {
            name: r?.name ?? "", email, phone: r?.phone ?? "",
            designation: r?.designation ?? "",
            department_id: r?.department_id ?? (depOptions.length === 1 ? depOptions[0].value : ""),
            dealer_id: r?.dealer_id ?? "", location_id: r?.location_id ?? "",
            joined_at: r?.joined_at ?? "",
            active: r ? r.active : true,
            role: match?.role ?? (r ? "" : canAssignRole ? lowestRole : ""),
            password: "",
          };
        }}
        transformPayload={(s) => {
          const { role: _role, password: _pw, ...rest } = s as Record<string, unknown>;
          void _pw;
          if (!rest.department_id) throw new Error("Select a department for this employee.");
          if (!rest.dealer_id) throw new Error("Select a dealer for this employee.");
          if (!rest.location_id) throw new Error("Select a branch for this employee.");
          const chosen = _role ? String(_role) : "";
          if (canAssignRole) {
            if (s.active !== false && !chosen) throw new Error("Select a login role for this employee.");
            if (chosen && !roleOptions.some((o) => o.value === chosen) && chosen !== (emailToMember.get(String(s.email ?? "").trim().toLowerCase())?.role ?? "")) {
              throw new Error("You can only assign roles below your own level.");
            }
          }
          return rest;
        }}

        onAfterSave={async (s) => {
          const email = String(s.email ?? "").trim().toLowerCase();
          const isActive = s.active !== false;
          const match = email ? emailToMember.get(email) : undefined;

          // Inactive employees must not keep app access.
          if (!isActive) {
            if (match && wsId) {
              await revokeMember({ data: { workspaceId: wsId, email } });
              qc.invalidateQueries({ queryKey: ["emp-lookups", wsId] });
              toast.info("App access removed for this inactive employee");
            }
            return;
          }

          const role = s.role ? String(s.role) : "";
          if (!email || !role) return;

          const password = String(s.password ?? "");
          // Existing member with same role and no password change → nothing to do
          if (match && match.role === role && password.length === 0) return;
          // New member — password required
          if (!match && password.length < 6) {
            throw new Error("Enter a password (min 6 chars) to create the login for this employee.");
          }
          // Existing member with a partial password entry
          if (match && password.length > 0 && password.length < 6) {
            throw new Error("Password must be at least 6 characters, or leave it blank to keep the current one.");
          }
          await upsertMember({
            data: {
              workspaceId: wsId!,
              email,
              password: password || undefined,
              role,
              fullName: String(s.name ?? "") || undefined,
            },
          });
          qc.invalidateQueries({ queryKey: ["emp-lookups", wsId] });
        }}

        renderForm={(s, set) => {
          const email = String(s.email ?? "").trim().toLowerCase();
          const memberMatch = email ? emailToMember.get(email) : undefined;
          const hasRole = !!s.role;
          const isActive = s.active !== false;
          const showPasswordField = hasRole && !!email && isActive;
          const isNewLogin = showPasswordField && !memberMatch;
          const roleLocked = hasRole && outranks(myRole, s.role as AppRole);

          return (
            <>
              <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 p-3">
                <div>
                  <div className="text-sm font-medium">Employment status</div>
                  <div className="text-xs text-muted-foreground">
                    {isActive
                      ? "Active — appears in the directory and can be given app access."
                      : memberMatch
                        ? "Inactive — saving will remove this employee's company login."
                        : "Inactive — cannot sign in to the app."}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-xs text-muted-foreground">{isActive ? "Active" : "Inactive"}</span>
                  <Switch checked={isActive} onCheckedChange={(v) => set({ active: v })} aria-label="Employment status" />
                </div>
              </div>
              <TextField label="Full name" value={s.name} onChange={(v) => set({ name: v })} required />

              <TextField label="Designation" value={s.designation} onChange={(v) => set({ designation: v })} />
              <TextField label="Email" type="email" value={s.email} onChange={(v) => set({ email: v })} />
              <TextField label="Phone" value={s.phone} onChange={(v) => set({ phone: v })} />
              <SelectField
                label="Department *"
                value={s.department_id}
                onChange={(v) => set({ department_id: v || null })}
                allowEmpty={false}
                options={
                  s.department_id
                    ? depOptions
                    : [{ value: "", label: "Select department", disabled: true }, ...depOptions]
                }
              />
              <DealerBranchSelect
                workspaceId={wsId}
                dealerId={(s.dealer_id as string) || null}
                branchId={(s.location_id as string) || null}
                onChange={(v) => set(v)}
                required
                noEmpty
              />
              <TextField label="Joined date" type="date" value={s.joined_at} onChange={(v) => set({ joined_at: v || null })} />
              {canAssignRole && (
                <div className={`rounded-xl border border-border bg-muted/30 p-3 space-y-3 ${isActive ? "" : "opacity-60"}`}>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    <div>
                      <div className="text-sm font-medium">Login Access</div>
                      <div className="text-xs text-muted-foreground">
                        Give this employee a role to create a company login for their email address.
                      </div>
                    </div>
                  </div>
                  {isActive && (
                    roleLocked ? (
                      <div className="space-y-1">
                        <div className="text-xs text-muted-foreground">Role</div>
                        <div className="text-sm font-medium">{ROLES.find((r) => r.key === s.role)?.label ?? String(s.role)}</div>
                        <p className="text-xs text-muted-foreground">
                          This role is at or above your own level, so it can't be changed here.
                        </p>
                      </div>
                    ) : (
                      <SelectField
                        label="Role *"
                        value={s.role ?? ""}
                        onChange={(v) => set({ role: v })}
                        allowEmpty={false}
                        options={
                          s.role
                            ? roleOptions
                            : [{ value: "", label: "Select role", disabled: true }, ...roleOptions]
                        }
                      />
                    )
                  )}

                  {!isActive ? (
                    <p className="text-xs text-muted-foreground">
                      Login access is disabled while this employee is inactive. Set them Active to restore access.
                    </p>
                  ) : showPasswordField ? (

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label>
                          {isNewLogin ? "Password (min 6 chars)" : "Reset password (optional, min 6 chars)"}
                        </Label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => set({ password: generatePassword() })}
                        >
                          <Wand2 className="h-3.5 w-3.5" /> Generate
                        </Button>
                      </div>
                      <PasswordInput
                        value={String(s.password ?? "")}
                        onChange={(e) => set({ password: e.target.value })}
                        required={isNewLogin}
                        autoComplete="new-password"
                      />
                      <p className="text-xs text-muted-foreground">
                        {isNewLogin
                          ? <>A new company login will be created for <span className="font-medium">{email}</span> with this password. Share it with the employee — a manager can reset it later.</>
                          : <>Existing company login — leave blank to keep the current password, or enter a new one to reset it on save.</>}
                      </p>
                    </div>
                  ) : hasRole && !email ? (
                    <p className="text-xs text-destructive">Enter an email above to create the login.</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      No login yet — pick a role to give this employee access.
                    </p>
                  )}
                </div>
              )}


            </>
          );
        }}
      />


      {wsId && (
        <EmployeeImportModal
          open={importOpen}
          onOpenChange={setImportOpen}
          workspaceId={wsId}
          fileName={importFileName}
          parsedSheet={importSheet}
          departments={lookups.data?.deps ?? []}
          locations={allLocations}
          existingEmployees={scopedEmployees}
          memberRoleByEmail={
            new Map(Array.from(emailToMember.entries()).map(([email, m]) => [email, m.role as string]))
          }
          allowedRoles={roleOptions.map((o) => o.value)}
          canCreateLocations={canCreateLocations}
          canCreateDepartments={canCreateDepartments}
          canProvisionLogin={canAssignRole}
          scopeDealer={scopeDealer}
          scopeBranch={scopeBranch}
          provisionLogin={
            canAssignRole
              ? async ({ email, role, password, fullName }) => {
                  await upsertMember({ data: { workspaceId: wsId, email, role, password, fullName } });
                }
              : undefined
          }
          onImportComplete={async () => {
            await Promise.all([
              qc.invalidateQueries({ queryKey: ["employees", wsId] }),
              qc.invalidateQueries({ queryKey: ["emp-lookups", wsId] }),
              qc.invalidateQueries({ queryKey: ["locations-hierarchy", wsId] }),
              qc.invalidateQueries({ queryKey: ["locations-tree", wsId] }),
              qc.invalidateQueries({ queryKey: ["dashboard-counts", wsId] }),
            ]);
            await Promise.all([
              qc.refetchQueries({ queryKey: ["employees", wsId], type: "active" }),
              qc.refetchQueries({ queryKey: ["locations-hierarchy", wsId], type: "active" }),
            ]);
          }}
        />
      )}

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset password</DialogTitle>
            <DialogDescription>
              Set a new password for <span className="font-medium">{resetTarget?.email}</span>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>New password (min 6 chars)</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => setResetPw(generatePassword())}
              >
                <Wand2 className="h-3.5 w-3.5" /> Generate
              </Button>
            </div>
            <PasswordInput
              value={resetPw}
              onChange={(e) => setResetPw(e.target.value)}
              autoComplete="new-password"
              required
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setResetOpen(false)}>Cancel</Button>
            <Button
              onClick={doReset}
              disabled={resetting || resetPw.length < 6}
              className="bg-gradient-primary text-white"
            >
              {resetting ? "…" : "Reset password"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!statusTarget} onOpenChange={(o) => { if (!o) setStatusTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Make employee inactive?</DialogTitle>
            <DialogDescription>
              <span className="font-medium">{statusTarget?.name}</span> has a company login
              ({statusTarget?.email}). Making them inactive removes their app access immediately —
              they will no longer be able to sign in or see any company data.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusTarget(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={statusBusy}
              onClick={() => statusTarget && applyStatus(statusTarget, false)}
            >
              {statusBusy ? "…" : "Make inactive & remove access"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

