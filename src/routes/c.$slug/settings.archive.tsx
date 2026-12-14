import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import {
  AlertTriangle,
  Archive,
  CalendarClock,
  CheckCircle2,
  Download,
  FlaskConical,
  History,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/hooks/use-workspace";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { fmtNumber } from "@/lib/dashboard";
import {
  executeMonthlyArchive,
  exportArchivedRecordsToExcel,
  fetchArchiveOverview,
  restoreArchivedRecords,
  type ArchiveModuleKey,
} from "@/lib/monthly-archive";
import { invalidateModuleCache } from "@/lib/smart-cache";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/c/$slug/settings/archive")({
  head: () => ({
    meta: [
      { title: "Archive Management — Smart Work Plus" },
      {
        name: "description",
        content: "Monthly data archiving, eligibility dry-run, audit logs, export, and restore.",
      },
    ],
  }),
  component: ArchiveManagementPage,
});

function fmtStamp(iso: string | null | undefined): string {
  if (!iso) return "Never";
  try {
    return format(parseISO(iso), "dd MMM yyyy, HH:mm");
  } catch {
    return iso;
  }
}

function ArchiveManagementPage() {
  const { currentWorkspace, role, isPlatformAdmin, user } = useWorkspace();
  const qc = useQueryClient();
  const wsId = currentWorkspace?.id;
  const isAdmin = role === "admin" || isPlatformAdmin;

  const [busy, setBusy] = useState<"dry_run" | "run" | "restore" | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(
    null,
  );
  const [confirmLive, setConfirmLive] = useState(false);
  const [moduleFilter, setModuleFilter] = useState<string>("");
  const [monthFilter, setMonthFilter] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const debouncedSearch = useDebouncedValue(searchTerm, 180);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const overviewQ = useQuery({
    queryKey: ["archive-mgmt", wsId],
    enabled: !!wsId && isAdmin,
    staleTime: 2 * 60_000,
    queryFn: () => fetchArchiveOverview(wsId!, currentWorkspace?.timezone),
  });

  const overview = overviewQ.data;
  const failedJobs = useMemo(
    () => (overview?.logs ?? []).filter((l) => l.status === "failed"),
    [overview?.logs],
  );
  const latestJob = overview?.logs[0] ?? null;

  const filteredArchived = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return (overview?.archivedRecords ?? []).filter((r) => {
      if (moduleFilter && r.module !== moduleFilter) return false;
      if (monthFilter && r.month !== monthFilter) return false;
      if (q) {
        const hay = `${r.reference} ${r.party} ${r.moduleLabel} ${r.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [overview?.archivedRecords, moduleFilter, monthFilter, debouncedSearch]);

  const invalidateAfterArchive = async () => {
    await invalidateModuleCache(
      qc,
      [
        "historical_reports",
        "bookings",
        "allocations",
        "invoices",
        "insurances",
        "registrations",
        "physical_stock",
      ],
      wsId,
    );
    await overviewQ.refetch();
  };

  const handleRun = async (dryRun: boolean) => {
    if (!wsId || !overview) return;
    setBusy(dryRun ? "dry_run" : "run");
    setProgress(null);
    try {
      const res = await executeMonthlyArchive({
        workspaceId: wsId,
        actorId: user?.id,
        actorEmail: user?.email,
        overview,
        dryRun,
        onProgress: (p) => setProgress({ done: p.done, total: p.total, label: p.moduleLabel }),
      });
      setConfirmLive(false);
      if (dryRun) {
        toast.success(
          `Dry-run validated: ${fmtNumber(res.totalAffected)} completed record(s) eligible prior to ${overview.cutoffDate}. Zero records modified.`,
        );
      } else if (res.status === "succeeded") {
        toast.success(`Archived ${fmtNumber(res.totalAffected)} completed record(s) safely.`);
      } else {
        toast.error(
          `Archived ${fmtNumber(res.totalAffected)} with ${res.failures.length} failure(s). You can safely retry.`,
        );
      }
      await invalidateAfterArchive();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Archive execution failed");
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const handleBulkRestore = async () => {
    if (!wsId || selectedKeys.size === 0) return;
    setBusy("restore");
    try {
      const byMod = new Map<ArchiveModuleKey, string[]>();
      for (const rec of filteredArchived) {
        const k = `${rec.module}::${rec.id}`;
        if (!selectedKeys.has(k)) continue;
        const list = byMod.get(rec.module) ?? [];
        list.push(rec.id);
        byMod.set(rec.module, list);
      }
      let totalRestored = 0;
      let totalFailed = 0;
      let done = 0;
      const grand = selectedKeys.size;
      for (const [modKey, ids] of byMod.entries()) {
        const r = await restoreArchivedRecords({
          workspaceId: wsId,
          actorId: user?.id,
          actorEmail: user?.email,
          moduleKey: modKey,
          ids,
        });
        totalRestored += r.restored;
        totalFailed += r.failed;
        done += ids.length;
        setProgress({ done, total: grand, label: modKey });
      }
      setSelectedKeys(new Set());
      if (totalFailed > 0) {
        toast.error(`Restored ${totalRestored}, failed ${totalFailed}.`);
      } else {
        toast.success(`Restored ${fmtNumber(totalRestored)} archived record(s) to active.`);
      }
      await invalidateAfterArchive();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Bulk restore failed");
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const handleRestoreOne = async (moduleKey: ArchiveModuleKey, id: string, ref: string) => {
    if (!wsId) return;
    setBusy("restore");
    try {
      const res = await restoreArchivedRecords({
        workspaceId: wsId,
        actorId: user?.id,
        actorEmail: user?.email,
        moduleKey,
        ids: [id],
      });
      if (res.failed > 0) {
        toast.error(`Could not restore ${ref}`);
      } else {
        toast.success(`Restored ${ref} back to active operational dataset.`);
        await invalidateAfterArchive();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Restore failed");
    } finally {
      setBusy(null);
    }
  };

  if (!isAdmin) {
    return (
      <div>
        <PageHeader title="Archive Management" subtitle="Administrator access required" />
        <div className="p-6 max-w-md mx-auto">
          <EmptyState
            icon={ShieldOff}
            title="Admin access only"
            description="Only company administrators can inspect or execute monthly data archiving."
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Archive Management"
        subtitle="Safe monthly archiving of completed historical records — active operational data is never archived"
      />

      <div className="p-4 sm:p-6 space-y-5">
        {/* Top Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="glass rounded-2xl p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              Last Successful Archive
            </div>
            <div className="text-base font-bold tabular-nums">
              {fmtStamp(overview?.lastSuccessfulArchiveAt)}
            </div>
            <div className="text-[11px] text-muted-foreground">
              Cutoff: records strictly before {overview?.cutoffDate ?? "—"}
            </div>
          </div>

          <div className="glass rounded-2xl p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CalendarClock className="h-3.5 w-3.5 text-primary" />
              Next Scheduled Archive
            </div>
            <div className="text-base font-bold tabular-nums">
              {overview?.nextScheduledDate ?? "—"}
            </div>
            <div className="text-[11px] text-muted-foreground">
              Automatic pg_cron job (1st of every month)
            </div>
          </div>

          <div className="glass rounded-2xl p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Archive className="h-3.5 w-3.5 text-sky-500" />
              Archived / Active Totals
            </div>
            <div className="text-base font-bold tabular-nums">
              {fmtNumber(overview?.totalArchived ?? 0)} archived ·{" "}
              {fmtNumber(overview?.totalActive ?? 0)} active
            </div>
            <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
              {fmtNumber(overview?.totalEligible ?? 0)} eligible for archive now
            </div>
          </div>

          <div className="glass rounded-2xl p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <History className="h-3.5 w-3.5 text-violet-500" />
              Job Status & Failures
            </div>
            <div className="text-base font-bold capitalize">
              {latestJob ? latestJob.status.replace("_", " ") : "Ready"}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {failedJobs.length > 0 ? (
                <span className="text-red-500 font-semibold">
                  {failedJobs.length} failed job(s) logged
                </span>
              ) : (
                "0 failed archive jobs"
              )}
            </div>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="rounded-2xl border border-border/70 bg-card/60 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-muted-foreground max-w-2xl">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500 mt-0.5" />
            <div>
              <strong className="text-foreground">Non-destructive in-place archiving:</strong>{" "}
              Records retain their original IDs, relationships, customer history, and historical
              reports (Last Month / Custom Range). Active bookings, open enquiries, pending
              allocations, unsold stock, in-transit units, and future stock are strictly protected.
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy !== null || overviewQ.isFetching}
              onClick={() => overviewQ.refetch()}
              className="gap-1.5"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", overviewQ.isFetching && "animate-spin")} />
              Refresh
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy !== null || !overview}
              onClick={() => handleRun(true)}
              className="gap-1.5"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              {busy === "dry_run" ? "Validating…" : "Dry-Run Preview"}
            </Button>

            {failedJobs.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy !== null || !overview}
                onClick={() => handleRun(false)}
                className="gap-1.5 border-amber-500/40 text-amber-600 dark:text-amber-400"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry Failed Archive
              </Button>
            )}

            {!confirmLive ? (
              <Button
                type="button"
                size="sm"
                disabled={busy !== null || !overview || (overview?.totalEligible ?? 0) === 0}
                onClick={() => setConfirmLive(true)}
                className="gap-1.5"
              >
                <Play className="h-3.5 w-3.5" />
                Run Archive Now ({fmtNumber(overview?.totalEligible ?? 0)})
              </Button>
            ) : (
              <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                <span className="text-xs font-medium">
                  Archive {fmtNumber(overview?.totalEligible ?? 0)} completed record(s)?
                </span>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => handleRun(false)}
                  className="h-7 px-2.5 text-xs"
                >
                  {busy === "run" ? "Archiving…" : "Confirm"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => setConfirmLive(false)}
                  className="h-7 px-2 text-xs"
                >
                  Cancel
                </Button>
              </div>
            )}
          </div>
          {progress && progress.total > 0 && (
            <div className="w-full space-y-1 pt-1">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Processing {progress.label}…</span>
                <span className="tabular-nums font-semibold">
                  {progress.done} / {progress.total}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-200"
                  style={{ width: `${Math.min(100, (progress.done / progress.total) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Module-wise Counts Table */}
        <div className="rounded-2xl border border-border/70 bg-card/50 overflow-hidden">
          <div className="px-4 py-3 border-b border-border/60 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Module-wise Operational & Archive Breakdown</h2>
              <p className="text-xs text-muted-foreground">
                Evaluated against business cutoff {overview?.cutoffDate ?? "—"} (
                {overview?.timezone})
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="bg-muted/40 border-b border-border/60">
                <tr>
                  <th className="py-2.5 px-3 text-left font-semibold">Module</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Active</th>
                  <th className="py-2.5 px-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                    Protected Active
                  </th>
                  <th className="py-2.5 px-3 text-right font-semibold text-amber-600 dark:text-amber-400">
                    Eligible (Dry-Run)
                  </th>
                  <th className="py-2.5 px-3 text-right font-semibold text-sky-600 dark:text-sky-400">
                    Archived
                  </th>
                  <th className="py-2.5 px-3 text-left font-semibold">Status & Guardrails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {(overview?.modules ?? []).map((m) => (
                  <tr key={m.key} className="hover:bg-muted/20">
                    <td className="py-2.5 px-3 font-medium">
                      <div>{m.label}</div>
                      <div className="text-[10px] text-muted-foreground font-normal">
                        {m.eligibilityRule}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                      {fmtNumber(m.activeCount)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                      {fmtNumber(m.protectedActiveCount)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-amber-600 dark:text-amber-400 font-semibold">
                      {fmtNumber(m.eligibleCount)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-sky-600 dark:text-sky-400 font-semibold">
                      {fmtNumber(m.archivedCount)}
                    </td>
                    <td className="py-2.5 px-3 text-[11px]">
                      {m.hasArchivedAtColumn ? (
                        <span className="inline-flex rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-semibold">
                          Enabled
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-2 py-0.5 text-[10px] font-semibold">
                          Pending SQL Migration
                        </span>
                      )}
                      <div className="text-[10px] text-muted-foreground mt-0.5">
                        Never archives: {m.neverArchiveRule}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Month-wise Archived Counts & Execution Logs */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-border/70 bg-card/50 p-4 space-y-3">
            <h3 className="text-sm font-semibold">Month-wise Archived Record Counts</h3>
            {!overview?.monthBreakdown.length ? (
              <p className="text-xs text-muted-foreground">No archived months yet.</p>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-border/50 text-xs">
                {overview.monthBreakdown.map((mb) => (
                  <button
                    key={mb.month}
                    type="button"
                    onClick={() => setMonthFilter((prev) => (prev === mb.month ? "" : mb.month))}
                    className={cn(
                      "w-full py-2 px-2 flex items-center justify-between rounded hover:bg-muted/35 text-left cursor-pointer",
                      monthFilter === mb.month && "bg-primary/10 text-primary font-semibold",
                    )}
                  >
                    <span className="font-mono">{mb.month}</span>
                    <span className="tabular-nums font-semibold">
                      {fmtNumber(mb.count)} record(s)
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-border/70 bg-card/50 p-4 space-y-3">
            <h3 className="text-sm font-semibold">Archive Execution Logs</h3>
            {!overview?.logs.length ? (
              <p className="text-xs text-muted-foreground">
                No manual archive runs logged yet. Run Dry-Run Preview to verify eligibility.
              </p>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-border/50 text-xs">
                {overview.logs.map((log) => (
                  <div key={log.id} className="py-2 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-foreground">{log.summary}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {fmtStamp(log.createdAt)}
                        {log.actorEmail ? ` · ${log.actorEmail}` : ""}
                      </div>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize",
                        log.status === "succeeded"
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : log.status === "failed"
                            ? "bg-red-500/15 text-red-600 dark:text-red-400"
                            : "bg-sky-500/15 text-sky-600 dark:text-sky-400",
                      )}
                    >
                      {log.status.replace("_", " ")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Archived Records Explorer + Export + Restore */}
        <div className="rounded-2xl border border-border/70 bg-card/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">
                Archived Records ({fmtNumber(filteredArchived.length)})
              </h3>
              <p className="text-xs text-muted-foreground">
                Historical dashboards read these automatically; restore here only if an archived
                record needs active operational editing.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {selectedKeys.size > 0 && (
                <Button
                  type="button"
                  size="sm"
                  disabled={busy !== null}
                  onClick={handleBulkRestore}
                  className="gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore Selected ({selectedKeys.size})
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!filteredArchived.length}
                onClick={() =>
                  exportArchivedRecordsToExcel(filteredArchived, currentWorkspace?.slug)
                }
                className="gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                Export Archived Excel
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search reference, customer, model..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="h-8 rounded-lg border border-input bg-background px-2.5 text-xs"
            >
              <option value="">All Modules</option>
              {(overview?.modules ?? [])
                .filter((m) => m.hasArchivedAtColumn)
                .map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label} ({m.archivedCount})
                  </option>
                ))}
            </select>
            <Input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="h-8 text-xs"
            />
          </div>

          {!filteredArchived.length ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No archived records match the current filter.
            </p>
          ) : (
            <div className="max-h-96 overflow-auto rounded-xl border border-border/60">
              <table className="w-full text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-card/95 backdrop-blur border-b border-border/60">
                  <tr>
                    <th className="py-2 px-2 w-8 text-center">
                      <input
                        type="checkbox"
                        aria-label="Select visible archived records"
                        checked={
                          filteredArchived.length > 0 &&
                          filteredArchived
                            .slice(0, 100)
                            .every((r) => selectedKeys.has(`${r.module}::${r.id}`))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedKeys(
                              new Set(
                                filteredArchived.slice(0, 100).map((r) => `${r.module}::${r.id}`),
                              ),
                            );
                          } else {
                            setSelectedKeys(new Set());
                          }
                        }}
                      />
                    </th>
                    <th className="py-2 px-3 text-left font-semibold">Module</th>
                    <th className="py-2 px-3 text-left font-semibold">Reference</th>
                    <th className="py-2 px-3 text-left font-semibold">Record Date</th>
                    <th className="py-2 px-3 text-left font-semibold">Customer / Model</th>
                    <th className="py-2 px-3 text-left font-semibold">Status</th>
                    <th className="py-2 px-3 text-left font-semibold">Archived At</th>
                    <th className="py-2 px-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filteredArchived.slice(0, 100).map((rec) => {
                    const rowKey = `${rec.module}::${rec.id}`;
                    return (
                      <tr key={rowKey} className="hover:bg-muted/20">
                        <td className="py-2 px-2 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Select ${rec.reference}`}
                            checked={selectedKeys.has(rowKey)}
                            onChange={(e) => {
                              setSelectedKeys((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(rowKey);
                                else next.delete(rowKey);
                                return next;
                              });
                            }}
                          />
                        </td>
                        <td className="py-2 px-3">{rec.moduleLabel}</td>
                        <td className="py-2 px-3 font-mono">{rec.reference}</td>
                        <td className="py-2 px-3 tabular-nums">{rec.date}</td>
                        <td className="py-2 px-3">{rec.party}</td>
                        <td className="py-2 px-3 capitalize">{rec.status}</td>
                        <td className="py-2 px-3 tabular-nums text-muted-foreground">
                          {fmtStamp(rec.archivedAt)}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy !== null}
                            onClick={() => handleRestoreOne(rec.module, rec.id, rec.reference)}
                            className="h-7 px-2 text-xs gap-1"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Restore
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
