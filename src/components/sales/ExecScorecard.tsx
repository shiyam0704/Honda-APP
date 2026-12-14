import { useMemo, type ReactNode } from "react";
import { DataTable } from "@/components/app/DataTable";
import { useTableSort } from "@/hooks/use-table-sort";
import { fmtPct } from "@/lib/dashboard";
import { execStats, convPct, lossPct, avgFup, type ExecStats } from "@/lib/lead-report";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";
import { cn } from "@/lib/utils";

/** Executive scorecard shared by the Lead Dashboard and Executive Performance report. */
export function ExecScorecard({
  rows,
  title = "Executive scorecard",
  showQuotation = true,
  linkFor,
}: {
  rows: EnquiryRow[];
  title?: string;
  showQuotation?: boolean;
  /** Wrap an executive name in a link (the Total row is never linked). */
  linkFor?: (name: string) => ReactNode;
}) {
  const stats = useMemo(() => execStats(rows), [rows]);

  const totals = useMemo(() => {
    const t: ExecStats = {
      name: "Total", leads: 0, enquiry: 0, quotation: 0, booking: 0, invoiced: 0, lost: 0,
      followUps: 0, followUpCount: 0, overdue: 0,
    };
    for (const e of stats) {
      t.leads += e.leads; t.enquiry += e.enquiry; t.quotation += e.quotation;
      t.booking += e.booking; t.invoiced += e.invoiced; t.lost += e.lost;
      t.followUps += e.followUps; t.followUpCount += e.followUpCount; t.overdue += e.overdue;
    }
    return t;
  }, [stats]);

  const teamConv = convPct(totals);

  const sorter = useTableSort<ExecStats>({
    name: (e) => e.name,
    leads: (e) => e.leads,
    open: (e) => e.enquiry,
    quotation: (e) => e.quotation,
    booking: (e) => e.booking,
    invoiced: (e) => e.invoiced,
    lost: (e) => e.lost,
    conv: (e) => convPct(e),
    loss: (e) => lossPct(e),
    fup: (e) => avgFup(e),
    overdue: (e) => e.overdue,
  });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-medium">{title}</div>
        <div className="text-xs text-muted-foreground">Team conversion {fmtPct(teamConv, 1)}</div>
      </div>
      <div className="w-full overflow-x-auto">
        <DataTable
          columns={[
            { label: "Executive", sortKey: "name" },
            { label: "Enquiries", sortKey: "leads" },
            { label: "Open", sortKey: "open" },
            ...(showQuotation ? [{ label: "Quotation", sortKey: "quotation" }] : []),
            { label: "Booked", sortKey: "booking" },
            { label: "Invoiced", sortKey: "invoiced" },
            { label: "Lost", sortKey: "lost" },
            { label: "Conversion", sortKey: "conv" },
            { label: "Loss %", sortKey: "loss" },
            { label: "Avg FUP", sortKey: "fup" },
            { label: "Overdue", sortKey: "overdue" },
          ]}
          sort={sorter.sort}
          onSortChange={sorter.toggleSort}
        >
          {sorter.sortRows(stats).map((e) => {
            const conv = convPct(e);
            return (
              <tr key={e.name} className="border-b border-glass-border/60 last:border-0">
                <td className="px-4 py-2 text-sm font-medium">{linkFor && e.name !== "Unassigned" ? linkFor(e.name) : e.name}</td>
                <td className="px-4 py-2 text-sm">{e.leads}</td>
                <td className="px-4 py-2 text-sm">{e.enquiry}</td>
                {showQuotation && <td className="px-4 py-2 text-sm">{e.quotation}</td>}
                <td className="px-4 py-2 text-sm">{e.booking}</td>
                <td className="px-4 py-2 text-sm">{e.invoiced}</td>
                <td className="px-4 py-2 text-sm">{e.lost}</td>
                <td
                  className={cn(
                    "px-4 py-2 text-sm font-medium",
                    conv >= teamConv ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400",
                  )}
                >
                  {fmtPct(conv, 1)}
                </td>
                <td className="px-4 py-2 text-sm">{fmtPct(lossPct(e), 1)}</td>
                <td className="px-4 py-2 text-sm">{e.followUps ? avgFup(e).toFixed(1) : "—"}</td>
                <td className="px-4 py-2 text-sm">{e.overdue}</td>
              </tr>
            );
          })}
          <tr className="border-t border-glass-border bg-muted/30 font-medium">
            <td className="px-4 py-2 text-sm">Total</td>
            <td className="px-4 py-2 text-sm">{totals.leads}</td>
            <td className="px-4 py-2 text-sm">{totals.enquiry}</td>
            {showQuotation && <td className="px-4 py-2 text-sm">{totals.quotation}</td>}
            <td className="px-4 py-2 text-sm">{totals.booking}</td>
            <td className="px-4 py-2 text-sm">{totals.invoiced}</td>
            <td className="px-4 py-2 text-sm">{totals.lost}</td>
            <td className="px-4 py-2 text-sm">{fmtPct(teamConv, 1)}</td>
            <td className="px-4 py-2 text-sm">{fmtPct(lossPct(totals), 1)}</td>
            <td className="px-4 py-2 text-sm">{totals.followUps ? avgFup(totals).toFixed(1) : "—"}</td>
            <td className="px-4 py-2 text-sm">{totals.overdue}</td>
          </tr>
        </DataTable>
      </div>
    </div>
  );
}
