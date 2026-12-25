import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download, GitCompareArrows, Loader2, PhoneCall } from "lucide-react";
import { format, subDays } from "date-fns";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/hooks/use-workspace";
import { pagedSelect, unwrap } from "@/services/database";
import { formatDate } from "@/lib/format";
import { writeWorkbook } from "@/components/app/ImportExportBar";

export const Route = createFileRoute("/c/$slug/uploads_/call-vs-followup")({
  head: () => ({
    meta: [
      { title: "Call vs Follow-up — Smart Work Plus" },
      { name: "description", content: "Compare uploaded salesperson call history against lead follow-ups." },
    ],
  }),
  component: CallVsFollowupPage,
});

interface CallRecordRow {
  id: string;
  unique_id: string;
  call_date: string | null;
  call_date_ymd: string | null;
  salesperson_name: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_phone_norm: string | null;
  call_type: string | null;
  call_status: string | null;
  duration_seconds: number | null;
}

interface EnquiryLite {
  id: string;
  enquiry_no: string;
  customer_name: string | null;
  mobile_norm: string | null;
  dse_name: string | null;
  last_follow_up_date: string | null;
  next_follow_up_date: string | null;
  follow_up_count: number | null;
  enquiry_status: string | null;
}

function CallVsFollowupPage() {
  const { slug } = Route.useParams();
  const { currentWorkspace, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const canView = hasPermission("leads.view");

  const [fromDate, setFromDate] = useState(() => format(subDays(new Date(), 7), "yyyy-MM-dd"));
  const [toDate, setToDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [search, setSearch] = useState("");

  const callsQ = useQuery({
    queryKey: ["call-vs-followup-calls", wsId, fromDate, toDate],
    enabled: !!wsId && canView,
    queryFn: async () =>
      unwrap(
        await pagedSelect<CallRecordRow>({
          table: "call_records",
          columns:
            "id, unique_id, call_date, call_date_ymd, salesperson_name, customer_name, customer_phone, customer_phone_norm, call_type, call_status, duration_seconds",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            ...(fromDate ? [{ op: "gte" as const, column: "call_date_ymd", value: fromDate }] : []),
            ...(toDate ? [{ op: "lte" as const, column: "call_date_ymd", value: toDate }] : []),
          ],
          orderBy: { column: "call_date", ascending: false },
          label: "call-vs-followup-calls",
        }),
      ),
  });

  const enquiriesQ = useQuery({
    queryKey: ["call-vs-followup-enquiries", wsId],
    enabled: !!wsId && canView,
    queryFn: async () =>
      unwrap(
        await pagedSelect<EnquiryLite>({
          table: "lead_enquiries",
          columns:
            "id, enquiry_no, customer_name, mobile_norm, dse_name, last_follow_up_date, next_follow_up_date, follow_up_count, enquiry_status",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "call-vs-followup-enquiries",
        }),
      ),
  });

  const enquiryByPhone = useMemo(() => {
    const map = new Map<string, EnquiryLite>();
    for (const e of enquiriesQ.data ?? []) {
      if (e.mobile_norm && !map.has(e.mobile_norm)) {
        map.set(e.mobile_norm, e);
      }
    }
    return map;
  }, [enquiriesQ.data]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (callsQ.data ?? [])
      .map((c) => {
        const matched = c.customer_phone_norm ? enquiryByPhone.get(c.customer_phone_norm) ?? null : null;
        return { call: c, enquiry: matched };
      })
      .filter(({ call, enquiry }) => {
        if (!q) return true;
        return (
          (call.salesperson_name ?? "").toLowerCase().includes(q) ||
          (call.customer_name ?? "").toLowerCase().includes(q) ||
          (call.customer_phone ?? "").toLowerCase().includes(q) ||
          (enquiry?.enquiry_no ?? "").toLowerCase().includes(q) ||
          (enquiry?.dse_name ?? "").toLowerCase().includes(q)
        );
      });
  }, [callsQ.data, enquiryByPhone, search]);

  const matchedCount = useMemo(() => rows.filter((r) => !!r.enquiry).length, [rows]);
  const unmatchedCount = rows.length - matchedCount;

  function handleExport() {
    if (!rows.length) return;
    writeWorkbook(`call-vs-followup-${fromDate}-to-${toDate}.xlsx`, [
      {
        name: "Call vs Follow-up",
        rows: rows.map(({ call, enquiry }) => ({
          UniqueId: call.unique_id,
          "Call Date": call.call_date_ymd ?? "",
          Salesperson: call.salesperson_name ?? "",
          "Customer Phone": call.customer_phone ?? "",
          "Call Type": call.call_type ?? "",
          "Call Status": call.call_status ?? "",
          "Duration (sec)": call.duration_seconds ?? "",
          "Matched Enquiry": enquiry?.enquiry_no ?? "No Match",
          "Enquiry DSE": enquiry?.dse_name ?? "",
          "Last Follow-up": enquiry?.last_follow_up_date ?? "",
          "Next Follow-up": enquiry?.next_follow_up_date ?? "",
          "Follow-up Count": enquiry?.follow_up_count ?? "",
        })),
      },
    ]);
  }

  if (!canView) {
    return (
      <div className="p-6">
        <EmptyState
          icon={GitCompareArrows}
          title="Permission required"
          description="You do not have permission to view call and follow-up comparisons."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        backTo={`/c/${slug}/uploads/calls`}
        title="Call vs Follow-up"
        subtitle="Compare salesperson call logs against lead enquiry follow-ups by normalized mobile number"
        actions={
          <Button variant="outline" onClick={handleExport} disabled={!rows.length} className="gap-2">
            <Download className="h-4 w-4" />
            Export Excel
          </Button>
        }
      />

      <div className="px-4 sm:px-6 space-y-4">
        <div className="glass rounded-2xl p-4 shadow-card flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">From</label>
            <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-40" />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">To</label>
            <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40" />
          </div>
          <div className="space-y-1 flex-1 min-w-[200px]">
            <label className="text-xs text-muted-foreground">Search</label>
            <Input
              placeholder="Search salesperson, phone, customer, enquiry no..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="glass rounded-2xl p-4 shadow-card">
            <div className="text-xs text-muted-foreground">Total Calls</div>
            <div className="text-2xl font-bold font-display mt-1">{rows.length.toLocaleString()}</div>
          </div>
          <div className="glass rounded-2xl p-4 shadow-card">
            <div className="text-xs text-muted-foreground">Matched to Lead Enquiry</div>
            <div className="text-2xl font-bold font-display mt-1 text-emerald-500">
              {matchedCount.toLocaleString()}
            </div>
          </div>
          <div className="glass rounded-2xl p-4 shadow-card">
            <div className="text-xs text-muted-foreground">Unmatched Calls</div>
            <div className="text-2xl font-bold font-display mt-1 text-amber-500">
              {unmatchedCount.toLocaleString()}
            </div>
          </div>
        </div>

        <div className="glass rounded-2xl p-4 shadow-card">
          {callsQ.isLoading || enquiriesQ.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading calls and enquiries...
            </div>
          ) : !rows.length ? (
            <EmptyState
              icon={PhoneCall}
              title="No call records found"
              description="Upload a Periodic Call History Report or adjust the date range."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/60 text-left text-xs text-muted-foreground">
                    <th className="py-2.5 pr-4 font-medium">Call Date</th>
                    <th className="py-2.5 pr-4 font-medium">Salesperson</th>
                    <th className="py-2.5 pr-4 font-medium">Customer Phone</th>
                    <th className="py-2.5 pr-4 font-medium">Type / Status</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Duration</th>
                    <th className="py-2.5 pr-4 font-medium">Matched Enquiry</th>
                    <th className="py-2.5 font-medium">Last Follow-up</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {rows.slice(0, 250).map(({ call, enquiry }) => (
                    <tr key={call.id} className="hover:bg-muted/20">
                      <td className="py-2.5 pr-4 whitespace-nowrap text-xs">
                        {call.call_date_ymd ? formatDate(call.call_date_ymd) : "—"}
                      </td>
                      <td className="py-2.5 pr-4">{call.salesperson_name || "—"}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{call.customer_phone || "—"}</td>
                      <td className="py-2.5 pr-4 text-xs text-muted-foreground">
                        {[call.call_type, call.call_status].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-xs">
                        {call.duration_seconds != null ? `${call.duration_seconds}s` : "—"}
                      </td>
                      <td className="py-2.5 pr-4">
                        {enquiry ? (
                          <span className="inline-flex items-center rounded-full bg-emerald-500/10 text-emerald-500 px-2 py-0.5 text-xs font-medium">
                            {enquiry.enquiry_no}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">No match</span>
                        )}
                      </td>
                      <td className="py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                        {enquiry?.last_follow_up_date ? formatDate(enquiry.last_follow_up_date) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 250 && (
                <p className="text-xs text-muted-foreground pt-3">
                  Showing first 250 of {rows.length.toLocaleString()} rows. Use Export Excel to download all rows.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
