import type { ReactNode } from "react";
import { PERMISSIONS } from "@/lib/roles";
import { useMemo, useState } from "react";
import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Pencil, RefreshCw, ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopeRows } from "@/lib/scope";
import { PIPELINE_QUERY_KEYS } from "@/lib/stage-rollback";
import { newestFirst, cancelledLast } from "@/lib/list-order";
import {
  deleteWorkspaceCrudRow,
  fetchWorkspaceCrudRows,
  saveWorkspaceCrudRow,
  unwrap,
} from "@/services/database";


import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { DataTable, type DataTableColumn } from "@/components/app/DataTable";
import { useTableSort, type SortAccessors, type SortValue } from "@/hooks/use-table-sort";
import { AccessGuard } from "@/components/app/AccessGuard";
import { ConfirmDeleteButton } from "@/components/app/ConfirmDeleteButton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any> & { id: string };

export interface CrudColumn<T extends Row> {
  header: string;
  cell: (row: T) => ReactNode;
  /** Enables click-to-sort on this column. */
  sortValue?: (row: T) => SortValue;
}

export function CrudPage<T extends Row>({
  title,
  subtitle,
  icon,
  table,
  viewPerm,
  managePerm,
  columns,
  formInitial,
  renderForm,
  extraQueryKey,
  transformPayload,
  onAfterSave,
  headerActions,
  hideCreateButton,
  toolbar,
  transformRows,
  rowClassName,
  stableGroup,
  adminOnlyDelete,
  allowDelete,
  onBeforeDelete,
  onAfterDelete,
  summary,
}: {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  table: string;
  viewPerm: string;
  managePerm: string;
  columns: CrudColumn<T>[];
  formInitial: (row: T | null) => Record<string, unknown>;
  renderForm: (state: Record<string, unknown>, set: (patch: Record<string, unknown>) => void) => ReactNode;
  extraQueryKey?: unknown[];
  transformPayload?: (state: Record<string, unknown>) => Record<string, unknown>;
  onAfterSave?: (state: Record<string, unknown>, editing: T | null, createdId?: string | null) => Promise<void> | void;
  headerActions?: ReactNode;
  hideCreateButton?: boolean;
  toolbar?: ReactNode;
  transformRows?: (rows: T[]) => T[];
  rowClassName?: (row: T) => string;
  /** Keeps rows grouped after sorting (lower number first), e.g. inactive rows last. */
  stableGroup?: (row: T) => number;
  /** Restricts row deletion to workspace admins. */
  adminOnlyDelete?: boolean;
  /** Extra gate ANDed with the usual delete rules (e.g. admin/senior manager only). */
  allowDelete?: boolean;
  /** Runs before the row is deleted; throw to block the delete with a message. */
  onBeforeDelete?: (row: T) => Promise<void> | void;
  /** Runs after a successful delete, e.g. to roll the deal back a stage. */
  onAfterDelete?: (row: T) => Promise<void> | void;
  /** Rendered above the table with the rows currently visible after filtering. */
  summary?: (rows: T[]) => ReactNode;

}) {
  return (
    <AccessGuard require={viewPerm}>
      <Inner
        title={title}
        subtitle={subtitle}
        icon={icon}
        table={table}
        managePerm={managePerm}
        columns={columns}
        formInitial={formInitial}
        renderForm={renderForm}
        extraQueryKey={extraQueryKey}
        transformPayload={transformPayload}
        onAfterSave={onAfterSave}
        headerActions={headerActions}
        hideCreateButton={hideCreateButton}
        toolbar={toolbar}
        transformRows={transformRows}
        rowClassName={rowClassName}
        stableGroup={stableGroup}
        adminOnlyDelete={adminOnlyDelete}
        allowDelete={allowDelete}
        onBeforeDelete={onBeforeDelete}
        onAfterDelete={onAfterDelete}
        summary={summary}
      />
    </AccessGuard>
  );
}

