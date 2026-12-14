import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Download, Pencil, Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "@/hooks/use-workspace";
import { AccessGuard } from "@/components/app/AccessGuard";
import { PageHeader } from "@/components/app/PageHeader";
import { DataTable } from "@/components/app/DataTable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useModelsFull } from "@/lib/product-extras";
import {
  createTaxonomyRow,
  deleteTaxonomyRow,
  listProductOffers,
  TABLE_COLUMNS,
  unwrap,
  updateTaxonomyRow,
} from "@/services/database";
import { formatDate, nowInTz, zonedYmd } from "@/lib/format";
import { downloadXlsx } from "@/lib/products-xlsx";

export const Route = createFileRoute("/c/$slug/products/offers")({
  head: () => ({ meta: [{ title: "Offers — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="products.offers.view">
      <OffersPage />
    </AccessGuard>
  ),
});

type OfferType = "cash" | "gift" | "fuel" | "service" | "exchange" | "combo" | "other";
interface Offer { id: string; title: string; model_ids: string[]; offer_type: OfferType; benefit_detail: string | null; discount_amount: number; start_date: string; end_date: string; notes: string | null; active: boolean }
type Status = "upcoming" | "active" | "expired" | "paused";
const selCls = "h-9 rounded-md border border-input bg-background px-3 text-sm";

const OFFER_TYPES: { value: OfferType; label: string; cash: "required" | "optional" | "none"; hint: string }[] = [
  { value: "cash", label: "Cash discount", cash: "required", hint: "e.g. ₹3,000 off the on-road price" },
  { value: "gift", label: "Free gift / accessory", cash: "optional", hint: "e.g. Free helmet, free body cover" },
  { value: "fuel", label: "Free fuel", cash: "optional", hint: "e.g. 5 litres free petrol" },
  { value: "service", label: "Free service / warranty", cash: "optional", hint: "e.g. Free ceramic coating, 1 year extended warranty" },
  { value: "exchange", label: "Exchange bonus", cash: "required", hint: "e.g. ₹2,000 extra on exchange" },
  { value: "combo", label: "Cash + free gift", cash: "required", hint: "e.g. ₹1,500 off + free helmet" },
  { value: "other", label: "Other scheme", cash: "optional", hint: "Anything else — describe it below" },
];
const typeMeta = (t: OfferType) => OFFER_TYPES.find((x) => x.value === t) ?? OFFER_TYPES[0];
const money = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
function benefitLabel(o: Offer) {
  const parts: string[] = [];
  if (Number(o.discount_amount) > 0) parts.push(money(o.discount_amount));
  if (o.benefit_detail?.trim()) parts.push(o.benefit_detail.trim());
  return parts.length ? parts.join(" + ") : typeMeta(o.offer_type).label;
}

function statusOf(o: Offer, today: string): Status {
  if (!o.active) return "paused";
  if (today < o.start_date) return "upcoming";
  if (today > o.end_date) return "expired";
  return "active";
}
const badge: Record<Status, string> = {
  active: "bg-primary/15 text-primary",
  upcoming: "bg-secondary text-foreground",
  expired: "bg-muted text-muted-foreground",
  paused: "bg-destructive/15 text-destructive",
};


function OffersPage() {
  const { slug } = Route.useParams();
  const { currentWorkspace, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const canManage = hasPermission("products.offers.manage");
  const qc = useQueryClient();
  const models = useModelsFull(wsId).data ?? [];
  const modelName = (id: string) => models.find((m) => m.id === id)?.name ?? "?";
  const today = zonedYmd(nowInTz());
  const offers = useQuery({
    queryKey: ["product_offers", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      return unwrap(await listProductOffers<Offer>(wsId!, TABLE_COLUMNS.product_offers));
    },
  });
  const [fStatus, setFStatus] = useState<"" | Status>("");
  const [fType, setFType] = useState<"" | OfferType>("");
  const [fModel, setFModel] = useState("");
  const [form, setForm] = useState<(Omit<Offer, "id"> & { id?: string }) | null>(null);

  const rows = useMemo(() => (offers.data ?? []).filter((o) =>
    (!fStatus || statusOf(o, today) === fStatus) && (!fType || o.offer_type === fType) &&
    (!fModel || o.model_ids.length === 0 || o.model_ids.includes(fModel))), [offers.data, fStatus, fType, fModel, today]);
  const modelsLabel = (o: Offer) => (o.model_ids.length === 0 ? "All models" : o.model_ids.map(modelName).join(", "));

  async function save() {
    if (!form) return;
    if (!form.title.trim() || !form.start_date || !form.end_date) return toast.error("Title, start and end date are required.");
    if (form.end_date < form.start_date) return toast.error("End date must be on or after start date.");
    const meta = typeMeta(form.offer_type);
    const amount = Number(form.discount_amount) || 0;
    const detail = form.benefit_detail?.trim() ?? "";
    if (meta.cash === "required" && amount <= 0) return toast.error(`Enter the amount for a ${meta.label.toLowerCase()}.`);
    if (meta.cash !== "required" && amount <= 0 && !detail) return toast.error("Describe what the customer gets (e.g. Free helmet).");
    if (form.offer_type === "combo" && !detail) return toast.error("Describe the free gift that comes with the discount.");
    const row = { title: form.title.trim(), model_ids: form.model_ids, offer_type: form.offer_type, benefit_detail: detail || null, discount_amount: amount, start_date: form.start_date, end_date: form.end_date, notes: form.notes?.trim() || null, active: form.active };
    const res = form.id
      ? await updateTaxonomyRow("product_offers", form.id, row)
      : await createTaxonomyRow("product_offers", { ...row, workspace_id: wsId });
    if (!res.ok) return toast.error(res.error?.message ?? "Failed to save offer");
    setForm(null); qc.invalidateQueries({ queryKey: ["product_offers", wsId] }); toast.success("Offer saved.");
  }
  async function remove(o: Offer) {
    if (!confirm(`Delete offer "${o.title}"?`)) return;
    const res = await deleteTaxonomyRow("product_offers", o.id);
    if (!res.ok) return toast.error(res.error?.message ?? "Failed to delete offer");
    qc.invalidateQueries({ queryKey: ["product_offers", wsId] });
  }
  function exportXlsx() {
    downloadXlsx(`offers-${today}.xlsx`, rows.map((o) => ({
      Title: o.title, Type: typeMeta(o.offer_type).label, Benefit: benefitLabel(o), Models: modelsLabel(o),
      "Cash value (₹)": Number(o.discount_amount) || 0, "Free gift / benefit": o.benefit_detail ?? "",
      "Start date": formatDate(o.start_date, "dd-MM-yyyy"), "End date": formatDate(o.end_date, "dd-MM-yyyy"),
      Status: statusOf(o, today), Notes: o.notes ?? "",
    })), "Offers");
  }


  return (
    <div>
      <PageHeader
        title="Offers"
        subtitle={`${rows.length} offers`}
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm"><Link to="/c/$slug/products" params={{ slug }}><ArrowLeft className="h-4 w-4" /> Back</Link></Button>
            <Button variant="outline" size="sm" onClick={exportXlsx} disabled={!rows.length}><Download className="h-4 w-4" /> Excel</Button>
            {canManage && <Button size="sm" onClick={() => setForm({ title: "", model_ids: [], offer_type: "cash", benefit_detail: "", discount_amount: 0, start_date: today, end_date: today, notes: "", active: true })}><Plus className="h-4 w-4" /> New offer</Button>}
          </div>
        }
      />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap gap-2">
          <select className={selCls} value={fStatus} onChange={(e) => setFStatus(e.target.value as Status | "")}>
            <option value="">All statuses</option><option value="active">Active</option><option value="upcoming">Upcoming</option><option value="expired">Expired</option><option value="paused">Paused</option>
          </select>
          <select className={selCls} value={fType} onChange={(e) => setFType(e.target.value as OfferType | "")}>
            <option value="">All offer types</option>
            {OFFER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <select className={selCls} value={fModel} onChange={(e) => setFModel(e.target.value)}>
            <option value="">All models</option>
            {models.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>
        <DataTable columns={["Offer", "Type", "What customer gets", "Models", "Start", "End", "Status", ...(canManage ? [""] : [])]}>
          {rows.length === 0 ? (
            <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">No offers.</td></tr>
          ) : rows.map((o) => {
            const s = statusOf(o, today);
            return (
              <tr key={o.id} className="border-b border-glass-border last:border-0">
                <td className="px-4 py-3"><div className="font-medium">{o.title}</div>{o.notes && <div className="text-xs text-muted-foreground">{o.notes}</div>}</td>
                <td className="px-4 py-3 text-xs whitespace-nowrap">{typeMeta(o.offer_type).label}</td>
                <td className="px-4 py-3 text-sm">{benefitLabel(o)}</td>
                <td className="px-4 py-3 text-xs">{modelsLabel(o)}</td>
                <td className="px-4 py-3 whitespace-nowrap">{formatDate(o.start_date, "dd-MM-yyyy")}</td>
                <td className="px-4 py-3 whitespace-nowrap">{formatDate(o.end_date, "dd-MM-yyyy")}</td>
                <td className="px-4 py-3"><span className={`text-xs px-2 py-0.5 rounded-full capitalize ${badge[s]}`}>{s}</span></td>
                {canManage && (
                  <td className="px-4 py-3 whitespace-nowrap text-right">
                    <Button size="icon" variant="ghost" onClick={() => setForm({ ...o })} aria-label="Edit"><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => remove(o)} aria-label="Delete"><Trash2 className="h-4 w-4" /></Button>
                  </td>
                )}
              </tr>
            );
          })}
        </DataTable>
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{form?.id ? "Edit offer" : "New offer"}</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-3">
              <div className="space-y-1.5"><Label>Title *</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Festive helmet offer" /></div>
              <div className="space-y-1.5">
                <Label>Offer type *</Label>
                <select className={`${selCls} w-full`} value={form.offer_type} onChange={(e) => setForm({ ...form, offer_type: e.target.value as OfferType })}>
                  {OFFER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <p className="text-xs text-muted-foreground">{typeMeta(form.offer_type).hint}</p>
              </div>
              <div className="space-y-1.5">
                <Label>What the customer gets {typeMeta(form.offer_type).cash === "required" ? "" : "*"}</Label>
                <Input value={form.benefit_detail ?? ""} onChange={(e) => setForm({ ...form, benefit_detail: e.target.value })} placeholder="e.g. Free helmet, 5 litres petrol, free ceramic coating" />
              </div>
              <div className="space-y-1.5">
                <Label>Cash value (₹) {typeMeta(form.offer_type).cash === "required" ? "*" : "(optional)"}</Label>
                <Input type="number" value={form.discount_amount} onChange={(e) => setForm({ ...form, discount_amount: Number(e.target.value) })} />
                <p className="text-xs text-muted-foreground">Leave 0 when the offer is only a free gift or fuel.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5"><Label>Start date *</Label><Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></div>
                <div className="space-y-1.5"><Label>End date *</Label><Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} /></div>
              </div>
              <div className="space-y-1.5">
                <Label>Models (none selected = all models)</Label>
                <div className="max-h-40 overflow-y-auto rounded-md border border-input p-2 grid grid-cols-2 gap-1">
                  {models.filter((m) => m.active).map((m) => (
                    <label key={m.id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={form.model_ids.includes(m.id)} onChange={(e) => setForm({ ...form, model_ids: e.target.checked ? [...form.model_ids, m.id] : form.model_ids.filter((x) => x !== m.id) })} />
                      {m.name}
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5"><Label>Notes</Label><Textarea value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Active (untick to pause)</label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            <Button onClick={save}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
