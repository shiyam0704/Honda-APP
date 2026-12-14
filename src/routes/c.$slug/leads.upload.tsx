import { formatDate, formatTime } from "@/lib/format";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { UploadCloud, FileSpreadsheet, CheckCircle2, AlertTriangle, FileText, Phone } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { DataTable } from "@/components/app/DataTable";
import { useTableSort } from "@/hooks/use-table-sort";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import {
  createSalesRow,
  listEmployees,
  listLocations,
  pagedSelect,
  selectMany,
  unwrap,
  updateSalesRow,
  upsertMany,
  type Json,
} from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import {
  parseLeadEnquiryFile,
  parseFollowUpFile,
  resolveDivision,
  cycleLabel,
  normMobile,
  type ParsedEnquiry,
  type ParsedFollowUp,
  type LocationLite,
} from "@/lib/lead-enquiries";
import { buildEmployeeIndex, matchEmployee, type EmployeeLite } from "@/lib/employee-match";
import { invalidateModuleCache } from "@/lib/smart-cache";

import {
  buildExistingIndex,
  classifyRows,
  diffFields,
  earliestDate,
  mergeRaw,
  type Classified,
  type ExistingEnquiry,
  type MatchKind,
  type SalesIndex,
} from "@/lib/lead-upload-match";

/** What the import will actually do with one parsed row. */
interface UploadPlan {
  enquiry_no: string;
  kind: MatchKind;
  isNew: boolean;
  payload: Record<string, unknown>;
  changes: string[];
  patch?: Record<string, unknown>;
  existing: ExistingEnquiry | null;
  inSales: boolean;
}

interface ImportFailure {
  enquiryNo: string;
  reason: string;
}


