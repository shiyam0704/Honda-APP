import { useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  FileSpreadsheet,
  GitCompareArrows,
  HelpCircle,
  Loader2,
  PhoneCall,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useWorkspace } from "@/hooks/use-workspace";
import { listEmployees, selectMany, unwrap } from "@/services/database";
import { formatDate, formatTime } from "@/lib/format";
import type { EmployeeLite } from "@/lib/employee-match";
import {
  CALL_FIELD_LABELS,
  importCallRecordsInChunks,
  parseCallReportBuffer,
  prepareCallRows,
  type CallColumnMap,
  type CallFieldKey,
  type ImportCallProgress,
  type ParsedCallSheet,
} from "@/lib/call-records";

export const Route = createFileRoute("/c/$slug/uploads_/calls")({
  head: () => ({
    meta: [
      { title: "Upload Call Records — Smart Work Plus" },
      { name: "description", content: "Upload periodic salesperson call history reports." },
      { property: "og:title", content: "Upload Call Records — Smart Work Plus" },
      { property: "og:description", content: "Upload periodic salesperson call history reports." },
    ],
  }),
  component: UploadCallRecordsPage,
});

interface UploadLogRow {
  id: string;
  file_name: string;
  rows_read: number;
  rows_inserted: number;
  rows_skipped: number;
  rows_invalid: number;
  date_from: string | null;
  date_to: string | null;
  status: string;
  error_message: string | null;
  created_at: string;
}

const NONE_COL = "__none__";

