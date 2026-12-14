import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  LabelList,
} from "recharts";
import { ChartCard } from "@/components/dashboard/ChartCard";
import { useChartLayout } from "@/lib/chart-responsive";
import { fmtPct, CHART_LABEL_STYLE, TOOLTIP_STYLE, chartColor } from "@/lib/dashboard";
import { pagedSelect, unwrap } from "@/services/database";
import { normMobile } from "@/lib/lead-enquiries";
import { hashMobileToken } from "@/lib/smart-cache";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";
import { formatDate } from "@/lib/format";
import { NOT_LIVE_INVOICE_STATUSES } from "@/lib/record-status";

interface InvoiceLite {
  id: string;
  number: string | null;
  invoice_date: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  dealer_id: string | null;
  location_id: string | null;
}

function useRetailInvoices(wsId: string | undefined) {
  return useQuery({
    queryKey: ["lead-recon-invoices", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<InvoiceLite>({
          table: "sales_invoices",
          columns:
            "id, number, invoice_date, customer_name, customer_phone, dealer_id, location_id",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "not", column: "status", notOp: "in", value: NOT_LIVE_INVOICE_STATUSES },
          ],
          orderBy: [
            { column: "invoice_date", ascending: false },
            { column: "id", ascending: true },
          ],
          label: "lead-recon-invoices",
        }),
      ),
  });
}

interface Props {
  wsId: string | undefined;
  enquiries: EnquiryRow[];
  dealerId?: string | null;
  branchId?: string | null;
  from?: string;
  to?: string;
  isAll?: boolean;
}

/** Compares retail invoices in Sales against the enquiries imported from the lead app. */
export function RetailReconciliation({
  wsId,
  enquiries,
  dealerId,
  branchId,
  from,
  to,
  isAll,
}: Props) {
  const invoicesQ = useRetailInvoices(wsId);
  const cl = useChartLayout();

  const { total, matched, missing, hasScope } = useMemo(() => {
    // Only dealers that actually have imported enquiries can be reconciled.
    const importedDealers = new Set<string>();
    for (const e of enquiries) if (e.dealer_id) importedDealers.add(e.dealer_id);

    const invoices = (invoicesQ.data ?? []).filter((i) => {
      if (!i.dealer_id || !importedDealers.has(i.dealer_id)) return false;
      if (dealerId && i.dealer_id !== dealerId) return false;
      if (branchId && i.location_id !== branchId) return false;
      if (!isAll && from && to) {
        const d = i.invoice_date?.slice(0, 10);
        if (!d || d < from || d > to) return false;
      }
      return true;
    });

    // Mobile number is the only reliable key — supports both raw mobile_norm (RAM)
    // and one-way hashed tokens (h:...) from PII-stripped persistent cache!
    const byMobile = new Set<string>();
    let usesHashedTokens = false;
    for (const e of enquiries) {
      if (!e.mobile_norm) continue;
      if (e.mobile_norm.startsWith("h:")) usesHashedTokens = true;
      byMobile.add(e.mobile_norm);
    }

    const missing: InvoiceLite[] = [];
    let matched = 0;
    for (const i of invoices) {
      const ph = normMobile(i.customer_phone);
      const token = ph && usesHashedTokens && wsId ? hashMobileToken(ph, wsId) : ph;
      if ((ph && byMobile.has(ph)) || (token && byMobile.has(token))) matched++;
      else missing.push(i);
    }
    return { total: invoices.length, matched, missing, hasScope: importedDealers.size > 0 };
  }, [invoicesQ.data, enquiries, dealerId, branchId, from, to, isAll, wsId]);

  if (!hasScope || !total) return null;

  const pct = (n: number) => (total ? (n / total) * 100 : 0);
  const data = [
    { name: "Matched to enquiries", value: matched },
    { name: "Not in lead app", value: missing.length },
  ];

  return (
    <ChartCard
      title="Retail reconciliation"
      subtitle={`Retails in Sales matched to imported enquiries by mobile number · ${
        isAll || !from || !to ? "all dates" : `${from} to ${to}`
      }`}
    >
      <div className="grid grid-cols-3 gap-3 mb-3">
        <div className="rounded-xl border border-glass-border/60 p-3">
          <div className="text-xs text-muted-foreground">Retails</div>
          <div className="text-2xl font-bold">{total}</div>
        </div>
        <div className="rounded-xl border border-glass-border/60 p-3">
          <div className="text-xs text-muted-foreground">Matched</div>
          <div className="text-2xl font-bold">{matched}</div>
          <div className="text-xs text-muted-foreground">{fmtPct(pct(matched), 1)}</div>
        </div>
        <div className="rounded-xl border border-glass-border/60 p-3">
          <div className="text-xs text-muted-foreground">Not in lead app</div>
          <div className="text-2xl font-bold">{missing.length}</div>
          <div className="text-xs text-muted-foreground">{fmtPct(pct(missing.length), 1)}</div>
        </div>
      </div>
      <ResponsiveContainer width="100%" height={cl.height}>
        <BarChart data={data} layout="vertical" margin={cl.verticalMargin}>
          <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
          <XAxis type="number" allowDecimals={false} tick={cl.tick} />
          <YAxis
            type="category"
            dataKey="name"
            width={cl.catWidth}
            tick={cl.tick}
            tickFormatter={cl.truncate()}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="value" radius={[0, 4, 4, 0]}>
            {data.map((_, i) => (
              <Cell key={i} fill={chartColor(i === 0 ? 1 : 4)} />
            ))}
            <LabelList dataKey="value" position="right" style={CHART_LABEL_STYLE} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
