import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History, ChevronDown, ChevronRight, Download } from "lucide-react";
import { pagedSelect, unwrap } from "@/services/database";
import { PageHeader } from "@/components/app/PageHeader";
import { AccessGuard } from "@/components/app/AccessGuard";
import { DataTable } from "@/components/app/DataTable";
import { EmptyState } from "@/components/app/EmptyState";
import { useTableSort } from "@/hooks/use-table-sort";
import { useWorkspace } from "@/hooks/use-workspace";
import { useWorkspaceFormat, formatDate as fmtDateTz, formatTime as fmtTimeTz } from "@/lib/format";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/c/$slug/sales/audit")({
  head: () => ({
    meta: [
      { title: "Audit history — Smart Work Plus" },
      { name: "description", content: "Who changed or removed invoices, insurance and registration records, and what changed." },
      { property: "og:title", content: "Audit history — Smart Work Plus" },
      { property: "og:description", content: "Who changed or removed invoices, insurance and registration records, and what changed." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AccessGuard require="audit.view">
      <AuditHistoryPage />
    </AccessGuard>
  ),
});

interface AuditRow {
  id: string;
  table_name: string;
  record_id: string | null;
  record_number: string | null;
  customer_name: string | null;
  dealer_id: string | null;
  location_id: string | null;
  action: string;
  changed_fields: Record<string, unknown> | null;
  actor_user_id: string | null;
  actor_label: string | null;
  reason: string | null;
  created_at: string;
}

const TYPE_LABELS: Record<string, string> = {
  sales_invoices: "Invoice",
  sales_insurances: "Insurance",
  sales_registrations: "Registration",
};

const ACTION_LABELS: Record<string, string> = {
  update: "Changed",
  delete: "Removed",
};

const ACTION_CLASS: Record<string, string> = {
  update: "bg-muted text-foreground",
  delete: "bg-destructive/10 text-destructive",
};

/** Field keys that are noise in a human-readable change list. */
const HIDDEN_KEYS = new Set(["id", "workspace_id", "created_at", "updated_at"]);

function prettyKey(k: string) {
  return k
    .replace(/_id$/, "")
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}

function prettyValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

interface Change {
  key: string;
  from?: unknown;
  to?: unknown;
  single?: unknown;
}

function changesOf(row: AuditRow, nameOf: (id: string | null | undefined) => string | null): Change[] {
  const cf = row.changed_fields ?? {};
  const snapshot = (cf as { __row?: Record<string, unknown> }).__row;
  const label = (key: string, value: unknown) =>
    key.endsWith("_id") && typeof value === "string" ? (nameOf(value) ?? value) : value;

  if (snapshot) {
    return Object.entries(snapshot)
      .filter(([k, v]) => !HIDDEN_KEYS.has(k) && v !== null && v !== "")
      .map(([k, v]) => ({ key: k, single: label(k, v) }));
  }
  return Object.entries(cf)
    .filter(([k]) => !HIDDEN_KEYS.has(k))
    .map(([k, v]) => {
      const pair = v as { from?: unknown; to?: unknown };
      return { key: k, from: label(k, pair?.from), to: label(k, pair?.to) };
    });
}

function summaryOf(row: AuditRow): string {
  const cf = row.changed_fields ?? {};
  if ((cf as { __row?: unknown }).__row) {
    return row.action === "delete" ? "Record removed" : "Record created";
  }
  const keys = Object.keys(cf).filter((k) => !HIDDEN_KEYS.has(k));
  if (!keys.length) return "—";
  return keys.slice(0, 3).map(prettyKey).join(", ") + (keys.length > 3 ? ` +${keys.length - 3} more` : "");
}

function AuditHistoryPage() {
  const { currentWorkspace } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { formatDate } = useWorkspaceFormat();
  const { dealers, branchesByDealer, byId } = useLocations(wsId);

  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [action, setAction] = useState("");
  const [dealer, setDealer] = useState("");
  const [branch, setBranch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());

  const nameOf = (id: string | null | undefined) =>
    (id ? (byId?.get(id)?.name ?? null) : null);

  const eventsQ = useQuery({
    enabled: !!wsId,
    queryKey: ["audit-events", wsId],
    queryFn: async () =>
      unwrap(
        await pagedSelect<AuditRow>({
          table: "audit_events",
          columns:
            "id, table_name, record_id, record_number, customer_name, dealer_id, location_id, action, changed_fields, actor_user_id, actor_label, reason, created_at",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: [
            { column: "created_at", ascending: false },
            { column: "id", ascending: true },
          ],
          label: "audit-events",
        }),
      ),
  });

  const sorter = useTableSort<AuditRow>({
    when: (r) => r.created_at,
    who: (r) => r.actor_label ?? "",
    action: (r) => ACTION_LABELS[r.action] ?? r.action,
    type: (r) => TYPE_LABELS[r.table_name] ?? r.table_name,
    record: (r) => r.record_number ?? "",
  });

  const branchOptions = dealer ? (branchesByDealer.get(dealer) ?? []) : [];

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = (eventsQ.data ?? []).filter((r) => {
      if (type && r.table_name !== type) return false;
      if (action && r.action !== action) return false;
      if (dealer && r.dealer_id !== dealer) return false;
      if (branch && r.location_id !== branch) return false;
      const day = fmtDateTz(r.created_at, "yyyy-MM-dd");
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (!term) return true;
      return [r.record_number, r.customer_name, r.actor_label, r.reason]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
    return sorter.sortRows(list);
  }, [eventsQ.data, q, type, action, dealer, branch, from, to, sorter]);

  function exportCsv() {
    const head = ["When", "Who", "Action", "Type", "Record", "Customer", "Dealer", "Branch", "What changed", "Reason"];
    const lines = rows.map((r) => [
      `${fmtDateTz(r.created_at)} ${fmtTimeTz(r.created_at)}`,
      r.actor_label ?? "System / data sync",
      ACTION_LABELS[r.action] ?? r.action,
      TYPE_LABELS[r.table_name] ?? r.table_name,
      r.record_number ?? "",
      r.customer_name ?? "",
      nameOf(r.dealer_id) ?? "",
      nameOf(r.location_id) ?? "",
      summaryOf(r),
      r.reason ?? "",
    ]);
    const csv = [head, ...lines]
      .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function toggle(id: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div>
      <PageHeader
        title="Audit history"
        subtitle="Who changed or removed invoices, insurance and registration records"
        actions={
          <Button size="sm" variant="outline" onClick={exportCsv} disabled={!rows.length}>
            <Download className="h-4 w-4" /> Export
          </Button>
        }
      />
      <div className="p-4 sm:p-6 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <Input placeholder="Search record / customer / user" value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={type} onChange={(e) => setType(e.target.value)} className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm">
            <option value="">All record types</option>
            <option value="sales_invoices">Invoice</option>
            <option value="sales_insurances">Insurance</option>
            <option value="sales_registrations">Registration</option>
          </select>
          <select value={action} onChange={(e) => setAction(e.target.value)} className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm">
            <option value="">All actions</option>
            <option value="update">Changed</option>
            <option value="delete">Removed</option>
          </select>
          <select
            value={dealer}
            onChange={(e) => { setDealer(e.target.value); setBranch(""); }}
            className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm"
          >
            <option value="">All Dealers</option>
            {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
          </select>
          <select value={branch} onChange={(e) => setBranch(e.target.value)} className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-sm">
            <option value="">All Branches</option>
            {branchOptions.map((b) => <option key={b.id} value={b.id}>{locationLabel(b)}</option>)}
          </select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        </div>

        <div className="text-xs text-muted-foreground">{rows.length} event{rows.length === 1 ? "" : "s"}</div>

        {eventsQ.isLoading ? (
          <div className="text-sm text-muted-foreground p-6">Loading audit history…</div>
        ) : rows.length === 0 ? (
          <EmptyState icon={History} title="No audit events" description="Changes and removals on invoices, insurance and registrations will appear here." />
        ) : (
          <DataTable
            sort={sorter.sort}
            onSortChange={sorter.toggleSort}
            columns={[
              { label: "" },
              { label: "When", sortKey: "when" },
              { label: "Who", sortKey: "who" },
              { label: "Action", sortKey: "action" },
              { label: "Type", sortKey: "type" },
              { label: "Record", sortKey: "record" },
              { label: "What changed" },
            ]}
          >
            {rows.map((r) => {
              const isOpen = open.has(r.id);
              const changes = changesOf(r, nameOf);
              return (
                <Fragment key={r.id}>
                  <tr className="border-b border-glass-border/60 hover:bg-muted/40">
                    <td className="px-2 py-3">
                      <button type="button" onClick={() => toggle(r.id)} aria-label={isOpen ? "Hide details" : "Show details"} className="text-muted-foreground hover:text-foreground">
                        {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      <div>{formatDate(r.created_at)}</div>
                      <div className="text-muted-foreground">{fmtTimeTz(r.created_at)}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">{r.actor_label ?? "System / data sync"}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${ACTION_CLASS[r.action] ?? "bg-muted"}`}>
                        {ACTION_LABELS[r.action] ?? r.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">{TYPE_LABELS[r.table_name] ?? r.table_name}</td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs">{r.record_number ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">{r.customer_name ?? ""}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{summaryOf(r)}</td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-glass-border/60 bg-muted/20">
                      <td />
                      <td colSpan={6} className="px-4 py-3">
                        {r.reason && <div className="mb-2 text-xs text-muted-foreground">Reason: {r.reason}</div>}
                        {(nameOf(r.dealer_id) || nameOf(r.location_id)) && (
                          <div className="mb-2 text-xs text-muted-foreground">
                            {[nameOf(r.dealer_id), nameOf(r.location_id)].filter(Boolean).join(" · ")}
                          </div>
                        )}
                        {changes.length === 0 ? (
                          <div className="text-xs text-muted-foreground">No field details recorded.</div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
                            {changes.map((c) => (
                              <div key={c.key} className="text-xs flex flex-wrap gap-1">
                                <span className="text-muted-foreground">{prettyKey(c.key)}:</span>
                                {"single" in c && c.single !== undefined ? (
                                  <span className="font-medium">{prettyValue(c.single)}</span>
                                ) : (
                                  <>
                                    <span className="line-through text-muted-foreground">{prettyValue(c.from)}</span>
                                    <span>→</span>
                                    <span className="font-medium">{prettyValue(c.to)}</span>
                                  </>

                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </DataTable>
        )}
      </div>
    </div>
  );
}
