import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2, Pencil, Ban, Search, Truck, PackageCheck, Download, ChevronDown, ChevronRight } from "lucide-react";
import {
  cancelStockTransferRpc,
  canManageTransferDealerRpc,
  createExternalDealer,
  createStockTransfer,
  deleteStockTransfer,
  dispatchStockTransferRpc,
  getAuthUser,
  listExternalDealers,
  listStockTransfers,
  listVehicleUnitsByIds,
  nextStockTransferNumberRpc,
  postStockTransferRpc,
  replaceStockTransferItems,
  selectMany,
  selectOne,
  unwrap,
  updateById,
  updateStockTransfer,
  type QueryFilter,
} from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { effectiveScope } from "@/lib/scope";
import { isOutOfStock, isSold } from "@/lib/stock-fields";
import { PageHeader } from "@/components/app/PageHeader";
import { useTableSort } from "@/hooks/use-table-sort";
import { DataTable } from "@/components/app/DataTable";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextField, TextArea, SelectField } from "@/components/app/FormFields";
import { DealerBranchSelect, formatDealerBranch, useLocations } from "@/components/app/DealerBranchFields";
import { ConfirmDeleteButton } from "@/components/app/ConfirmDeleteButton";
import { useWorkspaceFormat } from "@/lib/format";
import { ArrowLeftRight } from "lucide-react";
import { ymd } from "@/lib/dashboard";
import { downloadTransfersXlsx } from "@/lib/stock-xlsx";

export const Route = createFileRoute("/c/$slug/stocks/transfers")({
  validateSearch: (search: Record<string, unknown>): { new?: number; unitId?: string } => ({
    new: search.new ? 1 : undefined,
    unitId: typeof search.unitId === "string" ? search.unitId : undefined,
  }),
  component: StockTransfers,
});

interface Transfer {
  id: string; workspace_id: string;
  number: string | null; transfer_date: string; note: string | null; status: string;
  from_dealer_id: string | null; from_location_id: string | null;
  to_dealer_id: string | null; to_location_id: string | null;
  to_external_dealer_id?: string | null;
  stock_transfer_items?: {
    id?: string;
    product_id: string | null;
    quantity: number;
    vehicle_unit_id: string | null;
    vehicle_units?: {
      frame_number: string | null;
      engine_number: string | null;
      model_name: string | null;
      model_variant: string | null;
      colour_name: string | null;
    } | null;
  }[];
}

interface UnitRow {
  id: string; frame_number: string | null; engine_number: string | null;
  model_name: string | null; model_variant: string | null; colour_name: string | null;
  product_id: string | null; dealer_id: string | null; location_id: string | null;
  vehicle_status: string | null;
}

interface Item {
  id?: string;
  product_id: string | null;
  vehicle_unit_id: string | null;
  frame_number?: string | null;
  engine_number?: string | null;
  label?: string;
}

