import { useMemo } from "react";
import { DataTable } from "@/components/app/DataTable";
import { useTableSort } from "@/hooks/use-table-sort";
import { fmtPct } from "@/lib/dashboard";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";

export const FUP_BUCKETS = ["0", "1", "2", "3", "4", "5+"] as const;
export type FupBucket = (typeof FUP_BUCKETS)[number];

export interface FupStats {
  name: string;
  leads: number;
  buckets: Record<FupBucket, number>;
  totalFollowUps: number;
}

const bucketOf = (n: number): FupBucket => (n >= 5 ? "5+" : (String(n) as FupBucket));

const emptyBuckets = (): Record<FupBucket, number> => ({ "0": 0, "1": 0, "2": 0, "3": 0, "4": 0, "5+": 0 });

/** Per-executive follow-up distribution with counts and share of that executive's leads. */
export function fupStats(rows: EnquiryRow[]): FupStats[] {
  const map = new Map<string, FupStats>();
  for (const r of rows) {
    const name = r.dse_name?.trim() || "Unassigned";
    const e = map.get(name) ?? { name, leads: 0, buckets: emptyBuckets(), totalFollowUps: 0 };
    const n = Math.max(0, r.follow_up_count ?? 0);
    e.leads++;
    e.buckets[bucketOf(n)]++;
    e.totalFollowUps += n;
    map.set(name, e);
  }
  return [...map.values()].sort((a, b) => b.leads - a.leads);
}

const pctOf = (n: number, total: number) => (total ? (n / total) * 100 : 0);

function Cell({ value, total }: { value: number; total: number }) {
  return (
    <td className="px-4 py-2 text-sm whitespace-nowrap">
      {value}
      <span className="ml-1 text-xs text-muted-foreground">{fmtPct(pctOf(value, total), 1)}</span>
    </td>
  );
}

/** Follow-up count breakup per sales executive, with percentages. */
export function FollowUpBreakdown({
  rows,
  title = "Follow-up breakup by executive",
}: {
  rows: EnquiryRow[];
  title?: string;
}) {
  const stats = useMemo(() => fupStats(rows), [rows]);

  const totals = useMemo(() => {
    const t: FupStats = { name: "Total", leads: 0, buckets: emptyBuckets(), totalFollowUps: 0 };
    for (const e of stats) {
      t.leads += e.leads;
      t.totalFollowUps += e.totalFollowUps;
      for (const b of FUP_BUCKETS) t.buckets[b] += e.buckets[b];
    }
    return t;
  }, [stats]);

  const sorter = useTableSort<FupStats>({
    name: (e) => e.name,
    leads: (e) => e.leads,
    b0: (e) => pctOf(e.buckets["0"], e.leads),
    b1: (e) => pctOf(e.buckets["1"], e.leads),
    b2: (e) => pctOf(e.buckets["2"], e.leads),
    b3: (e) => pctOf(e.buckets["3"], e.leads),
    b4: (e) => pctOf(e.buckets["4"], e.leads),
    b5: (e) => pctOf(e.buckets["5+"], e.leads),
    avg: (e) => (e.leads ? e.totalFollowUps / e.leads : 0),
  });

  if (!stats.length) return null;

  const avg = (e: FupStats) => (e.leads ? e.totalFollowUps / e.leads : 0);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-medium">{title}</div>
        <div className="text-xs text-muted-foreground">
          {totals.leads} enquiries · team average {avg(totals).toFixed(1)} follow-ups
        </div>
      </div>
      <div className="w-full overflow-x-auto">
        <DataTable
          columns={[
            { label: "Executive", sortKey: "name" },
            { label: "Enquiries", sortKey: "leads" },
            { label: "0 follow-ups", sortKey: "b0" },
            { label: "1", sortKey: "b1" },
            { label: "2", sortKey: "b2" },
            { label: "3", sortKey: "b3" },
            { label: "4", sortKey: "b4" },
            { label: "5+", sortKey: "b5" },
            { label: "Avg", sortKey: "avg" },
          ]}
          sort={sorter.sort}
          onSortChange={sorter.toggleSort}
        >
          {sorter.sortRows(stats).map((e) => (
            <tr key={e.name} className="border-b border-glass-border/60 last:border-0">
              <td className="px-4 py-2 text-sm font-medium">{e.name}</td>
              <td className="px-4 py-2 text-sm">{e.leads}</td>
              {FUP_BUCKETS.map((b) => (
                <Cell key={b} value={e.buckets[b]} total={e.leads} />
              ))}
              <td className="px-4 py-2 text-sm">{avg(e).toFixed(1)}</td>
            </tr>
          ))}
          <tr className="border-t border-glass-border bg-muted/30 font-medium">
            <td className="px-4 py-2 text-sm">Total</td>
            <td className="px-4 py-2 text-sm">{totals.leads}</td>
            {FUP_BUCKETS.map((b) => (
              <Cell key={b} value={totals.buckets[b]} total={totals.leads} />
            ))}
            <td className="px-4 py-2 text-sm">{avg(totals).toFixed(1)}</td>
          </tr>
        </DataTable>
      </div>
    </div>
  );
}
