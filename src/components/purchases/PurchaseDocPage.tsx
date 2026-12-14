import { useState, useMemo, useRef, useEffect, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Printer, ArrowRight, Check, X, FileText } from "lucide-react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import {
  createPurchaseDoc,
  deletePurchaseDoc,
  getAuthUser,
  insertMany,
  listPurchaseDocItems,
  listPurchaseDocs,
  replacePurchaseDocItems,
  selectByIds,
  selectMany,
  unwrap,
  updatePurchaseDoc,
} from "@/services/database";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, type DataTableColumn } from "@/components/app/DataTable";
import { EmptyState } from "@/components/app/EmptyState";
import { PageHeader } from "@/components/app/PageHeader";
import { TextField, TextArea } from "@/components/app/FormFields";
import { useWorkspace } from "@/hooks/use-workspace";
import { useWorkspaceFormat } from "@/lib/format";
import { useLocations, locationLabel, shortLocationLabel } from "@/components/app/DealerBranchFields";
import { ConfirmDeleteButton } from "@/components/app/ConfirmDeleteButton";
import { useTableSort } from "@/hooks/use-table-sort";
import {
  DOCS, type DocType, type LineItem, useDealerScope, generateNumber,
  useApprovalConfig, resolveApprovers, useProfileMap,
} from "@/lib/purchases";
import { LineItemsEditor } from "@/components/purchases/LineItemsEditor";
import { StatusBadge } from "@/components/purchases/StatusBadge";

interface DocRow {
  id: string;
  workspace_id: string;
  dealer_id: string;
  number: string;
  status: string;
  date?: string;
  planned_date?: string;
  supplier?: string | null;
  carrier?: string | null;
  period?: string | null;
  remark?: string | null;
  notes?: string | null;
  received_at?: string | null;
  created_by?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  purchase_request_id?: string | null;
  purchase_order_id?: string | null;
  load_plan_id?: string | null;
  qty_total?: number;
}