function Inner<T extends Row>({
  title, subtitle, icon: Icon, table, managePerm, columns, formInitial, renderForm, extraQueryKey, transformPayload, onAfterSave, headerActions, hideCreateButton, toolbar, transformRows, rowClassName, stableGroup, adminOnlyDelete, allowDelete, onBeforeDelete, onAfterDelete, summary,
}: {
  title: string; subtitle?: string; icon: LucideIcon; table: string;
  managePerm: string; columns: CrudColumn<T>[];
  formInitial: (row: T | null) => Record<string, unknown>;
  renderForm: (state: Record<string, unknown>, set: (patch: Record<string, unknown>) => void) => ReactNode;
  extraQueryKey?: unknown[];
  transformPayload?: (state: Record<string, unknown>) => Record<string, unknown>;
  onAfterSave?: (state: Record<string, unknown>, editing: T | null, createdId?: string | null) => Promise<void> | void;
  headerActions?: ReactNode;
  hideCreateButton?: boolean;
  toolbar?: ReactNode;
  transformRows?: (rows: T[]) => T[];
  rowClassName?: (row: T) => string;
  stableGroup?: (row: T) => number;
  adminOnlyDelete?: boolean;
  allowDelete?: boolean;
  onBeforeDelete?: (row: T) => Promise<void> | void;
  onAfterDelete?: (row: T) => Promise<void> | void;
  summary?: (rows: T[]) => ReactNode;
}) {
  const { currentWorkspace, hasPermission, scope, isAdmin } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();
  const canManage = hasPermission(managePerm);
  // Use the matching "Delete" switch from Roles & Permissions when one exists.
  const deleteKey = managePerm.endsWith(".manage") ? managePerm.replace(/\.manage$/, ".delete") : null;
  const hasDeleteSwitch = !!deleteKey && PERMISSIONS.some((p) => p.key === deleteKey);
  const canDelete =
    (hasDeleteSwitch ? hasPermission(deleteKey!) : canManage && (!adminOnlyDelete || isAdmin)) &&
    allowDelete !== false;

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<T | null>(null);
  const [state, setState] = useState<Record<string, unknown>>({});
  const [page, setPage] = useState(1);

  const rows = useQuery({
    queryKey: [table, wsId, scope.level, scope.dealerId, scope.branchId, scope.employeeId ?? null, ...(extraQueryKey ?? [])],
    enabled: !!wsId,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      // The API caps a response at 1000 rows — page through so nothing is dropped.
      const data = unwrap(await fetchWorkspaceCrudRows<Record<string, unknown>>(table, wsId!));
      return scopeRows(data, scope) as unknown as T[];
    },
  });


  const upsert = useMutation({
    mutationFn: async () => {
      const base = transformPayload ? transformPayload(state) : state;
      const payload = { ...base, workspace_id: wsId };
      const saved = unwrap(await saveWorkspaceCrudRow(table, payload, editing?.id));
      const createdId = editing ? null : ((saved as { id: string } | null)?.id ?? null);
      if (onAfterSave) await onAfterSave(state, editing, createdId);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [table, wsId] });
      qc.invalidateQueries({ queryKey: ["dashboard-counts", wsId] });
      setOpen(false);
      setEditing(null);
      toast.success("Saved");
    },
    onError: (e) => {
      const msg = e instanceof Error ? e.message : "Failed";
      toast.error(
        msg.includes("employees_workspace_email_unique")
          ? "This email is already used by another employee in this company."
          : msg,
      );
    },
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const row = (rows.data ?? []).find((r) => r.id === id) ?? null;
      if (row && onBeforeDelete) await onBeforeDelete(row);
      unwrap(await deleteWorkspaceCrudRow(table, id));
      if (row && onAfterDelete) await onAfterDelete(row);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [table, wsId] });
      qc.invalidateQueries({ queryKey: ["dashboard-counts", wsId] });
      for (const key of PIPELINE_QUERY_KEYS) qc.invalidateQueries({ queryKey: key });
      toast.success("Deleted");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  function openNew() { setEditing(null); setState(formInitial(null)); setOpen(true); }
  function openEdit(row: T) { setEditing(row); setState(formInitial(row)); setOpen(true); }

  const accessors: SortAccessors<T> = {};
  columns.forEach((c, i) => {
    if (c.sortValue) accessors[`col-${i}`] = c.sortValue;
  });
  const { sort, toggleSort, sortRows } = useTableSort<T>(accessors);

  const fetched = useMemo(() => rows.data ?? [], [rows.data]);
  const visibleRows = useMemo(() => {
    const filtered = transformRows ? transformRows(fetched) : fetched;
    // Default order: newest document date first; column sorting layers on top of it.
    let ordered = sortRows(newestFirst(filtered));
    if (stableGroup) {
      ordered = ordered
        .map((r, i) => ({ r, i, g: stableGroup(r) }))
        .sort((a, b) => (a.g === b.g ? a.i - b.i : a.g - b.g))
        .map((x) => x.r);
    } else if (ordered.some((r) => "status" in r)) {
      // Cancelled / voided rows always sink to the bottom.
      ordered = cancelledLast(ordered);
    }
    return ordered;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetched, transformRows, sort, stableGroup]);

  const PAGE_SIZE = 100;
  const totalPages = Math.max(1, Math.ceil(visibleRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () =>
      visibleRows.length > PAGE_SIZE
        ? visibleRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
        : visibleRows,
    [visibleRows, safePage],
  );

  const tableColumns: DataTableColumn[] = [
    ...columns.map((c, i) => ({ label: c.header, sortKey: c.sortValue ? `col-${i}` : undefined })),
    ...(canManage ? [{ label: "Actions" }] : []),
  ];

  const isColdLoading = rows.isLoading && !rows.data;

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {headerActions}
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              disabled={rows.isFetching}
              onClick={() => {
                void qc.invalidateQueries({ queryKey: [table, wsId] });
              }}
              title={`Refresh ${title}`}
              aria-label={`Refresh ${title}`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rows.isFetching ? "animate-spin" : ""}`} />
            </Button>
            {canManage && !hideCreateButton && (
              <Button onClick={openNew} className="bg-gradient-primary text-white shadow-glow">
                <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Add</span>
              </Button>
            )}
          </div>
        }
      />
      <div className="p-4 sm:p-6 space-y-4">
        {toolbar}
        {summary?.(visibleRows)}
        {isColdLoading ? (
          <div className="glass rounded-2xl p-4 shadow-card space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-9 w-full rounded-lg bg-muted/60 animate-pulse" />
            ))}
          </div>
        ) : (rows.data?.length ?? 0) === 0 ? (
          <EmptyState icon={Icon} title={`No ${title.toLowerCase()} yet`} description={canManage ? `Add your first ${title.toLowerCase().replace(/s$/, "")}.` : undefined} action={
            canManage ? <Button onClick={openNew} className="bg-gradient-primary text-white"><Plus className="h-4 w-4" /> Add</Button> : undefined
          } />
        ) : visibleRows.length === 0 ? (
          <div className="text-sm text-muted-foreground">No {title.toLowerCase()} match these filters.</div>
        ) : (
          <>
            <DataTable columns={tableColumns} sort={sort} onSortChange={toggleSort}>
              {pagedRows.map((r) => (
                <tr key={r.id} className={`border-b border-glass-border/60 last:border-0 ${rowClassName?.(r) ?? ""}`}>
                  {columns.map((c, i) => (
                    <td key={i} className="px-4 py-3">{c.cell(r)}</td>
                  ))}
                  {canManage && (
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(r)}><Pencil className="h-4 w-4" /></Button>
                        {canDelete && <ConfirmDeleteButton onConfirm={() => del.mutate(r.id)} />}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </DataTable>
            {totalPages > 1 && (
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, visibleRows.length)} of {visibleRows.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Prev
                  </Button>
                  <span className="tabular-nums px-1">
                    {safePage} / {totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${title.replace(/s$/, "")}` : `New ${title.replace(/s$/, "")}`}</DialogTitle>
            <DialogDescription>{editing ? "Update the details below." : `Add a new entry.`}</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); upsert.mutate(); }} className="space-y-3">
            {renderForm(state, (patch) => setState((s) => ({ ...s, ...patch })))}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={upsert.isPending} className="bg-gradient-primary text-white">
                {upsert.isPending ? "…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