function UploadCallRecordsPage() {
  const { slug } = Route.useParams();
  const qc = useQueryClient();
  const { currentWorkspace, user, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const canImport = hasPermission("leads.import");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsedSheet, setParsedSheet] = useState<ParsedCallSheet | null>(null);
  const [columnMap, setColumnMap] = useState<CallColumnMap | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<ImportCallProgress | null>(null);
  const [showMapping, setShowMapping] = useState(false);

  const uploadsQ = useQuery({
    queryKey: ["call-record-uploads", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await selectMany<UploadLogRow>({
          table: "call_record_uploads",
          columns:
            "id, file_name, rows_read, rows_inserted, rows_skipped, rows_invalid, date_from, date_to, status, error_message, created_at",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "created_at", ascending: false },
          limit: 25,
        }),
      ),
  });

  const employeesQ = useQuery({
    queryKey: ["call-upload-employees", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(await listEmployees<EmployeeLite>(wsId!, { columns: "id, name, dealer_id, location_id" })),
  });

  const preparedPreview = useMemo(() => {
    if (!parsedSheet || !columnMap || !columnMap.uniqueId) return null;
    try {
      return prepareCallRows(parsedSheet.rawRows, columnMap);
    } catch {
      return null;
    }
  }, [parsedSheet, columnMap]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setSelectedFile(file);
    setParseError(null);
    setParsedSheet(null);
    setColumnMap(null);
    setProgress(null);

    try {
      const buf = await file.arrayBuffer();
      const parsed = parseCallReportBuffer(buf);
      setParsedSheet(parsed);
      setColumnMap(parsed.detectedMap);
      if (!parsed.detectedMap.uniqueId) {
        setShowMapping(true);
        setParseError("Could not auto-detect the UniqueId column. Please map it below before importing.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to parse the selected file.";
      setParseError(msg);
      toast.error(msg);
    }
  }

  async function handleImport() {
    if (!wsId || !selectedFile || !parsedSheet || !columnMap?.uniqueId || !preparedPreview) return;
    if (!preparedPreview.validRows.length) {
      toast.error("No valid rows with UniqueId were found to import.");
      return;
    }

    setImporting(true);
    setProgress({ processed: 0, total: preparedPreview.validRows.length, inserted: 0, skipped: preparedPreview.inFileDuplicates });

    try {
      const result = await importCallRecordsInChunks({
        workspaceId: wsId,
        userId: user?.id,
        fileName: selectedFile.name,
        fileSize: selectedFile.size,
        rawRowsCount: parsedSheet.rawRows.length,
        prepared: preparedPreview,
        employees: employeesQ.data ?? [],
        onProgress: (p) => setProgress(p),
      });

      toast.success(
        `Imported ${result.rowsInserted.toLocaleString()} new calls (${result.rowsSkipped.toLocaleString()} skipped by UniqueId).`,
      );
      await qc.invalidateQueries({ queryKey: ["call-record-uploads", wsId] });
      setSelectedFile(null);
      setParsedSheet(null);
      setColumnMap(null);
      setShowMapping(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Call record import failed.";
      toast.error(msg);
    } finally {
      setImporting(false);
    }
  }

  if (!canImport) {
    return (
      <div className="p-6">
        <EmptyState
          icon={PhoneCall}
          title="Permission required"
          description="You do not have permission to upload call records."
        />
      </div>
    );
  }

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.processed / progress.total) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        backTo={`/c/${slug}/uploads`}
        title={
          <span className="inline-flex items-center gap-2">
            <span>Upload Call Records</span>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground transition-colors"
                    aria-label="Upload help"
                  >
                    <HelpCircle className="h-4 w-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs text-xs font-normal">
                  Upload CSV, XLS, or XLSX Periodic Call History Reports. Duplicate UniqueIds are
                  automatically skipped so you can safely re-upload overlapping date ranges.
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </span>
        }
        subtitle="Periodic salesperson call history"
        actions={
          <Link to="/c/$slug/uploads/call-vs-followup" params={{ slug }}>
            <Button variant="outline" className="gap-2">
              <GitCompareArrows className="h-4 w-4" />
              Call vs Follow-up
            </Button>
          </Link>
        }
      />

      <div className="px-4 sm:px-6 space-y-6">
        {/* Upload Card */}
        <div className="glass rounded-2xl p-6 shadow-card space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold">Choose your call report</h2>
              <p className="text-sm text-muted-foreground">
                Upload the Periodic Call History Report as CSV or Excel. Existing calls are skipped
                by UniqueId. Calls stay private within your company.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xls,.xlsx"
                className="hidden"
                onChange={handleFileChange}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
              >
                <FileSpreadsheet className="h-4 w-4 mr-2" />
                Choose File
              </Button>
              <Button
                type="button"
                onClick={handleImport}
                disabled={importing || !selectedFile || !preparedPreview || !preparedPreview.validRows.length}
              >
                {importing ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4 mr-2" />
                )}
                Import calls
              </Button>
            </div>
          </div>

          {selectedFile && (
            <div className="rounded-xl border border-border/60 bg-background/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>{selectedFile.name}</span>
                  <span className="text-xs text-muted-foreground">
                    ({(selectedFile.size / 1024).toFixed(1)} KB)
                  </span>
                </div>
                {parsedSheet && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowMapping((s) => !s)}
                  >
                    {showMapping ? "Hide column mapping" : "Verify column mapping"}
                  </Button>
                )}
              </div>

              {parseError && (
                <p className="text-xs text-destructive">{parseError}</p>
              )}

              {parsedSheet && preparedPreview && (
                <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                  <span>
                    Rows read: <strong className="text-foreground">{parsedSheet.rawRows.length.toLocaleString()}</strong>
                  </span>
                  <span>
                    Ready to import: <strong className="text-foreground">{preparedPreview.validRows.length.toLocaleString()}</strong>
                  </span>
                  {preparedPreview.inFileDuplicates > 0 && (
                    <span>
                      In-file duplicates: <strong className="text-foreground">{preparedPreview.inFileDuplicates.toLocaleString()}</strong>
                    </span>
                  )}
                  {preparedPreview.invalidRows > 0 && (
                    <span>
                      Missing UniqueId: <strong className="text-amber-500">{preparedPreview.invalidRows.toLocaleString()}</strong>
                    </span>
                  )}
                </div>
              )}

              {showMapping && parsedSheet && columnMap && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-border/50">
                  {(Object.keys(CALL_FIELD_LABELS) as CallFieldKey[]).map((key) => {
                    const meta = CALL_FIELD_LABELS[key];
                    return (
                      <div key={key} className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground">
                          {meta.label}
                          {meta.required ? " *" : ""}
                        </label>
                        <Select
                          value={columnMap[key] || NONE_COL}
                          onValueChange={(val) =>
                            setColumnMap((prev) =>
                              prev ? { ...prev, [key]: val === NONE_COL ? "" : val } : prev,
                            )
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Not mapped" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NONE_COL}>— Not mapped —</SelectItem>
                            {parsedSheet.headers.map((h) => (
                              <SelectItem key={h} value={h}>
                                {h}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  })}
                </div>
              )}

              {progress && (
                <div className="space-y-1.5 pt-2">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>
                      Processing {progress.processed.toLocaleString()} / {progress.total.toLocaleString()} ({pct}%)
                    </span>
                    <span>
                      {progress.inserted.toLocaleString()} inserted · {progress.skipped.toLocaleString()} skipped
                    </span>
                  </div>
                  <Progress value={pct} className="h-2" />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Recent Uploads */}
        <div className="glass rounded-2xl p-6 shadow-card space-y-4">
          <h2 className="text-base font-semibold">Recent uploads</h2>
          {uploadsQ.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-6">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading upload history...
            </div>
          ) : !uploadsQ.data?.length ? (
            <EmptyState
              icon={PhoneCall}
              title="No call uploads yet"
              description="Upload your first Periodic Call History Report above."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/60 text-left text-xs text-muted-foreground">
                    <th className="py-2.5 pr-4 font-medium">File</th>
                    <th className="py-2.5 pr-4 font-medium">Date Range</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Read</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Inserted</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Skipped</th>
                    <th className="py-2.5 pr-4 font-medium">Status</th>
                    <th className="py-2.5 font-medium">Uploaded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {uploadsQ.data.map((u) => (
                    <tr key={u.id} className="hover:bg-muted/20">
                      <td className="py-2.5 pr-4 font-medium">{u.file_name}</td>
                      <td className="py-2.5 pr-4 text-xs text-muted-foreground">
                        {u.date_from || u.date_to
                          ? `${u.date_from ? formatDate(u.date_from) : "—"} → ${u.date_to ? formatDate(u.date_to) : "—"}`
                          : "—"}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums">
                        {u.rows_read.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-emerald-500 font-medium">
                        {u.rows_inserted.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-muted-foreground">
                        {u.rows_skipped.toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                            u.status === "completed"
                              ? "bg-emerald-500/10 text-emerald-500"
                              : u.status === "failed"
                                ? "bg-destructive/10 text-destructive"
                                : "bg-amber-500/10 text-amber-500"
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                        {formatDate(u.created_at)} {formatTime(u.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