export function PurchaseDocPage({ docType, extraFieldsInitial, renderExtraFields, showLoadPrevious, headerExtraActions }: {
  docType: DocType;
  extraFieldsInitial: (row: DocRow | null) => Record<string, unknown>;
  renderExtraFields: (s: Record<string, unknown>, set: (patch: Record<string, unknown>) => void, ctx?: { takenPeriods: Set<string>; isEditing: boolean }) => ReactNode;
  showLoadPrevious?: boolean;
  headerExtraActions?: ReactNode;
}) {
  const meta = DOCS[docType];
  const { currentWorkspace, hasPermission, role, isPlatformAdmin } = useWorkspace();
  const navigate = useNavigate();
  const routeParams = useParams({ strict: false }) as { slug?: string };
  const routeSlug = currentWorkspace?.slug ?? routeParams.slug ?? "";
  const { formatDate } = useWorkspaceFormat();
  const wsId = currentWorkspace?.id;
  const { dealerId, setDealerId } = useDealerScope(wsId);
  const { dealers, byId } = useLocations(wsId);
  const qc = useQueryClient();
  const approvalCfg = useApprovalConfig(wsId);

  const canManage = hasPermission(meta.managePerm);
  const canApprove = hasPermission(meta.approvePerm);

  // ---- Data ----
  const rowsQ = useQuery({
    queryKey: [meta.table, wsId, dealerId],
    enabled: !!wsId,
    queryFn: async () => {
      const docs = unwrap(
        await listPurchaseDocs<DocRow>(meta.table, wsId!, {
          filters: dealerId ? [{ op: "eq", column: "dealer_id", value: dealerId }] : undefined,
          orderBy: { column: "created_at", ascending: false },
        }),
      );
      const ids = docs.map((r) => r.id);
      if (ids.length === 0) return docs;

      const itemData = unwrap(
        await selectByIds<Record<string, unknown>>({
          table: meta.itemsTable,
          columns: `${meta.itemsFk}, quantity`,
          column: meta.itemsFk,
          ids,
        }),
      );

      const totals = new Map<string, number>();
      for (const it of itemData) {
        const docId = it[meta.itemsFk] as string | undefined;
        if (!docId) continue;
        totals.set(docId, (totals.get(docId) ?? 0) + Number(it.quantity ?? 0));
      }

      return docs.map((r) => ({ ...r, qty_total: totals.get(r.id) ?? 0 }));
    },
  });

  const profileIds: (string | null | undefined)[] = (rowsQ.data ?? []).flatMap((r) => [r.created_by, r.approved_by]);
  const profileMap = useProfileMap(profileIds);

  // ---- Dialog state ----
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<DocRow | null>(null);
  const [items, setItems] = useState<LineItem[]>([]);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [dialogDealerId, setDialogDealerId] = useState<string>("");
  const [loadFromId, setLoadFromId] = useState<string>("");

  // Previous requests for this dealer (for "Load from previous" + approved-period blocking)
  const prevReqsQ = useQuery({
    queryKey: ["purchase_requests-prev", wsId, dialogDealerId],
    enabled: !!wsId && !!dialogDealerId && open && showLoadPrevious === true,
    queryFn: async () =>
      unwrap(
        await selectMany<{ id: string; number: string; period: string | null; status: string; created_at: string }>({
          table: "purchase_requests",
          columns: "id, number, period, status, created_at",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "eq", column: "dealer_id", value: dialogDealerId },
          ],
          orderBy: { column: "created_at", ascending: false },
          limit: 20,
        }),
      ),
  });

  const takenPeriods = useMemo(() => {
    const s = new Set<string>();
    (prevReqsQ.data ?? []).forEach((r) => {
      if (r.period && r.status === "approved" && (!editing || editing.id !== r.id)) {
        s.add(r.period);
      }
    });
    return s;
  }, [prevReqsQ.data, editing]);

  const previousOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: { value: string; label: string; period: string }[] = [];
    for (const r of prevReqsQ.data ?? []) {
      if (!r.period || seen.has(r.period)) continue;
      seen.add(r.period);
      out.push({ value: r.id, label: `${r.number} · ${formatPeriodLabel(r.period)} · ${r.status}`, period: r.period });
      if (out.length >= 4) break;
    }
    return out;
  }, [prevReqsQ.data]);

  const availablePeriodLabel = useMemo(() => previousOptions.map((o) => formatPeriodLabel(o.period)).join(", "), [previousOptions]);

  useEffect(() => {
    if (docType !== "request" || editing || !open) return;
    const currentPeriod = String(form.period ?? "");
    if (!currentPeriod || !takenPeriods.has(currentPeriod)) return;
    const nextPeriod = nextAvailablePeriod(takenPeriods);
    if (nextPeriod && nextPeriod !== currentPeriod) {
      setForm((s) => ({ ...s, period: nextPeriod }));
    }
  }, [docType, editing, form.period, open, takenPeriods]);

  async function handleLoadPrevious(reqId: string) {
    if (!reqId) return;
    const res = await listPurchaseDocItems<LineItem>("purchase_request_items", DOCS.request.itemsFk, reqId);
    if (!res.ok) { toast.error(res.error?.message ?? "Failed"); return; }
    const loaded = (res.data ?? []).map((it) => ({
      product_id: it.product_id,
      vehicle_model_id: it.vehicle_model_id,
      vehicle_variant_id: it.vehicle_variant_id,
      colour_id: it.colour_id,
      quantity: Number(it.quantity ?? 0),
      note: it.note ?? "",
    }));
    setItems(loaded);
    toast.success(`Loaded ${loaded.length} item(s). Adjust quantities as needed.`);
  }

  function openNew(preset?: { fromDoc?: DocRow; fromItems?: LineItem[] }) {
    setEditing(null);
    setLoadFromId("");
    setDialogDealerId(preset?.fromDoc?.dealer_id ?? dealerId ?? dealers[0]?.id ?? "");
    setForm(extraFieldsInitial(null));
    setItems(preset?.fromItems ?? []);
    setOpen(true);
  }

  async function openEdit(row: DocRow) {
    setEditing(row);
    setLoadFromId("");
    setDialogDealerId(row.dealer_id);
    setForm(extraFieldsInitial(row));
    const res = await listPurchaseDocItems<LineItem>(meta.itemsTable, meta.itemsFk, row.id);
    setItems(res.data ?? []);
    setOpen(true);
  }

  const upsert = useMutation({
    mutationFn: async () => {
      if (!wsId) throw new Error("No workspace");
      if (!dialogDealerId) throw new Error("Select a dealer");
      if (docType === "request" && !editing && takenPeriods.has(String(form.period ?? ""))) {
        throw new Error("An approved purchase request for this dealer and period already exists.");
      }
      const cleanItems = items.filter((it) => it.product_id);
      if (cleanItems.length === 0) throw new Error("Add at least one item with a product");

      const payload: Record<string, unknown> = {
        ...form,
        workspace_id: wsId,
        dealer_id: dialogDealerId,
      };

      let docId: string;
      if (editing) {
        unwrap(await updatePurchaseDoc(meta.table, editing.id, payload));
        docId = editing.id;
      } else {
        const number = await generateNumber(wsId, dialogDealerId, docType);
        payload.number = number;
        const userRes = await getAuthUser();
        payload.created_by = userRes.data?.id;
        const created = unwrap(await createPurchaseDoc(meta.table, payload));
        if (!created?.id) throw new Error("Failed to create document");
        docId = created.id;
      }

      const itemRows = cleanItems.map((it) => ({
        [meta.itemsFk]: docId,
        workspace_id: wsId,
        product_id: it.product_id,
        vehicle_model_id: it.vehicle_model_id,
        vehicle_variant_id: it.vehicle_variant_id,
        colour_id: it.colour_id,
        quantity: Number(it.quantity ?? 0),
        note: it.note ?? null,
      }));
      if (editing) {
        unwrap(await replacePurchaseDocItems(meta.itemsTable, meta.itemsFk, docId, itemRows));
      } else if (itemRows.length > 0) {
        unwrap(await insertMany({ table: meta.itemsTable, rows: itemRows }));
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [meta.table, wsId] });
      qc.invalidateQueries({ queryKey: ["dashboard-counts", wsId] });
      setOpen(false);
      setEditing(null);
      toast.success("Saved");
    },
    onError: (e: unknown) => {
      const err = e as { code?: string; message?: string };
      if (err?.code === "23505" && docType === "request") {
        toast.error("An approved purchase request for this dealer and period already exists.");
        return;
      }
      toast.error(err?.message ?? "Failed");
    },
  });

  const changeStatus = useMutation({
    mutationFn: async ({ id, status, isApprove }: { id: string; status: string; isApprove?: boolean }) => {
      const patch: Record<string, unknown> = { status };
      if (isApprove) {
        const userRes = await getAuthUser();
        patch.approved_by = userRes.data?.id;
        patch.approved_at = new Date().toISOString();
      }
      if (docType === "purchase" && status === "received") {
        patch.received_at = new Date().toISOString();
      }
      unwrap(await updatePurchaseDoc(meta.table, id, patch));
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: [meta.table, wsId] });
      qc.invalidateQueries({ queryKey: ["stocks"] });
      qc.invalidateQueries({ queryKey: ["stock_ledger"] });
      toast.success(v.isApprove ? "Approved" : "Updated");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      unwrap(await deletePurchaseDoc(meta.table, id));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [meta.table, wsId] });
      toast.success("Deleted");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  // Approver check for current user
  const approversForDialog = useMemo(
    () => resolveApprovers(approvalCfg.data, dialogDealerId || null, docType),
    [approvalCfg.data, dialogDealerId, docType],
  );
  const userIsApprover = useMemo(() => {
    if (isPlatformAdmin || role === "admin") return true;
    if (!role) return false;
    return approversForDialog.length === 0 || approversForDialog.includes(role);
  }, [approversForDialog, role, isPlatformAdmin]);

  function canApproveRow(r: DocRow) {
    if (!canApprove) return false;
    if (isPlatformAdmin || role === "admin") return true;
    const roles = resolveApprovers(approvalCfg.data, r.dealer_id, docType);
    if (!role) return false;
    return roles.length === 0 || roles.includes(role);
  }

  // Copy items into next-stage
  async function convertToNext(row: DocRow, toType: DocType) {
    const res = await listPurchaseDocItems<LineItem>(meta.itemsTable, meta.itemsFk, row.id);
    const carried = (res.data ?? []).map((it) => ({
      product_id: it.product_id,
      vehicle_model_id: it.vehicle_model_id,
      vehicle_variant_id: it.vehicle_variant_id,
      colour_id: it.colour_id,
      quantity: Number(it.quantity ?? 0),
      note: it.note ?? "",
    }));
    // Build parent-link source ids based on the new flow:
    //   request → load_plan → order → purchase
    // Carry through ancestor ids so lineage is preserved.
    const source: Record<string, string | null> = {
      purchase_request_id: null,
      load_plan_id: null,
      purchase_order_id: null,
    };
    if (docType === "request") {
      source.purchase_request_id = row.id;
    } else if (docType === "load_plan") {
      source.load_plan_id = row.id;
      source.purchase_request_id = row.purchase_request_id ?? null;
    } else if (docType === "order") {
      source.purchase_order_id = row.id;
      source.load_plan_id = row.load_plan_id ?? null;
      source.purchase_request_id = row.purchase_request_id ?? null;
    }
    try {
      sessionStorage.setItem("swp:purchases-carry", JSON.stringify({
        fromType: docType,
        toType,
        dealerId: row.dealer_id,
        items: carried,
        source,
      }));
    } catch { /* ignore */ }
    setDealerId(row.dealer_id);
    const nextPath = DOCS[toType].path;
    const slugSegment = routeSlug || window.location.pathname.split("/")[2] || "";
    void navigate({
      to: `/c/${slugSegment}/purchases/${nextPath}`,
      search: { carry: "1" } as never,
    });
  }


  // Pull carry-over when landing on the page
  useMemoOnce(() => {
    if (typeof window === "undefined") return;
    const search = new URLSearchParams(window.location.search);
    if (search.get("carry") !== "1") return;
    try {
      const raw = sessionStorage.getItem("swp:purchases-carry");
      if (!raw) return;
      const parsed = JSON.parse(raw) as { toType: DocType; dealerId: string; items: LineItem[]; source: Record<string, string | null> };
      if (parsed.toType !== docType) return;
      sessionStorage.removeItem("swp:purchases-carry");
      // Wait one tick to ensure workspace is loaded
      setTimeout(() => {
        setDialogDealerId(parsed.dealerId);
        setEditing(null);
        setForm({ ...extraFieldsInitial(null), ...parsed.source });
        setItems(parsed.items);
        setOpen(true);
      }, 50);
      // Clean URL
      const url = new URL(window.location.href);
      url.searchParams.delete("carry");
      window.history.replaceState({}, "", url.toString());
    } catch { /* ignore */ }
  });

  const sorter = useTableSort<DocRow & { qty_total?: number }>({
    number: (r) => r.number,
    dealer: (r) => shortLocationLabel(r.dealer_id, byId, ""),
    date: (r) => r.date ?? r.planned_date ?? "",
    extra: (r) => r.period ?? r.supplier ?? r.carrier ?? "",
    qty: (r) => Number(r.qty_total ?? 0),
    by: (r) => profileMap.data?.get(r.created_by ?? "") ?? "",
    status: (r) => r.status,
  });

  return (
    <div>
      <PageHeader
        title={meta.label}
        subtitle={dealerId ? `Dealer: ${shortLocationLabel(dealerId, byId, "—")}` : "All dealers"}
        actions={
          <div className="flex items-center gap-2">
            {headerExtraActions}
            {canManage ? (
              <Button onClick={() => openNew()} className="bg-gradient-primary text-white shadow-glow">
                <Plus className="h-4 w-4" /> New
              </Button>
            ) : null}
          </div>
        }
      />
      <div className="p-4 sm:p-6">


      {rowsQ.isLoading ? (
        <div className="text-sm text-muted-foreground">Loading…</div>
      ) : (rowsQ.data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={FileText}
          title={`No ${meta.label.toLowerCase()} yet`}
          description={canManage ? `Create the first ${meta.singular.toLowerCase()}.` : undefined}
          action={canManage ? <Button onClick={() => openNew()} className="bg-gradient-primary text-white"><Plus className="h-4 w-4" /> New</Button> : undefined}
        />
      ) : (
        <DataTable columns={docColumns(docType)} sort={sorter.sort} onSortChange={sorter.toggleSort}>
          {sorter.sortRows(rowsQ.data ?? []).map((r) => {
            const nextType = nextStageOf(docType);
            const isApproved = r.status === "approved";
            
            const showConvert = !!nextType && isApproved;

            const showApprove = canApproveRow(r) && r.status === "submitted";
            return (
              <tr key={r.id} className="border-b border-glass-border/60 last:border-0">
                <td className="px-4 py-2.5 font-mono text-xs">{r.number}</td>
                <td className="px-4 py-2.5 text-xs">{shortLocationLabel(r.dealer_id, byId, "—")}</td>
                <td className="px-4 py-2.5 text-xs">{formatDate(r.date ?? r.planned_date ?? "")}</td>
                {docType === "request" && <td className="px-4 py-2.5 text-xs">{r.period ?? "—"}</td>}
                {docType === "order" && <td className="px-4 py-2.5 text-xs">{r.supplier ?? "—"}</td>}
                {docType === "load_plan" && <td className="px-4 py-2.5 text-xs">{r.carrier ?? "—"}</td>}
                {docType === "purchase" && <td className="px-4 py-2.5 text-xs">{r.supplier ?? "—"}</td>}
                <td className="px-4 py-2.5 text-xs text-right">{Number(r.qty_total ?? 0).toLocaleString()}</td>
                <td className="px-4 py-2.5 text-xs">
                  {profileMap.data?.get(r.created_by ?? "") ?? "—"}
                </td>
                <td className="px-4 py-2.5"><StatusBadge status={r.status} /></td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center justify-end gap-1">
                    <Link
                      to="/c/$slug/purchases/$type/$id/print"
                      params={{ slug: window.location.pathname.split("/")[2] ?? "", type: docType, id: r.id }}
                      target="_blank"
                    >
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="Print">
                        <Printer className="h-4 w-4" />
                      </Button>
                    </Link>
                    {canManage && r.status === "draft" && (
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="Submit"
                        onClick={() => changeStatus.mutate({ id: r.id, status: "submitted" })}>
                        <FileText className="h-4 w-4" />
                      </Button>
                    )}
                    {showApprove && (
                      <>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-emerald-600" title="Approve"
                          onClick={() => changeStatus.mutate({ id: r.id, status: "approved", isApprove: true })}>
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" title="Reject"
                          onClick={() => changeStatus.mutate({ id: r.id, status: "rejected" })}>
                          <X className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                    {docType === "load_plan" && r.status === "approved" && canManage && (
                      <Button variant="ghost" size="icon" className="h-8 w-8" title="Mark dispatched"
                        onClick={() => changeStatus.mutate({ id: r.id, status: "dispatched" })}>
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    )}
                    {docType === "purchase" && canManage && r.status !== "received" && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-emerald-600" title="Mark received (posts to stock)"
                        onClick={() => changeStatus.mutate({ id: r.id, status: "received" })}>
                        <Check className="h-4 w-4" />
                      </Button>
                    )}
                    {showConvert && canManage && nextType && (
                      <Button variant="outline" size="sm" className="h-8" onClick={() => convertToNext(r, nextType)}>
                        <ArrowRight className="h-3.5 w-3.5" /> {DOCS[nextType].singular}
                      </Button>
                    )}
                    {canManage && (
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(r)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                    {canManage && (
                      <ConfirmDeleteButton
                        title="Delete document"
                        description="This will reverse any stock posting."
                        onConfirm={() => del.mutate(r.id)}
                      />
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </DataTable>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${meta.singular}` : `New ${meta.singular}`}</DialogTitle>
            <DialogDescription>
              {editing ? `Update details. Approvers: ${approversForDialog.join(", ") || "any admin"}.` :
                `Create a new ${meta.singular.toLowerCase()}. Number is generated automatically.`}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); upsert.mutate(); }} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Dealer *</label>
                <select
                  className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                  value={dialogDealerId}
                  onChange={(e) => setDialogDealerId(e.target.value)}
                  required
                >
                  <option value="">—</option>
                  {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
                </select>
              </div>
              {renderExtraFields(form, (patch) => setForm((s) => ({ ...s, ...patch })), { takenPeriods, isEditing: !!editing })}
            </div>
            {showLoadPrevious && !editing && dialogDealerId && (
              <div className="rounded-md border border-glass-border/60 bg-muted/30 p-3 space-y-1.5">
                <label className="text-sm font-medium">Load items from previous request</label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                    value={loadFromId}
                    onChange={(e) => setLoadFromId(e.target.value)}
                    disabled={previousOptions.length === 0}
                  >
                    <option value="">
                      {previousOptions.length === 0 ? "No previous periods available for this dealer" : "— select a previous request —"}
                    </option>
                    {previousOptions.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                  <Button type="button" variant="outline" onClick={() => handleLoadPrevious(loadFromId)} disabled={!loadFromId}>
                    Load
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {availablePeriodLabel ? `Available: ${availablePeriodLabel}` : "No previous periods available for this dealer"}
                </p>
              </div>
            )}
            <LineItemsEditor workspaceId={wsId} items={items} onChange={setItems} />
            <TextArea label="Remark" value={form.remark ?? form.notes ?? ""} onChange={(v) => setForm((s) => ({ ...s, remark: v, notes: v }))} />
            {!userIsApprover && !editing && (
              <p className="text-xs text-muted-foreground">
                Note: this {meta.singular.toLowerCase()} will need approval by: {approversForDialog.join(", ") || "an admin"}.
              </p>
            )}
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
    </div>
  );
}


function docColumns(t: DocType): DataTableColumn[] {
  const base: DataTableColumn[] = [
    { label: "Number", sortKey: "number" },
    { label: "Dealer", sortKey: "dealer" },
    { label: "Date", sortKey: "date" },
  ];
  if (t === "request") base.push({ label: "Period", sortKey: "extra" });
  if (t === "order" || t === "purchase") base.push({ label: "Supplier", sortKey: "extra" });
  if (t === "load_plan") base.push({ label: "Carrier", sortKey: "extra" });
  base.push({ label: "Qty Total", sortKey: "qty" });
  base.push({ label: "By", sortKey: "by" }, { label: "Status", sortKey: "status" }, { label: "" });
  return base;
}

function nextStageOf(t: DocType): DocType | null {
  if (t === "request") return "load_plan";
  if (t === "load_plan") return "order";
  if (t === "order") return "purchase";
  return null;
}

function formatPeriodLabel(period: string) {
  const months: Record<string, string> = {
    jan: "January",
    feb: "February",
    mar: "March",
    apr: "April",
    may: "May",
    jun: "June",
    jul: "July",
    aug: "August",
    sep: "September",
    oct: "October",
    nov: "November",
    dec: "December",
  };
  const [half, month] = period.split("-");
  const halfKey = (half ?? "").trim().toLowerCase();
  const monthKey = (month ?? "").trim().toLowerCase();
  const halfLabel = halfKey === "first" ? "First" : halfKey === "second" ? "Second" : half;
  const monthLabel = monthKey ? months[monthKey] ?? monthKey.charAt(0).toUpperCase() + monthKey.slice(1) : "";
  return monthLabel ? `${halfLabel} of ${monthLabel}` : period;
}

function nextAvailablePeriod(takenPeriods: Set<string>) {
  const monthAbbr = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const now = new Date();
  let month = now.getMonth();
  let half: 0 | 1 = now.getDate() <= 15 ? 0 : 1;

  for (let i = 0; i < 6; i++) {
    if (half === 0) {
      half = 1;
    } else {
      half = 0;
      month = (month + 1) % 12;
    }
    const period = `${half === 0 ? "first" : "second"}-${monthAbbr[month]}`;
    if (!takenPeriods.has(period)) return period;
  }

  return "";
}


// tiny run-once hook (avoid useEffect deps warnings for a stable one-shot mount)
function useMemoOnce(cb: () => void) {
  const ran = useRef(false);
  if (!ran.current) {
    ran.current = true;
    Promise.resolve().then(cb);
  }
}

