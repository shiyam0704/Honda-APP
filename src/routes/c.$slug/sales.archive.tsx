import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Archive, Search } from "lucide-react";
import { AccessGuard } from "@/components/app/AccessGuard";
import { PageHeader } from "@/components/app/PageHeader";
import { DataTable } from "@/components/app/DataTable";
import { EmptyState } from "@/components/app/EmptyState";
import { Input } from "@/components/ui/input";
import { pagedSelect, unwrap } from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { useWorkspaceFormat } from "@/lib/format";
import { useLocations, locationLabel, shortLocationLabel } from "@/components/app/DealerBranchFields";
import { scopedFilter, scopeRows } from "@/lib/scope";

export const Route = createFileRoute("/c/$slug/sales/archive")({
  head: () => ({ meta: [
    { title: "Sales Archive — Smart Work Plus" },
    { name: "description", content: "Search completed vehicle sales from earlier months." },
    { property: "og:title", content: "Sales Archive — Smart Work Plus" },
    { property: "og:description", content: "Search completed vehicle sales from earlier months." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: ArchivePage,
});

type Row = {
  id: string; number: string | null; invoice_date: string; customer_name: string;
  customer_phone: string | null; dealer_id: string | null; location_id: string | null;
  vehicle_unit_id: string | null; archived_at: string | null;
};
type Unit = { id: string; frame_number: string | null; engine_number: string | null; model_name: string | null; model_variant: string | null; colour_name: string | null };
type Reg = { invoice_id: string | null; permanent_reg_no: string | null; registration_date: string; status: string };
type Insurance = { invoice_id: string | null; policy_number: string | null; agency_name: string | null; insurance_date: string };
type Allocation = { id: string; vehicle_unit_id: string | null; number: string | null; allocation_date: string };
type Booking = { id: string; vehicle_unit_id: string | null; number: string | null; booking_date: string };

function ArchivePage() {
  const { currentWorkspace, scope } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { formatDate } = useWorkspaceFormat();
  const { byId, dealers, branchesByDealer } = useLocations(wsId);
  const [q, setQ] = useState("");
  const [dealer, setDealer] = useState("");
  const [branch, setBranch] = useState("");
  const [month, setMonth] = useState("");
  const eff = scopedFilter(scope, dealer || undefined, branch || undefined);

  const data = useQuery({
    queryKey: ["sales-archive", wsId], enabled: !!wsId,
    queryFn: async () => {
      if (!wsId) return { invoices: [] as Row[], units: new Map<string, Unit>(), regs: new Map<string, Reg>(), insurances: new Map<string, Insurance>(), allocations: new Map<string, Allocation>(), bookings: new Map<string, Booking>() };
      const invoices = unwrap(
        await pagedSelect<Row>({
          table: "sales_invoices",
          columns: "id, number, invoice_date, customer_name, customer_phone, dealer_id, location_id, vehicle_unit_id, archived_at",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId },
            { op: "not", column: "archived_at", notOp: "is", value: null },
          ],
          orderBy: { column: "invoice_date", ascending: false },
          label: "sales-archive-invoices",
        }),
      );
      const [unitsRes, regsRes, insurancesRes, allocationsRes, bookingsRes] = await Promise.all([
        pagedSelect<Unit>({
          table: "vehicle_units",
          columns: "id, frame_number, engine_number, model_name, model_variant, colour_name",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId },
            { op: "not", column: "archived_at", notOp: "is", value: null },
          ],
          orderBy: { column: "id", ascending: true },
          label: "sales-archive-units",
        }),
        pagedSelect<Reg>({
          table: "sales_registrations",
          columns: "invoice_id, permanent_reg_no, registration_date, status",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId },
            { op: "not", column: "archived_at", notOp: "is", value: null },
          ],
          orderBy: { column: "id", ascending: true },
          label: "sales-archive-regs",
        }),
        pagedSelect<Insurance>({
          table: "sales_insurances",
          columns: "invoice_id, policy_number, agency_name, insurance_date",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId },
            { op: "not", column: "archived_at", notOp: "is", value: null },
          ],
          orderBy: { column: "id", ascending: true },
          label: "sales-archive-insurances",
        }),
        pagedSelect<Allocation>({
          table: "sales_allocations",
          columns: "id, vehicle_unit_id, number, allocation_date",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId },
            { op: "not", column: "archived_at", notOp: "is", value: null },
          ],
          orderBy: { column: "id", ascending: true },
          label: "sales-archive-allocations",
        }),
        pagedSelect<Booking>({
          table: "sales_bookings",
          columns: "id, vehicle_unit_id, number, booking_date",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId },
            { op: "not", column: "archived_at", notOp: "is", value: null },
          ],
          orderBy: { column: "id", ascending: true },
          label: "sales-archive-bookings",
        }),
      ]);
      const units = unwrap(unitsRes);
      const regs = unwrap(regsRes);
      const insurances = unwrap(insurancesRes);
      const allocations = unwrap(allocationsRes);
      const bookings = unwrap(bookingsRes);
      return {
        invoices,
        units: new Map(units.map((u) => [u.id, u])),
        regs: new Map(regs.filter((r) => r.invoice_id).map((r) => [r.invoice_id as string, r])),
        insurances: new Map(insurances.filter((r) => r.invoice_id).map((r) => [r.invoice_id as string, r])),
        allocations: new Map(allocations.filter((r) => r.vehicle_unit_id).map((r) => [r.vehicle_unit_id as string, r])),
        bookings: new Map(bookings.filter((r) => r.vehicle_unit_id).map((r) => [r.vehicle_unit_id as string, r])),
      };
    },
  });

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return scopeRows((data.data?.invoices ?? []) as unknown as Record<string, unknown>[], scope).map((r) => r as unknown as Row).filter((r) => {
      if (eff.dealerId && r.dealer_id !== eff.dealerId) return false;
      if (eff.branchId && r.location_id !== eff.branchId) return false;
      if (month && !r.invoice_date.startsWith(month)) return false;
      const u = r.vehicle_unit_id ? data.data?.units.get(r.vehicle_unit_id) : undefined;
      const reg = data.data?.regs.get(r.id);
      const insurance = data.data?.insurances.get(r.id);
      const allocation = r.vehicle_unit_id ? data.data?.allocations.get(r.vehicle_unit_id) : undefined;
      const booking = r.vehicle_unit_id ? data.data?.bookings.get(r.vehicle_unit_id) : undefined;
      return !term || [r.number, r.customer_name, r.customer_phone, u?.frame_number, u?.engine_number, reg?.permanent_reg_no, insurance?.policy_number, allocation?.number, booking?.number].filter(Boolean).join(" ").toLowerCase().includes(term);
    });
  }, [data.data, scope, eff.dealerId, eff.branchId, month, q]);

  const branchOptions = eff.dealerId ? branchesByDealer.get(eff.dealerId) ?? [] : [];
  return <AccessGuard require="sales.archive.view"><div>
    <PageHeader title="Sales Archive" subtitle="Completed registrations from earlier months" />
    <div className="p-4 sm:p-6 space-y-4">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9" placeholder="Customer, mobile, invoice, frame, engine or reg no" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={eff.dealerId ?? ""} onChange={(e) => { setDealer(e.target.value); setBranch(""); }}><option value="">All Dealers</option>{dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}</select>
        <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={eff.branchId ?? ""} onChange={(e) => setBranch(e.target.value)}><option value="">All Branches</option>{branchOptions.map((b) => <option key={b.id} value={b.id}>{locationLabel(b)}</option>)}</select>
        <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </div>
      <div className="text-sm text-muted-foreground">{rows.length} archived sale{rows.length === 1 ? "" : "s"}</div>
      {rows.length ? <DataTable columns={["Invoice date", "Invoice #", "Customer", "Vehicle", "Frame / Engine", "Booking / Allocation", "Insurance", "Registration", "Dealer / Branch"]}>{rows.map((r) => { const u=r.vehicle_unit_id?data.data?.units.get(r.vehicle_unit_id):undefined; const reg=data.data?.regs.get(r.id); const insurance=data.data?.insurances.get(r.id); const allocation=r.vehicle_unit_id?data.data?.allocations.get(r.vehicle_unit_id):undefined; const booking=r.vehicle_unit_id?data.data?.bookings.get(r.vehicle_unit_id):undefined; return <tr key={r.id} className="border-b border-glass-border/60 last:border-0"><td className="px-4 py-3 whitespace-nowrap">{formatDate(r.invoice_date)}</td><td className="px-4 py-3 font-mono text-xs">{r.number ?? "—"}</td><td className="px-4 py-3"><div>{r.customer_name}</div><div className="text-xs text-muted-foreground">{r.customer_phone ?? "—"}</div></td><td className="px-4 py-3">{[u?.model_name,u?.model_variant,u?.colour_name].filter(Boolean).join(" · ") || "—"}</td><td className="px-4 py-3 font-mono text-xs"><div>{u?.frame_number ?? "—"}</div><div className="text-muted-foreground">{u?.engine_number ?? "—"}</div></td><td className="px-4 py-3 text-xs"><div>{booking?.number ?? "—"}</div><div className="text-muted-foreground">{allocation?.number ?? "—"}</div></td><td className="px-4 py-3 text-xs"><div>{insurance?.policy_number ?? "—"}</div><div className="text-muted-foreground">{insurance?.agency_name ?? ""}</div></td><td className="px-4 py-3"><div>{reg?.permanent_reg_no ?? "—"}</div><div className="text-xs text-muted-foreground">{reg ? formatDate(reg.registration_date) : ""}</div></td><td className="px-4 py-3">{shortLocationLabel(r.location_id ?? r.dealer_id, byId)}</td></tr>; })}</DataTable> : <EmptyState icon={Archive} title={data.isLoading ? "Loading archive…" : "No archived sales"} description="Completed sales from earlier months will appear here." />}
    </div>
  </div></AccessGuard>;
}