const STATUS_META: Record<string, { label: string; tone: string }> = {
  draft: { label: "Draft", tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  in_transit: { label: "In Transit", tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  received: { label: "Received", tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  posted: { label: "Received", tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  sent_out: { label: "Sent Out", tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
  cancelled: { label: "Cancelled", tone: "bg-muted text-muted-foreground" },
};

const STATUS_FILTERS: { key: string; label: string }[] = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "in_transit", label: "In Transit" },
  { key: "received", label: "Received" },
  { key: "outside", label: "Outside dealer" },
  { key: "cancelled", label: "Cancelled" },
];

function TransferStatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? { label: status, tone: "bg-muted text-muted-foreground" };
  return <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] ${meta.tone}`}>{meta.label}</span>;
}

function unitLabel(u: UnitRow) {
  return [u.model_name, u.model_variant, u.colour_name].filter(Boolean).join(" · ") || "Vehicle";
}

function detailLabel(v: { model_name: string | null; model_variant: string | null; colour_name: string | null }) {
  return [v.model_name, v.model_variant, v.colour_name].filter(Boolean).join(" · ") || "Vehicle";
}

function StockTransfers() {
  const { currentWorkspace, hasPermission, scope: userScope } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const canManage = hasPermission("stocks.transfers.manage");
  const qc = useQueryClient();
  const { byId } = useLocations(wsId);
  const { formatDate } = useWorkspaceFormat();
  const searchParams = Route.useSearch();

  const [open, setOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<Transfer | null>(null);
  const [unitSearch, setUnitSearch] = useState("");
  const [extName, setExtName] = useState("");
  const prefilled = useRef<string | null>(null);
  const [form, setForm] = useState<{
    transfer_date: string; note: string;
    from_dealer_id: string | null; from_location_id: string | null;
    to_dealer_id: string | null; to_location_id: string | null;
    to_mode: "internal" | "external"; to_external_dealer_id: string | null;
    items: Item[];
  }>({
    transfer_date: ymd(new Date()),
    note: "",
    from_dealer_id: null, from_location_id: null,
    to_dealer_id: null, to_location_id: null,
    to_mode: "internal", to_external_dealer_id: null,
    items: [],
  });

  const UNIT_COLS = "id, frame_number, engine_number, model_name, model_variant, colour_name, product_id, dealer_id, location_id, vehicle_status";

  const list = useQuery({
    queryKey: ["stock_transfers", wsId, userScope.level, userScope.dealerId, userScope.branchId],
    enabled: !!wsId,
    queryFn: async () => {
      const rows = unwrap(
        await listStockTransfers<Transfer>(wsId!, {
          columns:
            "id, workspace_id, number, transfer_date, note, status, from_dealer_id, from_location_id, to_dealer_id, to_location_id, to_external_dealer_id, dispatched_at, received_at, created_at, updated_at, stock_transfer_items(id, product_id, quantity, vehicle_unit_id, vehicle_units(frame_number, engine_number, model_name, model_variant, colour_name))",
        }),
      );
      const sc = effectiveScope(userScope);
      if (sc.level === "all") return rows;
      const ids = new Set([sc.dealerId, sc.branchId].filter(Boolean) as string[]);
      const touches = (t: Transfer) =>
        [t.from_dealer_id, t.from_location_id, t.to_dealer_id, t.to_location_id].some((v) => v && ids.has(v));
      return rows.filter(touches);
    },
  });

  // Which dealers can this user send from / receive into (dealer managers only).
  const dealerIds = useMemo(() => {
    const set = new Set<string>();
    (list.data ?? []).forEach((t) => { if (t.from_dealer_id) set.add(t.from_dealer_id); if (t.to_dealer_id) set.add(t.to_dealer_id); });
    if (userScope.dealerId) set.add(userScope.dealerId);
    return [...set].sort();
  }, [list.data, userScope.dealerId]);
  const rights = useQuery({
    queryKey: ["transfer-rights", wsId, dealerIds.join(",")],
    enabled: !!wsId,
    queryFn: async () => {
      const out: Record<string, boolean> = {};
      await Promise.all(dealerIds.map(async (d) => {
        const res = await canManageTransferDealerRpc(wsId!, d);
        out[d] = !!res.data;
      }));
      const allRes = await canManageTransferDealerRpc(wsId!, null);
      return { byDealer: out, all: !!allRes.data };
    },
  });
  const canDealer = (d: string | null) => !!rights.data && (rights.data.all || (!!d && !!rights.data.byDealer[d]));
  const dealerCode = (d: string | null) => (d && (byId as any)?.get?.(d)?.code) || (d && (byId as any)?.[d]?.code) || "the other dealer";
  const lockedFromDealer = rights.data && !rights.data.all
    ? Object.keys(rights.data.byDealer).find((d) => rights.data!.byDealer[d]) ?? null
    : null;

  // Search vehicles by frame / engine / model, limited to the source dealer / branch.
  const term = unitSearch.trim();
  const unitResults = useQuery({
    queryKey: ["transfer-unit-search", wsId, term, form.from_dealer_id, form.from_location_id],
    enabled: !!wsId && term.length >= 2,
    queryFn: async () => {
      const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: wsId! }];
      if (form.from_location_id) filters.push({ op: "eq", column: "location_id", value: form.from_location_id });
      else if (form.from_dealer_id) filters.push({ op: "eq", column: "dealer_id", value: form.from_dealer_id });
      const like = `%${term}%`;
      filters.push({
        op: "or",
        value: `frame_number.ilike.${like},engine_number.ilike.${like},model_name.ilike.${like}`,
      });
      const data = unwrap(
        await selectMany<UnitRow>({
          table: "vehicle_units",
          columns: UNIT_COLS,
          filters,
          limit: 25,
        }),
      );
      return data.filter((u) => !isSold(u.vehicle_status) && !isOutOfStock(u.vehicle_status));
    },
  });

  const externals = useQuery({
    queryKey: ["external_dealers", wsId],
    enabled: !!wsId,
    queryFn: async () => unwrap(await listExternalDealers<{ id: string; name: string }>(wsId!, { columns: "id, name" })),
  });
  const extById = useMemo(() => new Map((externals.data ?? []).map((d) => [d.id, d.name])), [externals.data]);
  const toLabel = (t: Transfer) => t.to_external_dealer_id
    ? (extById.get(t.to_external_dealer_id) ?? "Outside dealer")
    : formatDealerBranch(t.to_dealer_id, t.to_location_id, byId);

  const saveExt = useMutation({
    mutationFn: async (v: { id?: string; name: string }) => {
      if (v.id) {
        unwrap(await updateById({ table: "external_dealers", id: v.id, patch: { name: v.name } }));
        return v.id;
      }
      const created = unwrap(await createExternalDealer(wsId!, v.name));
      return created!.id;
    },
    onSuccess: (id, v) => {
      toast.success(v.id ? "Dealer renamed" : "Dealer added");
      setExtName("");
      setForm((f) => ({ ...f, to_external_dealer_id: id }));
      qc.invalidateQueries({ queryKey: ["external_dealers", wsId] });
    },
    onError: (e) => {
      const msg = (e as { code?: string; message?: string })?.code === "23505" ? "That dealer name already exists" : (e instanceof Error ? e.message : "Failed");
      toast.error(msg);
    },
  });

  function openNew() {
    setEditing(null);
    setUnitSearch("");
    setExtName("");
    setForm({
      transfer_date: ymd(new Date()),
      note: "",
      from_dealer_id: lockedFromDealer, from_location_id: null,
      to_dealer_id: null, to_location_id: null,
      to_mode: "internal", to_external_dealer_id: null,
      items: [],
    });
    setOpen(true);
  }

  const editUnitIds = (editing?.stock_transfer_items ?? []).map((i) => i.vehicle_unit_id).filter(Boolean) as string[];
  const editUnits = useQuery({
    queryKey: ["transfer-units", editing?.id, editUnitIds.join(",")],
    enabled: !!wsId && editUnitIds.length > 0,
    queryFn: async () => unwrap(await listVehicleUnitsByIds<UnitRow>(wsId!, editUnitIds, UNIT_COLS)),
  });

  useEffect(() => {
    const rows = editUnits.data;
    if (!rows?.length) return;
    setForm((f) => ({
      ...f,
      items: f.items.map((i) => {
        const u = rows.find((r) => r.id === i.vehicle_unit_id);
        return u ? { ...i, frame_number: u.frame_number, engine_number: u.engine_number, label: unitLabel(u) } : i;
      }),
    }));
  }, [editUnits.data]);

  function openEdit(t: Transfer) {
    setEditing(t);
    setUnitSearch("");
    setExtName("");
    setForm({
      transfer_date: t.transfer_date,
      note: t.note ?? "",
      from_dealer_id: t.from_dealer_id, from_location_id: t.from_location_id,
      to_dealer_id: t.to_dealer_id, to_location_id: t.to_location_id,
      to_mode: t.to_external_dealer_id ? "external" : "internal",
      to_external_dealer_id: t.to_external_dealer_id ?? null,
      items: (t.stock_transfer_items ?? []).map((i) => ({ id: i.id, product_id: i.product_id, vehicle_unit_id: i.vehicle_unit_id })),
    });
    setOpen(true);
  }

  // Deep link from a unit page: open a new transfer pre-filled with the unit and its current location.
  const prefillUnitId = searchParams.new && searchParams.unitId ? searchParams.unitId : undefined;
  const prefill = useQuery({
    queryKey: ["transfer-prefill-unit", prefillUnitId],
    enabled: !!wsId && !!prefillUnitId,
    queryFn: async () =>
      unwrap(
        await selectOne<UnitRow>({
          table: "vehicle_units",
          columns: UNIT_COLS,
          filters: [{ op: "eq", column: "id", value: prefillUnitId! }],
        }),
      ),
  });

  useEffect(() => {
    const u = prefill.data;
    if (!u || prefilled.current === u.id) return;
    prefilled.current = u.id;
    setEditing(null);
    setUnitSearch("");
    setForm({
      transfer_date: ymd(new Date()),
      note: "",
      from_dealer_id: u.dealer_id, from_location_id: u.location_id,
      to_dealer_id: null, to_location_id: null,
      to_mode: "internal", to_external_dealer_id: null,
      items: [{
        product_id: u.product_id, vehicle_unit_id: u.id,
        frame_number: u.frame_number, engine_number: u.engine_number, label: unitLabel(u),
      }],
    });
    setOpen(true);
  }, [prefill.data]);

  const save = useMutation({
    mutationFn: async () => {
      if (!wsId) throw new Error("No workspace");
      if (!form.items.length) throw new Error("Add at least one vehicle");
      const ext = form.to_mode === "external";
      if (ext && !form.to_external_dealer_id) throw new Error("Choose or add the outside dealer");
      const payload = {
        workspace_id: wsId,
        transfer_date: form.transfer_date,
        note: form.note || null,
        from_dealer_id: form.from_dealer_id, from_location_id: form.from_location_id,
        to_dealer_id: ext ? null : form.to_dealer_id, to_location_id: ext ? null : form.to_location_id,
        to_external_dealer_id: ext ? form.to_external_dealer_id : null,
      };

      let transferId = editing?.id;
      if (editing) {
        unwrap(await updateStockTransfer(editing.id, payload));
      } else {
        const numRes = unwrap(await nextStockTransferNumberRpc(wsId));
        const userRes = await getAuthUser();
        const created = unwrap(
          await createStockTransfer({
            ...payload,
            number: numRes,
            created_by: userRes.data?.id ?? null,
          }),
        );
        transferId = created!.id;
      }

      // Replace items — one row per vehicle.
      const insertRows = form.items.map((i) => ({
        transfer_id: transferId!, product_id: i.product_id, vehicle_unit_id: i.vehicle_unit_id, quantity: 1,
      }));
      unwrap(await replaceStockTransferItems(transferId!, insertRows));
    },
    onSuccess: () => {
      toast.success("Saved");
      qc.invalidateQueries({ queryKey: ["stock_transfers", wsId] });
      setOpen(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const dispatchM = useMutation({
    mutationFn: async (id: string) => {
      unwrap(await dispatchStockTransferRpc(id));
    },
    onSuccess: () => {
      toast.success("Dispatched");
      qc.invalidateQueries({ queryKey: ["stock_transfers", wsId] });
      qc.invalidateQueries({ queryKey: ["vehicle_units"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to dispatch"),
  });

  const post = useMutation({
    mutationFn: async (id: string) => {
      unwrap(await postStockTransferRpc(id));
    },
    onSuccess: () => {
      toast.success("Transfer received");
      qc.invalidateQueries({ queryKey: ["stock_transfers", wsId] });
      qc.invalidateQueries({ queryKey: ["stocks", wsId] });
      qc.invalidateQueries({ queryKey: ["stock_ledger", wsId] });
      qc.invalidateQueries({ queryKey: ["vehicle_units"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to receive"),
  });

  const cancel = useMutation({
    mutationFn: async (id: string) => {
      unwrap(await cancelStockTransferRpc(id));
    },
    onSuccess: () => {
      toast.success("Cancelled");
      qc.invalidateQueries({ queryKey: ["stock_transfers", wsId] });
      qc.invalidateQueries({ queryKey: ["vehicle_units"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      unwrap(await deleteStockTransfer(id));
    },
    onSuccess: () => { toast.success("Deleted"); qc.invalidateQueries({ queryKey: ["stock_transfers", wsId] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const itemsTotal = useMemo(() => form.items.length, [form.items]);

  const visible = useMemo(() => {
    const rows = list.data ?? [];
    if (statusFilter === "all") return rows;
    if (statusFilter === "received") return rows.filter((t) => t.status === "received" || t.status === "posted");
    if (statusFilter === "outside") return rows.filter((t) => !!t.to_external_dealer_id);
    return rows.filter((t) => t.status === statusFilter);
  }, [list.data, statusFilter]);

  const sorter = useTableSort<(typeof visible)[number]>({
    number: (t) => t.number ?? "",
    date: (t) => t.transfer_date,
    from: (t) => formatDealerBranch(t.from_dealer_id, t.from_location_id, byId),
    to: (t) => toLabel(t),
    status: (t) => t.status,
  });

  function addUnit(u: UnitRow) {
    setForm((f) => {
      if (f.items.some((i) => i.vehicle_unit_id === u.id)) {
        toast.error("Vehicle already added");
        return f;
      }
      const next = {
        ...f,
        items: [...f.items, {
          product_id: u.product_id, vehicle_unit_id: u.id,
          frame_number: u.frame_number, engine_number: u.engine_number, label: unitLabel(u),
        }],
      };
      if (!f.from_dealer_id && !f.from_location_id) {
        next.from_dealer_id = u.dealer_id;
        next.from_location_id = u.location_id;
      }
      return next;
    });
    setUnitSearch("");
  }
  function removeItem(idx: number) { setForm((f) => ({ ...f, items: f.items.filter((_, x) => x !== idx) })); }


  return (
    <div>
      <PageHeader
        title="Stock Transfer"
        subtitle="Move stock between dealers and branches"
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={visible.length === 0}
              onClick={() =>
                downloadTransfersXlsx(visible.flatMap((t) => {
                  const base = {
                    Number: t.number ?? "",
                    Date: formatDate(t.transfer_date),
                    From: formatDealerBranch(t.from_dealer_id, t.from_location_id, byId),
                    To: toLabel(t),
                    "Outside Dealer": t.to_external_dealer_id ? "Yes" : "No",
                    Status: (STATUS_META[t.status] ?? { label: t.status }).label,
                    Note: t.note ?? "",
                  };
                  const items = t.stock_transfer_items ?? [];
                  if (items.length === 0) return [{ ...base, "Frame No": "", "Engine No": "", Model: "", Variant: "", Colour: "" }];
                  return items.map((i) => ({
                    ...base,
                    "Frame No": i.vehicle_units?.frame_number ?? "",
                    "Engine No": i.vehicle_units?.engine_number ?? "",
                    Model: i.vehicle_units?.model_name ?? "",
                    Variant: i.vehicle_units?.model_variant ?? "",
                    Colour: i.vehicle_units?.colour_name ?? "",
                  }));
                }))
              }
            >
              <Download className="h-4 w-4" /> <span className="hidden sm:inline">Download</span>
            </Button>
            {canManage && (rights.data?.all || lockedFromDealer) && (
              <Button onClick={openNew} className="bg-gradient-primary text-white shadow-glow">
                <Plus className="h-4 w-4" /> <span className="hidden sm:inline">New transfer</span>
              </Button>
            )}
          </div>
        }
      />
      <div className="p-4 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setStatusFilter(s.key)}
              className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                statusFilter === s.key
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-glass-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        {list.isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : (visible.length === 0) ? (
          <EmptyState icon={ArrowLeftRight} title="No transfers yet" description={canManage ? "Create your first stock transfer." : undefined} />
        ) : (
          <DataTable
            columns={[
              { label: "Number", sortKey: "number" },
              { label: "Date", sortKey: "date" },
              { label: "From", sortKey: "from" },
              { label: "To", sortKey: "to" },
              { label: "Vehicles" },
              { label: "Status", sortKey: "status" },
              { label: "Actions" },
            ]}
            sort={sorter.sort}
            onSortChange={sorter.toggleSort}
          >
            {sorter.sortRows(visible).map((t) => {
              const isDraft = t.status === "draft";
              const inTransit = t.status === "in_transit";
              const sentOut = t.status === "sent_out";
              return (
                <Fragment key={t.id}>
                <tr className="border-b border-glass-border/60 last:border-0">
                  <td className="px-4 py-2.5 text-xs font-mono">
                    <button
                      type="button"
                      onClick={() => setExpanded((e) => ({ ...e, [t.id]: !e[t.id] }))}
                      className="inline-flex items-center gap-1 hover:text-foreground"
                      title="Show vehicles"
                    >
                      {expanded[t.id] ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      {t.number ?? "—"}
                    </button>
                  </td>
                  <td className="px-4 py-2.5 text-xs">{formatDate(t.transfer_date)}</td>
                  <td className="px-4 py-2.5 text-xs">{formatDealerBranch(t.from_dealer_id, t.from_location_id, byId)}</td>
                  <td className="px-4 py-2.5 text-xs">
                    {toLabel(t)}
                    {t.to_external_dealer_id && <span className="ml-1.5 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[9px] uppercase text-amber-600 dark:text-amber-400">Outside</span>}
                  </td>
                  <td className="px-4 py-2.5 text-sm font-medium">
                    <button type="button" onClick={() => setExpanded((e) => ({ ...e, [t.id]: !e[t.id] }))} className="hover:text-foreground">
                      {(t.stock_transfer_items ?? []).length}
                    </button>
                  </td>

                  <td className="px-4 py-2.5 text-xs"><TransferStatusBadge status={t.status} /></td>
                  <td className="px-4 py-2.5">
                    {canManage && (() => {
                      const canFrom = canDealer(t.from_dealer_id);
                      const canTo = canDealer(t.to_dealer_id);
                      return (
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(t)} title={isDraft && canFrom ? "Edit" : "View"}><Pencil className="h-4 w-4" /></Button>
                        {isDraft && canFrom && (
                          <>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-primary" onClick={() => dispatchM.mutate(t.id)} title="Dispatch"><Truck className="h-4 w-4" /></Button>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={() => cancel.mutate(t.id)} title="Cancel"><Ban className="h-4 w-4" /></Button>
                            <ConfirmDeleteButton title="Delete draft transfer" description={<>Delete draft transfer <span className="font-mono">{t.number ?? ""}</span>?</>} onConfirm={() => del.mutate(t.id)} />
                          </>
                        )}
                        {inTransit && canTo && (
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-emerald-600" onClick={() => post.mutate(t.id)} title="Receive"><PackageCheck className="h-4 w-4" /></Button>
                        )}
                        {inTransit && canFrom && (
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={() => cancel.mutate(t.id)} title="Cancel"><Ban className="h-4 w-4" /></Button>
                        )}
                        {sentOut && canFrom && (
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={() => cancel.mutate(t.id)} title="Cancel (return vehicles to stock)"><Ban className="h-4 w-4" /></Button>
                        )}
                        {inTransit && !canTo && (
                          <span className="text-[10px] text-muted-foreground whitespace-nowrap">Waiting for {dealerCode(t.to_dealer_id)} to receive</span>
                        )}
                      </div>
                      );
                    })()}
                  </td>
                </tr>
                {expanded[t.id] && (
                  <tr className="border-b border-glass-border/60 last:border-0 bg-muted/20">
                    <td colSpan={7} className="px-4 py-2.5">
                      {(t.stock_transfer_items ?? []).length === 0 ? (
                        <div className="text-xs text-muted-foreground">No vehicles on this transfer.</div>
                      ) : (
                        <div className="space-y-1">
                          {(t.stock_transfer_items ?? []).map((i) => (
                            <div key={i.id ?? i.vehicle_unit_id} className="flex flex-wrap items-baseline gap-3">
                              <span className="font-mono text-xs">{i.vehicle_units?.frame_number ?? "—"}</span>
                              {i.vehicle_units?.engine_number ? (
                                <span className="font-mono text-[11px] text-muted-foreground">Eng: {i.vehicle_units.engine_number}</span>
                              ) : null}
                              <span className="text-[11px] text-muted-foreground">{detailLabel(i.vehicle_units ?? { model_name: null, model_variant: null, colour_name: null })}</span>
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

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {editing ? `Transfer ${editing.number ?? ""}` : "New stock transfer"}
              <TransferStatusBadge status={editing?.status ?? "draft"} />
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3">
            <fieldset disabled={(editing?.status && editing.status !== "draft") || (editing && !canDealer(editing.from_dealer_id)) ? true : false} className="space-y-3">
              <TextField label="Date" type="date" value={form.transfer_date} onChange={(v) => setForm((f) => ({ ...f, transfer_date: v }))} required />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground uppercase">From</div>
                  <DealerBranchSelect
                    workspaceId={wsId}
                    unscoped
                    dealerId={form.from_dealer_id}
                    branchId={form.from_location_id}
                    onChange={(v) => { if (lockedFromDealer && v.dealer_id && v.dealer_id !== lockedFromDealer) { toast.error(`You can only send ${dealerCode(lockedFromDealer)} stock`); return; } setForm((f) => ({ ...f, from_dealer_id: lockedFromDealer ?? v.dealer_id, from_location_id: v.location_id })); }}
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-medium text-muted-foreground uppercase">To</div>
                    <div className="inline-flex rounded-full border border-glass-border p-0.5 text-[11px]">
                      {(["internal", "external"] as const).map((m) => (
                        <button key={m} type="button"
                          onClick={() => setForm((f) => ({ ...f, to_mode: m, to_dealer_id: null, to_location_id: null, to_external_dealer_id: null }))}
                          className={`rounded-full px-2.5 py-0.5 ${form.to_mode === m ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}>
                          {m === "internal" ? "Our dealer" : "Outside dealer"}
                        </button>
                      ))}
                    </div>
                  </div>
                  {form.to_mode === "internal" ? (
                    <DealerBranchSelect
                      workspaceId={wsId}
                      unscoped
                      dealerId={form.to_dealer_id}
                      branchId={form.to_location_id}
                      onChange={(v) => setForm((f) => ({ ...f, to_dealer_id: v.dealer_id, to_location_id: v.location_id }))}
                    />
                  ) : (
                    <div className="space-y-2">
                      <SelectField
                        label="Outside dealer *"
                        value={form.to_external_dealer_id ?? ""}
                        onChange={(v) => setForm((f) => ({ ...f, to_external_dealer_id: v || null }))}
                        options={(externals.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
                      />
                      <div className="flex gap-2">
                        <Input value={extName} onChange={(e) => setExtName(e.target.value)}
                          placeholder={form.to_external_dealer_id ? "Rename or add new dealer name" : "Type new dealer name"} className="h-8 text-xs" />
                        <Button type="button" size="sm" variant="outline" disabled={!extName.trim()} onClick={() => saveExt.mutate({ name: extName.trim() })}>Add</Button>
                        {form.to_external_dealer_id && (
                          <Button type="button" size="sm" variant="ghost" disabled={!extName.trim()} title="Rename selected dealer"
                            onClick={() => saveExt.mutate({ id: form.to_external_dealer_id!, name: extName.trim() })}><Pencil className="h-3.5 w-3.5" /></Button>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground">On dispatch the vehicles leave our stock as "Transferred Out".</div>
                    </div>
                  )}
                </div>
              </div>
              <TextArea label="Note" value={form.note} onChange={(v) => setForm((f) => ({ ...f, note: v }))} />

              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="text-sm font-medium">Vehicles</div>
                  <div className="text-xs text-muted-foreground">Units: <span className="font-medium text-foreground">{itemsTotal}</span></div>
                </div>

                <div className="relative mb-2">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={unitSearch}
                    onChange={(e) => setUnitSearch(e.target.value)}
                    placeholder="Search by frame no., engine no. or model…"
                    className="pl-8"
                  />
                  {term.length >= 2 && (
                    <div className="absolute z-50 mt-1 w-full rounded-md border border-glass-border bg-popover text-popover-foreground shadow-lg max-h-64 overflow-y-auto scrollbar-thin">
                      {unitResults.isLoading ? (
                        <div className="px-3 py-2 text-xs text-muted-foreground">Searching…</div>
                      ) : (unitResults.data?.length ?? 0) === 0 ? (
                        <div className="px-3 py-2 text-xs text-muted-foreground">No vehicles found</div>
                      ) : (
                        (unitResults.data ?? []).map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => addUnit(u)}
                            className="block w-full text-left px-3 py-2 text-xs hover:bg-accent hover:text-accent-foreground"
                          >
                            <div className="font-mono">{u.frame_number ?? "—"}{u.engine_number ? ` · ${u.engine_number}` : ""}</div>
                            <div className="text-muted-foreground">
                              {unitLabel(u)} · {formatDealerBranch(u.dealer_id, u.location_id, byId)}
                              {u.vehicle_status ? ` · ${u.vehicle_status}` : ""}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {form.items.length === 0 && (
                    <div className="text-xs text-muted-foreground">No vehicles added yet.</div>
                  )}
                  {form.items.map((it, idx) => (
                    <div key={it.vehicle_unit_id ?? idx} className="flex items-center gap-2 rounded-md border border-glass-border/60 px-3 py-2">
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-mono truncate">{it.frame_number ?? it.vehicle_unit_id ?? "—"}{it.engine_number ? ` · ${it.engine_number}` : ""}</div>
                        <div className="text-[11px] text-muted-foreground truncate">{it.label ?? ""}</div>
                      </div>
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => removeItem(idx)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

            </fieldset>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Close</Button>
              {(!editing || editing.status === "draft") && (
                <Button type="submit" disabled={save.isPending} className="bg-gradient-primary text-white">
                  {save.isPending ? "…" : "Save draft"}
                </Button>
              )}
            </DialogFooter>
          </form>
          {editing && editing.status === "draft" && (
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-glass-border/60 pt-3">
              <Button variant="outline" onClick={() => { cancel.mutate(editing.id); setOpen(false); }}>Cancel transfer</Button>
              <Button variant="outline" onClick={() => { post.mutate(editing.id); setOpen(false); }}>
                <PackageCheck className="h-4 w-4" /> Receive directly
              </Button>
              <Button className="bg-gradient-primary text-white" onClick={() => { dispatchM.mutate(editing.id); setOpen(false); }}>
                <Truck className="h-4 w-4" /> Dispatch
              </Button>
            </div>
          )}
          {editing && editing.status === "in_transit" && (
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-glass-border/60 pt-3">
              <Button variant="outline" onClick={() => { cancel.mutate(editing.id); setOpen(false); }}>Cancel transfer</Button>
              <Button className="bg-gradient-primary text-white" onClick={() => { post.mutate(editing.id); setOpen(false); }}>
                <PackageCheck className="h-4 w-4" /> Receive at destination
              </Button>
            </div>
          )}
          {editing && !["draft", "in_transit"].includes(editing.status) && (
            <div className="text-xs text-muted-foreground">This transfer is {STATUS_META[editing.status]?.label ?? editing.status}; items cannot be edited.</div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
