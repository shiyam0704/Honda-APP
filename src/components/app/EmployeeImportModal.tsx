import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  RotateCcw,
  Sparkles,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SmartSheetResult } from "@/components/app/ImportExportBar";
import { locationLabel, type LocationRow } from "@/components/app/DealerBranchFields";
import {
  autoMapEmployeeColumn,
  buildEmployeeMasterResolutionPlan,
  EMPLOYEE_MAPPING_FIELDS,
  emptyEmployeeManualMappings,
  executeEmployeeImportPlan,
  normalizeLocationCode,
  prepareEmployeeImportPreview,
  resolveEmployeeMissingMastersInOrder,
  type EmployeeExecutionResult,
  type EmployeeLocationLookup,
  type EmployeeManualMasterMappings,
  type EmployeeMissingMaster,
  type EmployeeRowEdit,
} from "@/lib/employees-xlsx";
import {
  createDepartment,
  createLocation,
  listDepartments,
  listLocations,
} from "@/services/database";

interface EmployeeImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  fileName: string;
  parsedSheet: SmartSheetResult | null;
  departments: { id: string; name: string }[];
  locations: LocationRow[];
  existingEmployees: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    designation?: string | null;
    department_id?: string | null;
    dealer_id?: string | null;
    location_id?: string | null;
    joined_at?: string | null;
    active?: boolean;
  }[];
  memberRoleByEmail: Map<string, string>;
  allowedRoles: string[];
  canCreateLocations: boolean;
  canCreateDepartments: boolean;
  canProvisionLogin: boolean;
  scopeDealer?: string;
  scopeBranch?: string;
  provisionLogin?: (args: {
    email: string;
    role: string;
    password?: string;
    fullName?: string;
  }) => Promise<void>;
  onImportComplete: () => Promise<void> | void;
}

type ActiveTab = "missing" | "invalid" | "preview";