export const Route = createFileRoute("/c/$slug/leads/upload")({
  head: () => ({
    meta: [
      { title: "Upload Lead Data — Smart Work Plus" },
      { name: "description", content: "Upload the daily enquiry export and follow-up summary from the lead app." },
      { property: "og:title", content: "Upload Lead Data — Smart Work Plus" },
      {
        property: "og:description",
        content: "Upload the daily enquiry export and follow-up summary from the lead app.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LeadUploadPage,
});

interface ImportRow {
  id: string;
  file_name: string | null;
  source: string | null;
  rows_read: number;
  rows_inserted: number;
  rows_updated: number;
  created_at: string;
}

type UploadMode = "enquiry" | "followup";

/** Every column the importer writes, so an upload can be diffed against storage. */
const EXISTING_COLS =
  "id, enquiry_no, first_name, last_name, customer_name, mobile, mobile_norm, customer_email, " +
  "sales_cycle, enquiry_date, quotation_date, booking_date, invoiced_date, division_name, " +
  "main_dealer_code, main_dealer_name, dealer_id, location_id, dse_name, dse_code, dse_employee_id, " +
  "sales_team, enquiry_source, classification, customer_type, gender, date_of_birth, buying_time_frame, " +
  "purchase_type, financier, model_name, model_variant, model_code, model_category, colour_name, " +
  "reason_for_closure, test_ride_date, demo, status, captured_lead_id, follow_up_count, " +
  "last_follow_up_date, next_follow_up_date, enquiry_status, enquiry_type, raw";

interface ImportCtx {
  locations: LocationLite[];
  empIndex: ReturnType<typeof buildEmployeeIndex>;
}

async function loadIndexes(wsId: string) {
  const [existingRes, leadsRes, invoicesRes, locs, emps] = await Promise.all([
    pagedSelect<ExistingEnquiry>({
      table: "lead_enquiries",
      columns: EXISTING_COLS,
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: "lead_enquiries",
    }),
    pagedSelect<{ id: string; contact: string | null }>({
      table: "leads",
      columns: "id, contact",
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: "leads",
    }),
    pagedSelect<{ customer_phone: string | null }>({
      table: "sales_invoices",
      columns: "customer_phone",
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "customer_phone", ascending: true },
      label: "sales_invoices",
    }),
    listLocations<LocationLite>(wsId, { columns: "id, name, code, kind, parent_id" }),
    listEmployees<EmployeeLite>(wsId, { columns: "id, name, dealer_id, location_id" }),
  ]);
  const existing = unwrap(existingRes);
  const leads = unwrap(leadsRes);
  const invoices = unwrap(invoicesRes);

  const sales: SalesIndex = { leads: new Map(), invoices: new Set() };
  for (const l of leads) {
    const m = normMobile(l.contact);
    if (m && !sales.leads.has(m)) sales.leads.set(m, l.id);
  }
  for (const i of invoices) {
    const m = normMobile(i.customer_phone);
    if (m) sales.invoices.add(m);
  }

  const ctx: ImportCtx = {
    locations: locs.data ?? [],
    empIndex: buildEmployeeIndex(emps.data ?? []),
  };

  return { index: buildExistingIndex(existing), sales, ctx };
}

/** Full row payload for one enquiry-export line. */
function buildEnquiryPayload(
  wsId: string,
  p: ParsedEnquiry,
  salesLeadId: string | null,
  ctx: ImportCtx,
): Record<string, unknown> {
  const div = resolveDivision(p.division_name, ctx.locations);
  const e = matchEmployee(p.dse_name, ctx.empIndex);
  // Same rule as retails: the executive's own branch wins.
  return {
    workspace_id: wsId,
    enquiry_no: p.enquiry_no,
    first_name: p.first_name,
    last_name: p.last_name,
    customer_name: p.customer_name,
    mobile: p.mobile,
    mobile_norm: p.mobile_norm,
    customer_email: p.customer_email,
    sales_cycle: p.sales_cycle,
    enquiry_date: p.enquiry_date,
    quotation_date: p.quotation_date,
    booking_date: p.booking_date,
    invoiced_date: p.invoiced_date,
    division_name: p.division_name,
    main_dealer_code: p.main_dealer_code,
    main_dealer_name: p.main_dealer_name,
    dealer_id: e?.dealer_id ?? div.dealer_id,
    location_id: e?.location_id ?? div.location_id,
    dse_name: p.dse_name,
    dse_employee_id: e?.id ?? null,
    sales_team: p.sales_team,
    enquiry_source: p.enquiry_source,
    classification: p.classification,
    customer_type: p.customer_type,
    gender: p.gender,
    date_of_birth: p.date_of_birth,
    buying_time_frame: p.buying_time_frame,
    purchase_type: p.purchase_type,
    financier: p.financier,
    model_name: p.model_name,
    model_variant: p.model_variant,
    model_code: p.model_code,
    model_category: p.model_category,
    colour_name: p.colour_name,
    reason_for_closure: p.reason_for_closure,
    test_ride_date: p.test_ride_date,
    demo: p.demo,
    status: p.status,
    // The Enquiry Detailed Report carries follow-up activity on the same file.
    follow_up_count: p.follow_up_count,
    last_follow_up_date: p.last_follow_up_date,
    next_follow_up_date: p.next_follow_up_date,
    enquiry_status: p.enquiry_status,
    enquiry_type: p.enquiry_type,
    captured_lead_id: salesLeadId,
    raw: p.raw as unknown as Json,
  };
}

/** Values a follow-up summary line carries — always the freshest truth. */
function buildFollowUpPayload(p: ParsedFollowUp, ctx: ImportCtx): Record<string, unknown> {
  const e = matchEmployee(p.dse_name, ctx.empIndex);
  return {
    dse_name: p.dse_name,
    dse_code: p.dse_code,
    dse_employee_id: e?.id ?? null,
    // Keep branch attribution in step with the executive on the file.
    dealer_id: e?.dealer_id ?? null,
    location_id: e?.location_id ?? null,
    follow_up_count: p.follow_up_count,
    last_follow_up_date: p.last_follow_up_date,
    next_follow_up_date: p.next_follow_up_date,
    enquiry_status: p.enquiry_status,
    enquiry_type: p.enquiry_type,
    customer_name: p.customer_name,
    mobile: p.mobile,
    mobile_norm: p.mobile_norm,
    model_name: p.model_name,
    model_variant: p.model_variant,
    model_code: p.model_code,
    model_category: p.model_category,
    colour_name: p.colour_name,
    purchase_type: p.purchase_type,
    classification: p.classification,
  };
}


function LeadUploadPage() {
  const { currentWorkspace, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();

  const enquiryRef = useRef<HTMLInputElement>(null);
  const followUpRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<UploadMode>("enquiry");
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<Classified<ParsedEnquiry>[]>([]);
  const [followUps, setFollowUps] = useState<Classified<ParsedFollowUp>[]>([]);
  const [ctx, setCtx] = useState<ImportCtx | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [dupes, setDupes] = useState<string[]>([]);
  const [notFound, setNotFound] = useState<string[]>([]);
  const [importFailures, setImportFailures] = useState<ImportFailure[]>([]);
  const [savedRows, setSavedRows] = useState(0);
  const [busy, setBusy] = useState(false);


  const canImport = hasPermission("leads.import");

  const historyQ = useQuery({
    queryKey: ["lead-enquiry-imports", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await selectMany<ImportRow>({
          table: "lead_enquiry_imports",
          columns: "id, file_name, source, rows_read, rows_inserted, rows_updated, created_at",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "created_at", ascending: false },
          limit: 20,
        }),
      ),
  });

  const reset = () => {
    setFile(null);
    setParsed([]);
    setFollowUps([]);
    setCtx(null);
    setHeaders([]);
    setSkipped(0);
    setDupes([]);
    setNotFound([]);
    setImportFailures([]);
    setSavedRows(0);
    if (enquiryRef.current) enquiryRef.current.value = "";
    if (followUpRef.current) followUpRef.current.value = "";
  };

  const onPickEnquiry = async (f: File | null) => {
    if (!f || !wsId) return;
    setBusy(true);
    setMode("enquiry");
    try {
      const [res, idx] = await Promise.all([parseLeadEnquiryFile(f), loadIndexes(wsId)]);
      setFile(f);
      setCtx(idx.ctx);
      setParsed(classifyRows(res.rows, idx.index, idx.sales));
      setHeaders(res.headers);
      setSkipped(res.skipped);
      setDupes(res.duplicates);
      setFollowUps([]);
      setNotFound([]);
      setImportFailures([]);
      setSavedRows(0);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read that file");
      reset();
    } finally {
      setBusy(false);
    }
  };

  const onPickFollowUp = async (f: File | null) => {
    if (!f || !wsId) return;
    setBusy(true);
    setMode("followup");
    try {
      const [res, idx] = await Promise.all([parseFollowUpFile(f), loadIndexes(wsId)]);
      const classified = classifyRows(res.rows, idx.index, idx.sales);
      setFile(f);
      setCtx(idx.ctx);
      setFollowUps(classified.filter((c) => c.existing));
      setNotFound(classified.filter((c) => !c.existing).map((c) => c.row.enquiry_no));
      setHeaders(res.headers);
      setSkipped(res.skipped);
      setDupes([]);
      setParsed([]);
      setImportFailures([]);
      setSavedRows(0);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read that file");
      reset();
    } finally {
      setBusy(false);
    }
  };

  // Only fields that actually differ from the stored enquiry are written back,
  // so re-uploading the same file is a no-op instead of hundreds of writes.
  const plans = useMemo(() => {
    if (!wsId || !ctx) return [] as UploadPlan[];
    const rows: UploadPlan[] =
      mode === "enquiry"
        ? parsed.map((c) => {
            const full = buildEnquiryPayload(wsId, c.row, c.salesLeadId, ctx);
            if (!c.existing) return { enquiry_no: c.row.enquiry_no, kind: c.kind, isNew: true, payload: full, changes: [], existing: null, inSales: c.inSales };
            const patch = diffFields(c.existing, full);
            const earliest = earliestDate(c.existing.enquiry_date, c.row.enquiry_date);
            if (earliest && earliest !== c.existing.enquiry_date) patch.enquiry_date = earliest;
            else delete patch.enquiry_date;
            return {
              enquiry_no: c.row.enquiry_no,
              kind: c.kind,
              isNew: false,
              payload: full,
              changes: Object.keys(patch),
              patch,
              existing: c.existing,
              inSales: c.inSales,
            };
          })
        : followUps.map((c) => {
            const full = buildFollowUpPayload(c.row, ctx);
            const patch = diffFields(c.existing!, full, { allowZero: ["follow_up_count"] });
            if (c.row.follow_up_count !== null && c.row.follow_up_count !== c.existing!.follow_up_count) {
              patch.follow_up_count = c.row.follow_up_count;
            }
            const earliest = earliestDate(c.existing!.enquiry_date, c.row.enquiry_date);
            if (earliest && earliest !== c.existing!.enquiry_date) patch.enquiry_date = earliest;
            else delete patch.enquiry_date;
            return {
              enquiry_no: c.row.enquiry_no,
              kind: c.kind,
              isNew: false,
              payload: full,
              changes: Object.keys(patch),
              patch,
              existing: c.existing,
              inSales: c.inSales,
            };
          });
    return rows;
  }, [wsId, ctx, mode, parsed, followUps]);

  const planByNo = useMemo(() => new Map(plans.map((p) => [p.enquiry_no, p])), [plans]);
  const newPlans = plans.filter((p) => p.isNew);
  const changedPlans = plans.filter((p) => !p.isNew && p.changes.length > 0);
  const unchangedPlans = plans.filter((p) => !p.isNew && p.changes.length === 0);
  const writeCount = newPlans.length + changedPlans.length;

  const updByNo = changedPlans.filter((p) => p.kind === "enquiry_no");
  const updByPair = changedPlans.filter((p) => p.kind === "mobile_model");
  const inSalesRows = parsed.filter((c) => c.inSales);
  const fuByPair = changedPlans.filter((p) => p.kind === "mobile_model");


  // Executive -> staff record match, so dealer/branch can be credited on import.
  const unmatchedExecs = useMemo(() => {
    const idx = ctx?.empIndex;
    if (!idx) return [] as { name: string; rows: number }[];
    const counts = new Map<string, number>();
    const rows = mode === "enquiry" ? parsed : followUps;
    for (const c of rows) {
      const name = c.row.dse_name?.trim();
      if (!name || matchEmployee(name, idx)) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, rows]) => ({ name, rows }))
      .sort((a, b) => b.rows - a.rows);
  }, [ctx, mode, parsed, followUps]);
  const unmatchedRows = unmatchedExecs.reduce((sum: number, u: { rows: number }) => sum + u.rows, 0);



  const confirmImport = async () => {
    if (!wsId) return;
    if (plans.length === 0) return;
    if (writeCount === 0) {
      toast.info("Nothing to import — every row in this file matches what is already stored");
      return;
    }

    setBusy(true);
    setImportFailures([]);
    setSavedRows(0);
    try {
      let completed = 0;
      if (mode === "enquiry") {
        // 1. Brand-new enquiries (nothing matched) — safe to upsert on Enquiry #.
        const inserts = newPlans.map((p) => p.payload);
        for (let i = 0; i < inserts.length; i += 300) {
          const chunk = inserts.slice(i, i + 300);
          unwrap(
            await upsertMany({
              table: "lead_enquiries",
              rows: chunk,
              onConflict: "workspace_id,enquiry_no",
              chunkSize: 300,
            }),
          );
          completed += chunk.length;
        }
      }

      // 2. Matches — write only the changed fields into the existing enquiry.
      const failures: ImportFailure[] = [];
      const updatePlans = changedPlans.filter((p) => p.existing);
      for (let i = 0; i < updatePlans.length; i += 20) {
        const chunk = updatePlans.slice(i, i + 20);
        const results = await Promise.all(
          chunk.map(async (p) => {
            const existing = p.existing;
            if (!existing) return null;
            const patch = { ...(p.patch ?? {}) };
            patch.raw = mergeRaw(existing.raw, (p.payload.raw ?? {}) as Record<string, unknown>) as unknown as Json;
            const res = await updateSalesRow("lead_enquiries", existing.id, patch, wsId);
            return !res.ok ? { enquiryNo: p.enquiry_no, reason: res.error?.message ?? "Update failed" } : null;
          }),
        );
        const chunkFailures = results.filter((failure): failure is ImportFailure => failure !== null);
        failures.push(...chunkFailures);
        completed += chunk.length - chunkFailures.length;
      }

      if (failures.length > 0) {
        setSavedRows(completed);
        setImportFailures(failures);
        toast.error(
          `${completed} rows saved; ${failures.length} failed. ${failures[0].enquiryNo}: ${failures[0].reason}`,
        );
        return;
      }

      const inserted = mode === "enquiry" ? newPlans.length : 0;
      const historyRes = await createSalesRow("lead_enquiry_imports", {
        workspace_id: wsId,
        source: mode === "enquiry" ? "enquiry_export" : "follow_up_summary",
        file_name: file?.name ?? null,
        rows_read: plans.length + notFound.length,
        rows_inserted: inserted,
        rows_updated: changedPlans.length,
      });
      if (!historyRes.ok) {
        throw new Error(`Rows were saved, but import history failed: ${historyRes.error?.message ?? "Unknown error"}`);
      }

      toast.success(
        mode === "enquiry"
          ? `${inserted} new enquiries, ${changedPlans.length} updated, ${unchangedPlans.length} unchanged`
          : `${changedPlans.length} enquiries updated with the latest follow-up data, ${unchangedPlans.length} unchanged`,
      );

      await invalidateModuleCache(qc, ["lead_enquiries", "follow_up_analytics"], wsId);
      reset();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  };


  // Rows that will actually be written show first, so the preview is useful.
  const willWrite = (no: string) => {
    const p = planByNo.get(no);
    return p ? p.isNew || p.changes.length > 0 : true;
  };
  const previewSource = (mode === "enquiry" ? parsed : followUps) as Classified<
    ParsedEnquiry | ParsedFollowUp
  >[];
  const preview = [...previewSource]
    .sort((a, b) => Number(willWrite(b.row.enquiry_no)) - Number(willWrite(a.row.enquiry_no)))
    .slice(0, 10);

  const changeLabel = (no: string) => {
    const p = planByNo.get(no);
    if (!p) return "—";
    if (p.isNew) return "New row";
    if (p.changes.length === 0) return "No change";
    return `${p.changes.length}: ${p.changes.slice(0, 4).join(", ")}${p.changes.length > 4 ? "…" : ""}`;
  };


  const histSort = useTableSort<NonNullable<typeof historyQ.data>[number]>({
    file: (h) => h.file_name ?? "",
    rows: (h) => h.rows_read,
    new: (h) => h.rows_inserted,
    updated: (h) => h.rows_updated,
    when: (h) => h.created_at,
  });

  const matchLabel = (kind: Classified<unknown>["kind"]) =>
    kind === "enquiry_no" ? "Update · Enquiry #" : kind === "mobile_model" ? "Update · Mobile + model" : "New";

  return (
    <div>
      <PageHeader title="Upload Lead Data" subtitle="Daily enquiry export and follow-up summary from the lead app" />

      <div className="p-4 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Enquiry export lane */}
          <div className="glass rounded-2xl p-4 shadow-card">
            <div className="flex items-center gap-3 mb-3">
              <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-medium">1. Enquiry export</div>
                <div className="text-xs text-muted-foreground">
                  Creates new enquiries; repeats are merged, never duplicated.
                </div>
              </div>
            </div>
            <input
              ref={enquiryRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => onPickEnquiry(e.target.files?.[0] ?? null)}
            />
            <Button variant="outline" size="sm" disabled={busy} onClick={() => enquiryRef.current?.click()}>
              <UploadCloud className="h-4 w-4" /> Select enquiry file
            </Button>
          </div>

          {/* Follow-up summary lane */}
          <div className="glass rounded-2xl p-4 shadow-card">
            <div className="flex items-center gap-3 mb-3">
              <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                <Phone className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-medium">2. Follow-up summary</div>
                <div className="text-xs text-muted-foreground">
                  Update-only — refreshes matched enquiries with the new file's activity.
                </div>
              </div>
            </div>
            <input
              ref={followUpRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => onPickFollowUp(e.target.files?.[0] ?? null)}
            />
            <Button variant="outline" size="sm" disabled={busy} onClick={() => followUpRef.current?.click()}>
              <UploadCloud className="h-4 w-4" /> Select follow-up file
            </Button>
          </div>
        </div>

        {mode && file && (
          <div className="glass rounded-2xl p-4 shadow-card">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-medium">{file.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {mode === "enquiry" ? "Enquiry export" : "Follow-up summary"} — matched by Enquiry #, then mobile +
                    model
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" disabled={busy} onClick={reset}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={busy || !canImport}
                  onClick={confirmImport}
                  className="bg-gradient-primary text-white shadow-glow"
                >
                  <CheckCircle2 className="h-4 w-4" /> Confirm import ({writeCount})
                </Button>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap gap-2 text-xs">
                {mode === "enquiry" ? (
                  <>
                    <span className="rounded-full bg-primary/10 px-3 py-1 text-primary">
                      {newPlans.length} new enquiries
                    </span>
                    <span className="rounded-full bg-sky-500/10 px-3 py-1 text-sky-600">
                      {updByNo.length} updates · Enquiry #
                    </span>
                    <span className="rounded-full bg-violet-500/10 px-3 py-1 text-violet-600">
                      {updByPair.length} updates · same mobile + model
                    </span>
                    <span className="rounded-full bg-muted px-3 py-1 text-muted-foreground">
                      {unchangedPlans.length} no change — skipped
                    </span>
                    <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-emerald-600">
                      {inSalesRows.length} already in Capture Leads / invoiced
                    </span>
                  </>
                ) : (
                  <>
                    <span className="rounded-full bg-primary/10 px-3 py-1 text-primary">
                      {changedPlans.length} enquiries to update
                    </span>
                    <span className="rounded-full bg-muted px-3 py-1 text-muted-foreground">
                      {unchangedPlans.length} no change — skipped
                    </span>
                    {fuByPair.length > 0 && (
                      <span className="rounded-full bg-violet-500/10 px-3 py-1 text-violet-600">
                        {fuByPair.length} matched by mobile + model
                      </span>
                    )}
                  </>
                )}

                <span className="rounded-full bg-muted px-3 py-1 text-muted-foreground">
                  {headers.length} columns detected
                </span>
                {skipped > 0 && (
                  <span className="rounded-full bg-amber-500/10 px-3 py-1 text-amber-600">
                    <AlertTriangle className="mr-1 inline h-3 w-3" />
                    {skipped} rows skipped
                  </span>
                )}
                {dupes.length > 0 && (
                  <span className="rounded-full bg-amber-500/10 px-3 py-1 text-amber-600">
                    {dupes.length} duplicate Enquiry # in file — last one kept
                  </span>
                )}
                {notFound.length > 0 && (
                  <span className="rounded-full bg-amber-500/10 px-3 py-1 text-amber-600">
                    {notFound.length} not found — upload the enquiry export first
                  </span>
                )}
                {ctx && (
                  <span
                    className={`rounded-full px-3 py-1 ${unmatchedRows > 0 ? "bg-amber-500/10 text-amber-600" : "bg-emerald-500/10 text-emerald-600"}`}
                  >
                    {(mode === "enquiry" ? parsed.length : followUps.length) - unmatchedRows} rows matched to an
                    executive
                    {unmatchedRows > 0 ? ` · ${unmatchedRows} without a staff match` : ""}
                  </span>
                )}

                {!canImport && (
                  <span className="rounded-full bg-destructive/10 px-3 py-1 text-destructive">
                    You do not have permission to import
                  </span>
                )}
              </div>

              {importFailures.length > 0 && (
                <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs">
                  <div className="font-medium text-destructive">
                    {savedRows} rows saved · {importFailures.length} failed
                  </div>
                  <div className="mt-1 space-y-1 text-muted-foreground">
                    {importFailures.slice(0, 10).map((failure) => (
                      <div key={failure.enquiryNo}>
                        <span className="font-medium text-foreground">{failure.enquiryNo}</span>: {failure.reason}
                      </div>
                    ))}
                    {importFailures.length > 10 && <div>+{importFailures.length - 10} more failed rows</div>}
                  </div>
                </div>
              )}

              {unmatchedExecs.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
                  <div className="mb-1 font-medium text-amber-600">
                    <AlertTriangle className="mr-1 inline h-3 w-3" />
                    No staff record for these executives — their leads will have no dealer / branch
                  </div>
                  <div className="text-muted-foreground">
                    {unmatchedExecs.slice(0, 12).map((u) => `${u.name} (${u.rows})`).join(", ")}
                    {unmatchedExecs.length > 12 ? ` +${unmatchedExecs.length - 12} more` : ""}
                  </div>
                  <div className="mt-1 text-muted-foreground">
                    Add them in the Staff Directory with the right branch, then upload again.
                  </div>
                </div>
              )}



              <div className="w-full overflow-x-auto">
                <DataTable
                  columns={
                    mode === "enquiry"
                      ? ["Match", "Changes", "Enquiry #", "Customer", "Mobile", "Stage", "Division", "Executive", "Model"]
                      : ["Match", "Changes", "Enquiry #", "Customer", "Executive", "Follow-ups", "Last follow-up", "Next follow-up"]
                  }
                >
                  {mode === "enquiry"
                    ? (preview as Classified<ParsedEnquiry>[]).map((c) => (
                        <tr key={c.row.enquiry_no} className="border-b border-glass-border/60 last:border-0">
                          <td className="px-4 py-2 text-xs">{matchLabel(c.kind)}</td>
                          <td className="px-4 py-2 text-xs text-muted-foreground">{changeLabel(c.row.enquiry_no)}</td>
                          <td className="px-4 py-2 text-xs">{c.row.enquiry_no}</td>
                          <td className="px-4 py-2 text-xs">{c.row.customer_name ?? "—"}</td>
                          <td className="px-4 py-2 text-xs">{c.row.mobile ?? "—"}</td>
                          <td className="px-4 py-2 text-xs">{cycleLabel(c.row.sales_cycle)}</td>
                          <td className="px-4 py-2 text-xs">{c.row.division_name ?? "—"}</td>
                          <td className="px-4 py-2 text-xs">{c.row.dse_name ?? "—"}</td>
                          <td className="px-4 py-2 text-xs">
                            {[c.row.model_name, c.row.model_variant].filter(Boolean).join(" · ") || "—"}
                          </td>
                        </tr>
                      ))
                    : (preview as Classified<ParsedFollowUp>[]).map((c) => (
                        <tr key={c.row.enquiry_no} className="border-b border-glass-border/60 last:border-0">
                          <td className="px-4 py-2 text-xs">{matchLabel(c.kind)}</td>
                          <td className="px-4 py-2 text-xs text-muted-foreground">{changeLabel(c.row.enquiry_no)}</td>
                          <td className="px-4 py-2 text-xs">{c.row.enquiry_no}</td>
                          <td className="px-4 py-2 text-xs">{c.row.customer_name ?? "—"}</td>
                          <td className="px-4 py-2 text-xs">{c.row.dse_name ?? "—"}</td>
                          <td className="px-4 py-2 text-xs">{c.row.follow_up_count ?? "—"}</td>
                          <td className="px-4 py-2 text-xs">
                            {c.row.last_follow_up_date
                              ? format(new Date(c.row.last_follow_up_date), "dd MMM yyyy")
                              : "—"}
                          </td>
                          <td className="px-4 py-2 text-xs">
                            {c.row.next_follow_up_date
                              ? format(new Date(c.row.next_follow_up_date), "dd MMM yyyy")
                              : "—"}
                          </td>
                        </tr>
                      ))}

                </DataTable>
              </div>
              <div className="text-xs text-muted-foreground">
                Showing the first {preview.length} rows. Detected columns: {headers.slice(0, 12).join(", ")}
                {headers.length > 12 ? ` +${headers.length - 12} more` : ""}
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="text-sm font-medium">Recent imports</div>
          {(historyQ.data ?? []).length === 0 ? (
            <EmptyState
              icon={UploadCloud}
              title="No imports yet"
              description="Upload the daily enquiry export or follow-up summary to populate lead data."
            />
          ) : (
            <div className="w-full overflow-x-auto">
              <DataTable
                columns={[
                  { label: "File", sortKey: "file" },
                  { label: "Source", sortKey: "source" },
                  { label: "Rows", sortKey: "rows" },
                  { label: "New", sortKey: "new" },
                  { label: "Updated", sortKey: "updated" },
                  { label: "When", sortKey: "when" },
                ]}
                sort={histSort.sort}
                onSortChange={histSort.toggleSort}
              >
                {histSort.sortRows(historyQ.data ?? []).map((h) => (
                  <tr key={h.id} className="border-b border-glass-border/60 last:border-0">
                    <td className="px-4 py-2 text-xs">{h.file_name ?? "—"}</td>
                    <td className="px-4 py-2 text-xs">
                      {h.source === "follow_up_summary" ? "Follow-up summary" : "Enquiry export"}
                    </td>
                    <td className="px-4 py-2 text-xs">{h.rows_read}</td>
                    <td className="px-4 py-2 text-xs">{h.rows_inserted}</td>
                    <td className="px-4 py-2 text-xs">{h.rows_updated}</td>
                    <td className="px-4 py-2 text-xs whitespace-nowrap">
                      {formatDate(h.created_at, "dd MMM yyyy")} {formatTime(h.created_at, "HH:mm")}
                    </td>
                  </tr>
                ))}
              </DataTable>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