export function EmployeeImportModal({
  open,
  onOpenChange,
  workspaceId,
  fileName,
  parsedSheet,
  departments,
  locations,
  existingEmployees,
  memberRoleByEmail,
  allowedRoles,
  canCreateLocations,
  canCreateDepartments,
  canProvisionLogin,
  scopeDealer = "",
  scopeBranch = "",
  provisionLogin,
  onImportComplete,
}: EmployeeImportModalProps) {
  const qc = useQueryClient();

  // Keep fresh local copies of masters so preview updates instantaneously after resolution
  const [liveLocations, setLiveLocations] = useState<EmployeeLocationLookup[]>(locations);
  const [liveDepartments, setLiveDepartments] = useState<{ id: string; name: string }[]>(departments);

  useEffect(() => {
    setLiveLocations(locations);
  }, [locations]);

  useEffect(() => {
    setLiveDepartments(departments);
  }, [departments]);

  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [defaults, setDefaults] = useState<Record<string, string>>({});
  const [manualMappings, setManualMappings] = useState<EmployeeManualMasterMappings>(emptyEmployeeManualMappings);
  const [rowEdits, setRowEdits] = useState<Record<number, EmployeeRowEdit>>({});
  const [customCodes, setCustomCodes] = useState<Record<string, string>>({});
  const [customBranchParents, setCustomBranchParents] = useState<Record<string, string>>({});
  const [mappingOpen, setMappingOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("preview");

  const [confirmResolveOpen, setConfirmResolveOpen] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [creatingSingleKey, setCreatingSingleKey] = useState<string | null>(null);
  const [resolveProgress, setResolveProgress] = useState<string>("");
  const [resolveFeedback, setResolveFeedback] = useState<{
    summary: string;
    failures: Array<{ type: string; name: string; error: string }>;
  } | null>(null);

  const [confirmPartialOpen, setConfirmPartialOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [execResult, setExecResult] = useState<EmployeeExecutionResult | null>(null);

  // Reset modal state whenever a new workbook is opened
  useEffect(() => {
    if (!parsedSheet) return;
    const auto: Record<string, string> = {};
    const used = new Set<string>();
    for (const h of parsedSheet.headers) {
      const target = autoMapEmployeeColumn(h);
      if (target !== "ignore" && !used.has(target)) {
        auto[h] = target;
        used.add(target);
      } else {
        auto[h] = "ignore";
      }
    }
    setColumnMap(auto);
    setDefaults({
      ...(scopeDealer ? { dealer_id: scopeDealer } : {}),
      ...(scopeBranch ? { location_id: scopeBranch } : {}),
    });
    setManualMappings(emptyEmployeeManualMappings());
    setRowEdits({});
    setCustomCodes({});
    setCustomBranchParents({});
    setConfirmResolveOpen(false);
    setConfirmPartialOpen(false);
    setResolveFeedback(null);
    setExecResult(null);
    setMappingOpen(false);
  }, [parsedSheet, scopeDealer, scopeBranch]);

  const preview = useMemo(() => {
    if (!parsedSheet) return null;
    return prepareEmployeeImportPreview(parsedSheet, workspaceId, {
      departments: liveDepartments,
      locations: liveLocations,
      existing: existingEmployees,
      memberRoleByEmail,
      allowedRoles,
      canProvisionLogin,
      columnMap,
      defaults,
      manualMappings,
      rowEdits,
    });
  }, [
    parsedSheet,
    workspaceId,
    liveDepartments,
    liveLocations,
    existingEmployees,
    memberRoleByEmail,
    allowedRoles,
    canProvisionLogin,
    columnMap,
    defaults,
    manualMappings,
    rowEdits,
  ]);

  // Select the most actionable tab when preview loads or changes
  useEffect(() => {
    if (!preview || execResult) return;
    if (preview.missingMasters.length > 0 && activeTab === "preview") {
      setActiveTab("missing");
    } else if (preview.missingMasters.length === 0 && preview.summary.invalidCount > 0 && activeTab === "missing") {
      setActiveTab("invalid");
    } else if (preview.missingMasters.length === 0 && preview.summary.invalidCount === 0 && activeTab !== "preview") {
      setActiveTab("preview");
    }
  }, [preview?.missingMasters.length, preview?.summary.invalidCount, execResult, activeTab, preview]);

  const resolutionPlan = useMemo(() => {
    if (!preview) return null;
    return buildEmployeeMasterResolutionPlan(
      preview,
      liveLocations,
      liveDepartments,
      customCodes,
      customBranchParents,
    );
  }, [preview, liveLocations, liveDepartments, customCodes, customBranchParents]);

  const dealers = useMemo(() => liveLocations.filter((l) => l.kind === "dealer"), [liveLocations]);
  const branches = useMemo(() => liveLocations.filter((l) => l.kind === "branch"), [liveLocations]);

  const mappedFieldCount = useMemo(
    () => Object.values(columnMap).filter((v) => v && v !== "ignore").length,
    [columnMap],
  );
  const mappedFieldsSet = useMemo(
    () => new Set(Object.values(columnMap).filter((v) => v && v !== "ignore")),
    [columnMap],
  );

  async function refreshMasterCaches() {
    const [freshLocs, freshDeps] = await Promise.all([
      listLocations<EmployeeLocationLookup>(workspaceId, {
        columns: "id, name, code, kind, parent_id",
      }),
      listDepartments<{ id: string; name: string }>(workspaceId, "id, name"),
    ]);
    if (freshLocs.ok && freshLocs.data) setLiveLocations(freshLocs.data);
    if (freshDeps.ok && freshDeps.data) setLiveDepartments(freshDeps.data);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["locations-hierarchy", workspaceId] }),
      qc.invalidateQueries({ queryKey: ["locations-tree", workspaceId] }),
      qc.invalidateQueries({ queryKey: ["emp-lookups", workspaceId] }),
      qc.invalidateQueries({ queryKey: ["dashboard-counts", workspaceId] }),
    ]);
  }

  async function handleCreateSingleMaster(m: EmployeeMissingMaster) {
    if (resolving || creatingSingleKey) return;
    setCreatingSingleKey(m.key);
    setResolveFeedback(null);
    try {
      if (m.type === "dealer") {
        if (!canCreateLocations) throw new Error("You do not have permission to create dealers.");
        const code = normalizeLocationCode(customCodes[m.key] ?? m.suggestedCode ?? "");
        if (!code) throw new Error(`Enter a location code for dealer "${m.value}".`);
        const res = await createLocation({
          workspace_id: workspaceId,
          kind: "dealer",
          parent_id: null,
          name: m.value.trim(),
          code,
          active: true,
        });
        if (!res.ok) throw new Error(res.error?.message ?? "Failed to create dealer");
        toast.success(`Created dealer "${m.value}" (${code})`);
      } else if (m.type === "branch") {
        if (!canCreateLocations) throw new Error("You do not have permission to create branches.");
        const parentId = m.parentId ?? customBranchParents[m.key] ?? null;
        if (!parentId) throw new Error(`Create or select the parent dealer for "${m.value}" first.`);
        const code = normalizeLocationCode(customCodes[m.key] ?? m.suggestedCode ?? "");
        if (!code) throw new Error(`Enter a location code for branch "${m.value}".`);
        const res = await createLocation({
          workspace_id: workspaceId,
          kind: "branch",
          parent_id: parentId,
          name: m.value.trim(),
          code,
          active: true,
        });
        if (!res.ok) throw new Error(res.error?.message ?? "Failed to create branch");
        toast.success(`Created branch "${m.value}" (${code})`);
      } else if (m.type === "department") {
        if (!canCreateDepartments) throw new Error("You do not have permission to create departments.");
        const res = await createDepartment({
          workspace_id: workspaceId,
          name: m.value.trim(),
        });
        if (!res.ok) throw new Error(res.error?.message ?? "Failed to create department");
        toast.success(`Created department "${m.value}"`);
      }
      await refreshMasterCaches();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to create master";
      toast.error(msg);
      setResolveFeedback({ summary: msg, failures: [{ type: m.type, name: m.value, error: msg }] });
    } finally {
      setCreatingSingleKey(null);
    }
  }

  async function handleResolveAllMasters() {
    if (!preview || resolving || creatingSingleKey) return;
    setResolving(true);
    setConfirmResolveOpen(false);
    setResolveProgress("Checking existing workspace masters…");
    setResolveFeedback(null);
    try {
      const result = await resolveEmployeeMissingMastersInOrder({
        workspaceId,
        preview,
        locations: liveLocations,
        departments: liveDepartments,
        customCodes,
        customBranchParents,
        canCreateLocations,
        canCreateDepartments,
        onStageProgress: setResolveProgress,
      });
      setLiveLocations(result.refreshedLocations);
      setLiveDepartments(result.refreshedDepartments);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["locations-hierarchy", workspaceId] }),
        qc.invalidateQueries({ queryKey: ["locations-tree", workspaceId] }),
        qc.invalidateQueries({ queryKey: ["emp-lookups", workspaceId] }),
        qc.invalidateQueries({ queryKey: ["dashboard-counts", workspaceId] }),
      ]);

      const createdParts: string[] = [];
      if (result.created.dealers > 0) createdParts.push(`${result.created.dealers} dealer${result.created.dealers === 1 ? "" : "s"}`);
      if (result.created.branches > 0) createdParts.push(`${result.created.branches} branch${result.created.branches === 1 ? "" : "es"}`);
      if (result.created.departments > 0) createdParts.push(`${result.created.departments} department${result.created.departments === 1 ? "" : "s"}`);

      const reusedTotal = result.reused.dealers + result.reused.branches + result.reused.departments;
      const summaryParts: string[] = [];
      if (createdParts.length > 0) summaryParts.push(`Created ${createdParts.join(", ")}`);
      if (reusedTotal > 0) summaryParts.push(`reused ${reusedTotal} existing`);
      if (result.failed.length > 0) summaryParts.push(`${result.failed.length} failed`);

      const summary = summaryParts.length > 0 ? summaryParts.join(" · ") : "No missing masters needed creation";
      setResolveFeedback({ summary, failures: result.failed });
      if (result.failed.length > 0) {
        toast.error(`Master resolution finished with ${result.failed.length} issue(s)`);
      } else {
        toast.success(summary);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Master resolution failed";
      setResolveFeedback({ summary: msg, failures: [{ type: "master", name: "Resolve All", error: msg }] });
      toast.error(msg);
    } finally {
      setResolving(false);
      setResolveProgress("");
    }
  }

  async function handleExecuteImport() {
    if (!preview || importing || resolving) return;
    setImporting(true);
    setConfirmPartialOpen(false);
    try {
      const result = await executeEmployeeImportPlan({
        workspaceId,
        preview,
        existing: existingEmployees,
        provisionLogin: canProvisionLogin ? provisionLogin : undefined,
      });
      setExecResult(result);
      await onImportComplete();
      if (result.failed > 0) {
        toast.error(`Import completed with ${result.failed} failure(s): ${result.inserted} inserted, ${result.updated} updated`);
      } else if (result.inserted > 0 || result.updated > 0) {
        toast.success(
          `Saved ${result.inserted} new${result.updated > 0 ? ` and ${result.updated} updated` : ""} employee${result.inserted + result.updated === 1 ? "" : "s"}`,
        );
      } else {
        toast.info(`No new changes — ${result.existing} existing employee${result.existing === 1 ? "" : "s"} matched`);
      }
      if (result.loginsCreated > 0 || result.loginsUpdated > 0) {
        toast.success(`${result.loginsCreated} login(s) created, ${result.loginsUpdated} updated`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to import employees";
      toast.error(msg);
    } finally {
      setImporting(false);
    }
  }

  function updateRowEdit(rowNumber: number, patch: Partial<EmployeeRowEdit>) {
    setRowEdits((prev) => ({
      ...prev,
      [rowNumber]: { ...(prev[rowNumber] ?? {}), ...patch },
    }));
  }

  const readyCount = preview ? preview.summary.newCount + preview.summary.updateCount : 0;
  const unresolvedRowCount = preview
    ? preview.summary.missingMasterCount + preview.summary.invalidCount
    : 0;
  const autoResolvedItems = useMemo(
    () => (preview ? preview.items.filter((i) => i.autoResolved.length > 0) : []),
    [preview],
  );
  const invalidItems = useMemo(
    () => (preview ? preview.items.filter((i) => i.status === "invalid") : []),
    [preview],
  );

  const dealersMissing = useMemo(
    () => (preview ? preview.missingMasters.filter((m) => m.type === "dealer") : []),
    [preview],
  );
  const branchesMissing = useMemo(
    () => (preview ? preview.missingMasters.filter((m) => m.type === "branch") : []),
    [preview],
  );
  const departmentsMissing = useMemo(
    () => (preview ? preview.missingMasters.filter((m) => m.type === "department") : []),
    [preview],
  );

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!importing && !resolving) onOpenChange(o); }}>
      <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-6 pt-5 pb-3 border-b border-border/60 shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            Import employees
          </DialogTitle>
          <DialogDescription>
            {execResult
              ? `Import results for ${fileName}`
              : `Preview of ${fileName} — verify column mappings, resolve missing dealers/branches, fix invalid rows, and confirm.`}
          </DialogDescription>
        </DialogHeader>

        {!preview ? (
          <div className="p-6 text-sm text-muted-foreground">Reading workbook…</div>
        ) : execResult ? (
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              <SummaryCard label="Total rows" value={execResult.totalRows} />
              <SummaryCard label="Inserted" value={execResult.inserted} tone="emerald" />
              <SummaryCard label="Updated" value={execResult.updated} tone="blue" />
              <SummaryCard label="Existing" value={execResult.existing} />
              <SummaryCard label="Skipped" value={execResult.skipped} tone={execResult.skipped > 0 ? "amber" : undefined} />
              <SummaryCard label="Failed" value={execResult.failed} tone={execResult.failed > 0 ? "red" : undefined} />
            </div>

            {execResult.failed === 0 && (execResult.inserted > 0 || execResult.updated > 0) && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Successfully persisted {execResult.inserted} new
                  {execResult.updated > 0 ? ` and ${execResult.updated} updated` : ""} employee
                  {execResult.inserted + execResult.updated === 1 ? "" : "s"} to Supabase. The directory has been refreshed.
                </span>
              </div>
            )}

            {execResult.failed === 0 && execResult.inserted === 0 && execResult.updated === 0 && (
              <div className="rounded-xl border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
                No records were inserted or updated ({execResult.existing} existing, {execResult.skipped} skipped).
              </div>
            )}

            {execResult.errors.length > 0 && (
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 overflow-hidden">
                <div className="px-3 py-2 text-xs font-medium text-destructive border-b border-destructive/20">
                  {execResult.errors.length} row error{execResult.errors.length === 1 ? "" : "s"}
                </div>
                <div className="divide-y divide-destructive/15 text-xs">
                  {execResult.errors.map((err, i) => (
                    <div key={i} className="px-3 py-2 flex items-start gap-3">
                      <span className="font-mono text-muted-foreground shrink-0">Row {err.rowNumber}</span>
                      <span className="font-medium shrink-0">{err.ref || "—"}</span>
                      <span className="text-destructive">{err.error}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            {/* Summary cards */}
            <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
              <SummaryCard label="Excel rows" value={preview.summary.totalRows} />
              <SummaryCard label="Unique" value={preview.summary.uniqueEmployees} />
              <SummaryCard label="New" value={preview.summary.newCount} tone={preview.summary.newCount > 0 ? "emerald" : undefined} />
              <SummaryCard label="Existing" value={preview.summary.existingCount + preview.summary.updateCount} />
              <SummaryCard label="Duplicates" value={preview.summary.duplicateRows} tone={preview.summary.duplicateRows > 0 ? "amber" : undefined} />
              <SummaryCard label="Missing masters" value={preview.summary.missingMasterCount} tone={preview.summary.missingMasterCount > 0 ? "amber" : undefined} />
              <SummaryCard label="Invalid" value={preview.summary.invalidCount} tone={preview.summary.invalidCount > 0 ? "red" : undefined} />
            </div>

            {preview.fatalError && (
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{preview.fatalError}</span>
              </div>
            )}

            {/* Tabs + Column mapping toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab("missing")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    activeTab === "missing"
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                      : "bg-muted/30 border-border/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Missing Masters{" "}
                  <span className="ml-1 font-mono opacity-80">{preview.missingMasters.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("invalid")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    activeTab === "invalid"
                      ? "bg-destructive/15 border-destructive/40 text-destructive"
                      : "bg-muted/30 border-border/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Invalid Employees{" "}
                  <span className="ml-1 font-mono opacity-80">{preview.summary.invalidCount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("preview")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    activeTab === "preview"
                      ? "bg-primary/15 border-primary/40 text-primary"
                      : "bg-muted/30 border-border/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Employee Preview{" "}
                  <span className="ml-1 font-mono opacity-80">{preview.items.length}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setMappingOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2.5 py-1.5 rounded-lg border border-border/60 bg-muted/20"
              >
                {mappingOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                Column mapping ({mappedFieldCount}/{parsedSheet?.headers.length ?? 0} mapped · {preview.sheetName})
              </button>
            </div>

            {/* Collapsible column mapping & defaults */}
            {mappingOpen && parsedSheet && (
              <div className="rounded-xl border border-border/60 bg-muted/20 p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {parsedSheet.headers.map((header) => (
                    <div key={header} className="flex items-center gap-2">
                      <span className="text-xs truncate flex-1 text-muted-foreground" title={header}>
                        {header}
                      </span>
                      <select
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs w-40"
                        value={columnMap[header] ?? "ignore"}
                        onChange={(e) => setColumnMap((prev) => ({ ...prev, [header]: e.target.value }))}
                      >
                        <option value="ignore">Ignore</option>
                        {EMPLOYEE_MAPPING_FIELDS.map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label}{f.required ? " *" : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                {(!mappedFieldsSet.has("dealer") || !mappedFieldsSet.has("branch") || !mappedFieldsSet.has("department")) && (
                  <div className="pt-2 border-t border-border/40 grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {!mappedFieldsSet.has("dealer") && (
                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground">Default Dealer (optional)</label>
                        <select
                          className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                          value={scopeDealer || defaults.dealer_id || ""}
                          disabled={!!scopeDealer}
                          onChange={(e) => setDefaults((d) => ({ ...d, dealer_id: e.target.value, location_id: "" }))}
                        >
                          {!scopeDealer && <option value="">None (leave blank)</option>}
                          {dealers.map((d) => (
                            <option key={d.id} value={d.id}>{d.name}{d.code ? ` (${d.code})` : ""}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    {!mappedFieldsSet.has("branch") && (
                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground">Default Branch (optional)</label>
                        <select
                          className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                          value={scopeBranch || defaults.location_id || ""}
                          disabled={!(scopeDealer || defaults.dealer_id) || !!scopeBranch}
                          onChange={(e) => setDefaults((d) => ({ ...d, location_id: e.target.value }))}
                        >
                          {!scopeBranch && <option value="">None (leave blank)</option>}
                          {branches
                            .filter((b) => b.parent_id === (scopeDealer || defaults.dealer_id))
                            .map((b) => (
                              <option key={b.id} value={b.id}>{b.name}{b.code ? ` (${b.code})` : ""}</option>
                            ))}
                        </select>
                      </div>
                    )}
                    {!mappedFieldsSet.has("department") && (
                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground">Default Department (optional)</label>
                        <select
                          className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                          value={defaults.department_id || ""}
                          onChange={(e) => setDefaults((d) => ({ ...d, department_id: e.target.value }))}
                        >
                          <option value="">None (leave blank)</option>
                          {liveDepartments.map((d) => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Resolution feedback / live progress */}
            {resolving && resolveProgress && (
              <div className="rounded-xl border border-primary/40 bg-primary/10 px-3.5 py-2.5 text-xs text-primary flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                <span>{resolveProgress}</span>
              </div>
            )}

            {resolveFeedback && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
                  resolveFeedback.failures.length > 0
                    ? "border-destructive/40 bg-destructive/10 text-destructive"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                }`}
              >
                <div className="font-medium flex items-center gap-2">
                  {resolveFeedback.failures.length > 0 ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{resolveFeedback.summary}</span>
                </div>
                {resolveFeedback.failures.map((f, idx) => (
                  <div key={idx} className="pl-5 opacity-90">
                    {f.name}: {f.error}
                  </div>
                ))}
              </div>
            )}

            {/* TAB 1: MISSING MASTERS */}
            {activeTab === "missing" && (
              <div className="space-y-3">
                {preview.missingMasters.length === 0 ? (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>All dealer, branch, and department references are resolved.</span>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/5 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-amber-200 flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                        <span>
                          {preview.missingMasters.length} missing master reference
                          {preview.missingMasters.length === 1 ? "" : "s"} ({dealersMissing.length} dealer
                          {dealersMissing.length === 1 ? "" : "s"}, {branchesMissing.length} branch
                          {branchesMissing.length === 1 ? "" : "es"}
                          {departmentsMissing.length > 0 ? `, ${departmentsMissing.length} department${departmentsMissing.length === 1 ? "" : "s"}` : ""})
                        </span>
                      </div>

                      {(canCreateLocations || canCreateDepartments) && !confirmResolveOpen && (
                        <Button
                          size="sm"
                          disabled={resolving || !!creatingSingleKey || !resolutionPlan || resolutionPlan.totalToCreate === 0}
                          onClick={() => setConfirmResolveOpen(true)}
                          className="bg-gradient-primary text-white"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Resolve All Missing Masters
                        </Button>
                      )}
                    </div>

                    {/* Confirmation summary panel before creating masters */}
                    {confirmResolveOpen && resolutionPlan && (
                      <div className="rounded-xl border border-border/80 bg-background/80 p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-semibold">Confirm Master Resolution Plan</div>
                          <div className="text-[11px] text-muted-foreground">
                            Order: Company → Dealer ({resolutionPlan.dealersToCreate.length}) → Branch ({resolutionPlan.branchesToCreate.length})
                            {resolutionPlan.departmentsToCreate.length > 0 ? ` → Department (${resolutionPlan.departmentsToCreate.length})` : ""}
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <div className="rounded-lg border border-border/60 bg-muted/20 p-2">
                            <div className="text-muted-foreground text-[11px]">Dealers</div>
                            <div className="font-semibold text-emerald-400">+{resolutionPlan.dealersToCreate.length} new</div>
                            <div className="text-[11px] text-muted-foreground">{resolutionPlan.existingCounts.dealers} existing</div>
                          </div>
                          <div className="rounded-lg border border-border/60 bg-muted/20 p-2">
                            <div className="text-muted-foreground text-[11px]">Branches</div>
                            <div className="font-semibold text-emerald-400">+{resolutionPlan.branchesToCreate.length} new</div>
                            <div className="text-[11px] text-muted-foreground">{resolutionPlan.existingCounts.branches} existing</div>
                          </div>
                          <div className="rounded-lg border border-border/60 bg-muted/20 p-2">
                            <div className="text-muted-foreground text-[11px]">Departments</div>
                            <div className="font-semibold text-emerald-400">+{resolutionPlan.departmentsToCreate.length} new</div>
                            <div className="text-[11px] text-muted-foreground">{resolutionPlan.existingCounts.departments} existing</div>
                          </div>
                        </div>

                        {resolutionPlan.codeConflicts.length > 0 && (
                          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive space-y-0.5">
                            {resolutionPlan.codeConflicts.map((c, idx) => (
                              <div key={idx}>{c}</div>
                            ))}
                          </div>
                        )}

                        {resolutionPlan.blockedBranches.length > 0 && (
                          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-200">
                            {resolutionPlan.blockedBranches.length} branch(es) have no parent dealer in Excel — select a parent dealer below or map them manually.
                          </div>
                        )}

                        <div className="text-[11px] text-muted-foreground">
                          Review or edit the required Location Codes below before confirming. Existing records in this company will be reused automatically.
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <Button variant="outline" size="sm" onClick={() => setConfirmResolveOpen(false)} disabled={resolving}>
                            Back
                          </Button>
                          <Button
                            size="sm"
                            disabled={resolving || resolutionPlan.totalToCreate === 0 || resolutionPlan.codeConflicts.length > 0}
                            onClick={handleResolveAllMasters}
                            className="bg-gradient-primary text-white"
                          >
                            {resolving ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Resolving…
                              </>
                            ) : (
                              <>Confirm & Create {resolutionPlan.totalToCreate} Master{resolutionPlan.totalToCreate === 1 ? "" : "s"}</>
                            )}
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Grouped missing master rows */}
                    <MissingMasterGroup
                      title="Dealers"
                      items={dealersMissing}
                      existingOptions={dealers.map((d) => ({ id: d.id, label: `${d.name}${d.code ? ` (${d.code})` : ""}` }))}
                      canCreate={canCreateLocations}
                      customCodes={customCodes}
                      onCodeChange={(k, v) => setCustomCodes((prev) => ({ ...prev, [k]: normalizeLocationCode(v) }))}
                      onMapExisting={(k, id) =>
                        setManualMappings((prev) => ({ ...prev, dealer: { ...prev.dealer, [k]: id } }))
                      }
                      onCreateSingle={handleCreateSingleMaster}
                      busy={resolving || !!creatingSingleKey}
                      creatingKey={creatingSingleKey}
                    />

                    <MissingMasterGroup
                      title="Branches"
                      items={branchesMissing}
                      existingOptions={branches.map((b) => {
                        const parent = b.parent_id ? dealers.find((d) => d.id === b.parent_id) : null;
                        return {
                          id: b.id,
                          label: `${b.name}${b.code ? ` (${b.code})` : ""}${parent ? ` · ${parent.name}` : ""}`,
                        };
                      })}
                      parentDealerOptions={dealers}
                      customBranchParents={customBranchParents}
                      onBranchParentChange={(k, id) => setCustomBranchParents((prev) => ({ ...prev, [k]: id }))}
                      canCreate={canCreateLocations}
                      customCodes={customCodes}
                      onCodeChange={(k, v) => setCustomCodes((prev) => ({ ...prev, [k]: normalizeLocationCode(v) }))}
                      onMapExisting={(k, id) =>
                        setManualMappings((prev) => ({ ...prev, branch: { ...prev.branch, [k]: id } }))
                      }
                      onCreateSingle={handleCreateSingleMaster}
                      busy={resolving || !!creatingSingleKey}
                      creatingKey={creatingSingleKey}
                    />

                    <MissingMasterGroup
                      title="Departments"
                      items={departmentsMissing}
                      existingOptions={liveDepartments.map((d) => ({ id: d.id, label: d.name }))}
                      canCreate={canCreateDepartments}
                      customCodes={customCodes}
                      onCodeChange={() => {}}
                      onMapExisting={(k, id) =>
                        setManualMappings((prev) => ({ ...prev, department: { ...prev.department, [k]: id } }))
                      }
                      onCreateSingle={handleCreateSingleMaster}
                      busy={resolving || !!creatingSingleKey}
                      creatingKey={creatingSingleKey}
                    />
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: INVALID EMPLOYEES */}
            {activeTab === "invalid" && (
              <div className="space-y-3">
                {invalidItems.length === 0 ? (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Zero invalid employee rows.</span>
                  </div>
                ) : (
                  <>
                    <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-center justify-between gap-2">
                      <span>
                        {invalidItems.length} invalid employee row{invalidItems.length === 1 ? "" : "s"} — fix values inline below to revalidate immediately, or confirm partial import to skip them explicitly.
                      </span>
                    </div>

                    {invalidItems.map((item) => (
                      <div key={item.rowNumber} className="rounded-xl border border-destructive/30 bg-background/60 p-3.5 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="px-1.5 py-0.5 rounded bg-destructive/20 text-destructive font-mono font-medium">
                                Row {item.rowNumber}
                              </span>
                              <span className="font-semibold text-sm">{item.ref}</span>
                            </div>
                            <div className="text-xs text-destructive">
                              Invalid field{item.invalidFields.length === 1 ? "" : "s"}: {item.invalidFields.join(", ")} — {item.errorReason}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {item.suggestedDealer && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10"
                                onClick={() => updateRowEdit(item.rowNumber, { dealer: item.suggestedDealer!.name })}
                                title={item.suggestedDealer.reason}
                              >
                                Apply {item.suggestedDealer.name}
                              </Button>
                            )}
                            {rowEdits[item.rowNumber] && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs"
                                onClick={() =>
                                  setRowEdits((prev) => {
                                    const next = { ...prev };
                                    delete next[item.rowNumber];
                                    return next;
                                  })
                                }
                              >
                                <RotateCcw className="h-3 w-3" /> Reset
                              </Button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                          <div className="space-y-1">
                            <label className="text-[11px] text-muted-foreground">Name *</label>
                            <input
                              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                              value={item.effectiveValues.name ?? ""}
                              onChange={(e) => updateRowEdit(item.rowNumber, { name: e.target.value })}
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] text-muted-foreground">Email</label>
                            <input
                              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                              value={item.effectiveValues.email ?? ""}
                              onChange={(e) => updateRowEdit(item.rowNumber, { email: e.target.value })}
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] text-muted-foreground">Phone</label>
                            <input
                              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                              value={item.effectiveValues.phone ?? ""}
                              onChange={(e) => updateRowEdit(item.rowNumber, { phone: e.target.value })}
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] text-muted-foreground">Dealer</label>
                            <select
                              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                              value={item.effectiveValues.dealer ?? ""}
                              onChange={(e) => updateRowEdit(item.rowNumber, { dealer: e.target.value })}
                            >
                              <option value="">{item.effectiveValues.dealer || "Select dealer…"}</option>
                              {dealers.map((d) => (
                                <option key={d.id} value={d.name}>{d.name}{d.code ? ` (${d.code})` : ""}</option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] text-muted-foreground">Branch</label>
                            <select
                              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                              value={item.effectiveValues.branch ?? ""}
                              onChange={(e) => updateRowEdit(item.rowNumber, { branch: e.target.value })}
                            >
                              <option value="">{item.effectiveValues.branch || "Select branch…"}</option>
                              {branches.map((b) => (
                                <option key={b.id} value={b.name}>{b.name}{b.code ? ` (${b.code})` : ""}</option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] text-muted-foreground">Joined (YYYY-MM-DD) / Status</label>
                            <div className="flex gap-1.5">
                              <input
                                className="h-8 flex-1 rounded-md border border-input bg-background px-2 text-xs"
                                placeholder="YYYY-MM-DD"
                                value={item.effectiveValues.joined ?? ""}
                                onChange={(e) => updateRowEdit(item.rowNumber, { joined: e.target.value })}
                              />
                              <select
                                className="h-8 w-20 rounded-md border border-input bg-background px-1.5 text-xs"
                                value={item.effectiveValues.active ?? "Yes"}
                                onChange={(e) => updateRowEdit(item.rowNumber, { active: e.target.value })}
                              >
                                <option value="Yes">Yes</option>
                                <option value="No">No</option>
                              </select>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {/* TAB 3: EMPLOYEE PREVIEW */}
            {activeTab === "preview" && (
              <div className="space-y-3">
                {autoResolvedItems.length > 0 && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 space-y-1">
                    <div className="font-medium">
                      Auto-resolved master references for {autoResolvedItems.length} employee
                      {autoResolvedItems.length === 1 ? "" : "s"} from existing company records:
                    </div>
                    {autoResolvedItems.slice(0, 5).map((item) => (
                      <div key={item.rowNumber} className="opacity-90">
                        Row {item.rowNumber} ({item.ref}):{" "}
                        {item.autoResolved.map((a) => `${a.field} → ${a.label} (${a.reason})`).join("; ")}
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-border/60 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border/60 bg-muted/30 text-left text-muted-foreground">
                        <th className="py-2 px-3 font-medium">Row</th>
                        <th className="py-2 px-3 font-medium">Employee</th>
                        <th className="py-2 px-3 font-medium">Designation / Dept</th>
                        <th className="py-2 px-3 font-medium">Dealer / Branch</th>
                        <th className="py-2 px-3 font-medium">Active</th>
                        <th className="py-2 px-3 font-medium">Outcome</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {preview.items.map((item) => (
                        <tr key={item.rowNumber} className="hover:bg-muted/20">
                          <td className="py-2 px-3 font-mono text-muted-foreground">{item.rowNumber}</td>
                          <td className="py-2 px-3">
                            <div className="font-medium">{item.effectiveValues.name || "—"}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {[item.effectiveValues.email, item.effectiveValues.phone].filter(Boolean).join(" · ") || "—"}
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            <div>{item.effectiveValues.designation || "—"}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {item.resolvedLabels.department || "—"}
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            <div>{item.resolvedLabels.dealer || "—"}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {item.resolvedLabels.branch || "—"}
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            {item.effectiveValues.active || "Yes"}
                          </td>
                          <td className="py-2 px-3">
                            <OutcomeBadge status={item.status} reason={item.errorReason} autoResolved={item.autoResolved} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Explicit partial-import confirmation banner */}
            {confirmPartialOpen && unresolvedRowCount > 0 && readyCount > 0 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs space-y-2">
                <div className="font-semibold text-amber-200">
                  Confirm partial import ({readyCount} valid employee{readyCount === 1 ? "" : "s"})
                </div>
                <div className="text-amber-100/90">
                  {preview.summary.missingMasterCount > 0 && `${preview.summary.missingMasterCount} row(s) with missing masters `}
                  {preview.summary.missingMasterCount > 0 && preview.summary.invalidCount > 0 && "and "}
                  {preview.summary.invalidCount > 0 && `${preview.summary.invalidCount} invalid row(s) `}
                  will be skipped and NOT saved. Proceed with importing only the {readyCount} valid row{readyCount === 1 ? "" : "s"}?
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setConfirmPartialOpen(false)} disabled={importing}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    disabled={importing}
                    onClick={handleExecuteImport}
                    className="bg-gradient-primary text-white"
                  >
                    {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    Confirm & Import {readyCount} Valid
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="px-6 py-3.5 border-t border-border/60 shrink-0 flex flex-wrap items-center justify-between gap-2">
          {execResult ? (
            <div className="flex w-full justify-end">
              <Button onClick={() => onOpenChange(false)} className="bg-gradient-primary text-white">
                Done
              </Button>
            </div>
          ) : (
            <>
              <div className="text-xs text-muted-foreground">
                {preview && readyCount === 0 && preview.summary.existingCount > 0 && unresolvedRowCount === 0
                  ? `All ${preview.summary.existingCount} employee(s) already exist with matching details.`
                  : preview && preview.missingMasters.length > 0
                    ? "Resolve missing masters first, or map them to existing records."
                    : preview && readyCount > 0
                      ? `Ready to save ${preview.summary.newCount} new${preview.summary.updateCount > 0 ? ` and ${preview.summary.updateCount} updated` : ""} employee(s).`
                      : null}
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" onClick={() => onOpenChange(false)} disabled={importing || resolving}>
                  Cancel
                </Button>
                {preview && preview.missingMasters.length > 0 && (canCreateLocations || canCreateDepartments) && (
                  <Button
                    variant="outline"
                    className="border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
                    disabled={resolving || importing || !!creatingSingleKey}
                    onClick={() => {
                      setActiveTab("missing");
                      setConfirmResolveOpen(true);
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Resolve All Missing Masters
                  </Button>
                )}
                <Button
                  disabled={!preview || !!preview.fatalError || readyCount === 0 || importing || resolving}
                  onClick={() => {
                    if (unresolvedRowCount > 0) {
                      setConfirmPartialOpen(true);
                    } else {
                      void handleExecuteImport();
                    }
                  }}
                  className="bg-gradient-primary text-white"
                >
                  {importing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Importing…
                    </>
                  ) : unresolvedRowCount > 0 && readyCount > 0 ? (
                    `Import ${readyCount} valid employee${readyCount === 1 ? "" : "s"}…`
                  ) : (
                    `Import ${readyCount} employee${readyCount === 1 ? "" : "s"}`
                  )}
                </Button>
              </div>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "emerald" | "amber" | "red" | "blue";
}) {
  const toneCls =
    tone === "emerald"
      ? "text-emerald-400"
      : tone === "amber"
        ? "text-amber-400"
        : tone === "red"
          ? "text-destructive"
          : tone === "blue"
            ? "text-sky-400"
            : "text-foreground";
  return (
    <div className="rounded-xl border border-border/60 bg-muted/20 px-3 py-2 text-center">
      <div className="text-[11px] text-muted-foreground truncate">{label}</div>
      <div className={`text-lg font-semibold font-mono ${toneCls}`}>{value}</div>
    </div>
  );
}

function OutcomeBadge({
  status,
  reason,
  autoResolved,
}: {
  status: string;
  reason?: string;
  autoResolved?: Array<{ field: string; label: string; reason: string }>;
}) {
  const title = reason || autoResolved?.map((a) => `${a.field}: ${a.reason}`).join("; ");
  if (status === "new") {
    return (
      <span
        title={title}
        className="inline-flex items-center rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-medium"
      >
        {autoResolved && autoResolved.length > 0 ? "New (auto-resolved)" : "New"}
      </span>
    );
  }
  if (status === "update") {
    return (
      <span
        title={title}
        className="inline-flex items-center rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30 px-2 py-0.5 text-[10px] font-medium"
      >
        Update
      </span>
    );
  }
  if (status === "existing") {
    return (
      <span className="inline-flex items-center rounded-full bg-muted text-muted-foreground border border-border px-2 py-0.5 text-[10px] font-medium">
        Existing
      </span>
    );
  }
  if (status === "duplicate") {
    return (
      <span
        title={title}
        className="inline-flex items-center rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2 py-0.5 text-[10px] font-medium"
      >
        Duplicate
      </span>
    );
  }
  if (status === "missing_master") {
    return (
      <span
        title={title}
        className="inline-flex items-center rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2 py-0.5 text-[10px] font-medium"
      >
        Missing Master
      </span>
    );
  }
  return (
    <span
      title={title}
      className="inline-flex items-center rounded-full bg-destructive/15 text-destructive border border-destructive/30 px-2 py-0.5 text-[10px] font-medium"
    >
      Invalid
    </span>
  );
}

function MissingMasterGroup({
  title,
  items,
  existingOptions,
  parentDealerOptions,
  customBranchParents,
  onBranchParentChange,
  canCreate,
  customCodes,
  onCodeChange,
  onMapExisting,
  onCreateSingle,
  busy,
  creatingKey,
}: {
  title: string;
  items: EmployeeMissingMaster[];
  existingOptions: Array<{ id: string; label: string }>;
  parentDealerOptions?: EmployeeLocationLookup[];
  customBranchParents?: Record<string, string>;
  onBranchParentChange?: (key: string, dealerId: string) => void;
  canCreate: boolean;
  customCodes: Record<string, string>;
  onCodeChange: (key: string, code: string) => void;
  onMapExisting: (key: string, id: string) => void;
  onCreateSingle: (m: EmployeeMissingMaster) => void;
  busy: boolean;
  creatingKey: string | null;
}) {
  if (items.length === 0) return null;
  const needsCode = items[0].type === "dealer" || items[0].type === "branch";
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-1">
        {title} ({items.length})
      </div>
      <div className="space-y-1.5">
        {items.map((m) => {
          const codeVal = customCodes[m.key] ?? m.suggestedCode ?? "";
          const canCreateThisRow =
            canCreate &&
            (m.type !== "branch" || Boolean(m.parentId || customBranchParents?.[m.key]));
          return (
            <div
              key={m.key}
              className="rounded-lg border border-border/60 bg-background/70 px-3 py-2 flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="px-1.5 py-0.5 rounded bg-muted font-mono text-[10px] uppercase text-muted-foreground shrink-0">
                {m.type}
              </span>
              <div className="flex-1 min-w-[160px]">
                <span className="font-medium">{m.value}</span>
                {m.parentLabel && (
                  <span className="text-muted-foreground ml-1.5">(under {m.parentLabel})</span>
                )}
                <span className="text-muted-foreground ml-1.5">
                  · {m.affectedRows} employee{m.affectedRows === 1 ? "" : "s"}
                </span>
                {m.cannotCreateReason && (
                  <div className="text-[11px] text-amber-300 mt-0.5">{m.cannotCreateReason}</div>
                )}
              </div>

              {m.type === "branch" && !m.parentId && !m.parentLabel && parentDealerOptions && onBranchParentChange && (
                <select
                  className="h-7 rounded-md border border-input bg-background px-2 text-xs max-w-[160px]"
                  value={customBranchParents?.[m.key] ?? ""}
                  onChange={(e) => onBranchParentChange(m.key, e.target.value)}
                >
                  <option value="">Parent dealer…</option>
                  {parentDealerOptions.map((d) => (
                    <option key={d.id} value={d.id}>{locationLabel(d)} · {d.name}</option>
                  ))}
                </select>
              )}

              {needsCode && canCreate && (
                <input
                  type="text"
                  maxLength={16}
                  aria-label={`Code for ${m.value}`}
                  placeholder="Code"
                  className="h-7 w-24 rounded-md border border-input bg-background px-2 font-mono text-[11px] uppercase"
                  value={codeVal}
                  onChange={(e) => onCodeChange(m.key, e.target.value)}
                  disabled={busy}
                />
              )}

              {existingOptions.length > 0 && (
                <select
                  className="h-7 rounded-md border border-input bg-background px-2 text-xs max-w-[180px]"
                  defaultValue=""
                  disabled={busy}
                  onChange={(e) => {
                    if (e.target.value) onMapExisting(m.key, e.target.value);
                  }}
                >
                  <option value="">Map to existing…</option>
                  {existingOptions.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              )}

              {canCreate && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  disabled={busy || !canCreateThisRow || (needsCode && !codeVal.trim())}
                  title={
                    !canCreateThisRow && m.type === "branch"
                      ? "Create the parent dealer first, or use Resolve All Missing Masters"
                      : undefined
                  }
                  onClick={() => onCreateSingle(m)}
                >
                  {creatingKey === m.key ? <Loader2 className="h-3 w-3 animate-spin" /> : "Create"}
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
