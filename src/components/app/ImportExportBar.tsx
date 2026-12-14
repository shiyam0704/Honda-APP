import { type ReactNode, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { AlertTriangle, Download, FileSpreadsheet, FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface ImportError {
  rowNumber: number;
  sheet?: string;
  ref?: string;
  field?: string;
  error: string;
}

export interface ImportSkippedRow {
  rowNumber: number;
  sheet?: string;
  ref?: string;
  reason: string;
}

export interface ImportResult {
  totalRows?: number;
  inserted: number;
  updated?: number;
  skipped?: number;
  skippedRows?: ImportSkippedRow[];
  errors: ImportError[];
  statusMessage?: string;
}

export interface ColumnMappingField {
  key: string;
  label: string;
  required?: boolean;
}

export interface ImportContext {
  sheetName?: string;
  headerRowNumber?: number | null;
  columnMap?: Record<string, string>;
  defaults?: Record<string, string>;
}

export interface ColumnMappingConfig {
  fields: readonly ColumnMappingField[];
  preferredSheetNames?: string[];
  headerAliases: string[][];
  autoMapColumn: (header: string) => string;
  renderDefaults?: (args: {
    mappedFields: ReadonlySet<string>;
    defaults: Record<string, string>;
    setDefault: (key: string, value: string) => void;
  }) => ReactNode;
}

interface ImportExportBarProps {
  entity: string; // "employees", "categories", ...
  disabled?: boolean;
  disableImport?: boolean;
  onTemplate: () => void;
  onExport: () => void;
  onImport: (file: File, context?: ImportContext) => Promise<ImportResult>;
  columnMapping?: ColumnMappingConfig;
}

function resolveImportSummary(res: ImportResult, entity: string): { text: string; tone: "ok" | "warn" | "error" } {
  if (res.statusMessage) {
    const tone =
      res.errors.length > 0 && res.inserted + (res.updated ?? 0) === 0
        ? "error"
        : res.errors.length > 0
          ? "warn"
          : "ok";
    return { text: res.statusMessage, tone };
  }
  const inserted = res.inserted ?? 0;
  const updated = res.updated ?? 0;
  const skipped = res.skipped ?? 0;
  const errCount = res.errors.length;
  const total = res.totalRows ?? inserted + updated + skipped + errCount;

  if (total === 0 && errCount === 0) {
    return { text: `No ${entity} data found in the uploaded file.`, tone: "error" };
  }
  if (errCount > 0 && inserted === 0 && updated === 0) {
    return { text: "Import failed. Review the row errors below.", tone: "error" };
  }
  if (errCount > 0) {
    return { text: "Import completed with errors. Review failed rows below.", tone: "warn" };
  }
  if (inserted === 0 && updated === 0 && skipped > 0) {
    return { text: "No changes required for existing records.", tone: "ok" };
  }
  return { text: "Import completed successfully.", tone: "ok" };
}

function buildAutoColumnMap(
  columns: readonly string[],
  autoMapColumn: (header: string) => string,
): Record<string, string> {
  const map: Record<string, string> = {};
  const usedTargets = new Set<string>();
  for (const col of columns) {
    const target = autoMapColumn(col);
    if (target && target !== "ignore" && !usedTargets.has(target)) {
      map[col] = target;
      usedTargets.add(target);
    } else {
      map[col] = "ignore";
    }
  }
  return map;
}

export function ImportExportBar({
  entity,
  disabled,
  disableImport,
  onTemplate,
  onExport,
  onImport,
  columnMapping,
}: ImportExportBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewSheet, setPreviewSheet] = useState<string>("");
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [defaults, setDefaults] = useState<Record<string, string>>({});

  async function handleFile(file: File | null) {
    if (!file) return;
    setResult(null);
    setPreview(null);
    setPendingFile(file);
    setDefaults({});
    setOpen(true);
    setBusy(true);
    try {
      const pv = await buildFilePreview(file, columnMapping);
      setPreview(pv);
      const initialSheet = pv.defaultSheetName || pv.sheets[0]?.name || "";
      setPreviewSheet(initialSheet);
      if (columnMapping) {
        const sheetObj = pv.sheets.find((s) => s.name === initialSheet) ?? pv.sheets[0];
        setColumnMap(buildAutoColumnMap(sheetObj?.columns ?? [], columnMapping.autoMapColumn));
      } else {
        setColumnMap({});
      }
    } catch (e) {
      setResult({
        totalRows: 0,
        inserted: 0,
        updated: 0,
        skipped: 0,
        errors: [{ rowNumber: 0, error: e instanceof Error ? e.message : "Could not read file" }],
        statusMessage: "Import failed. Could not read the selected file.",
      });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function handleSheetChange(name: string) {
    setPreviewSheet(name);
    if (columnMapping && preview) {
      const sheetObj = preview.sheets.find((s) => s.name === name);
      setColumnMap(buildAutoColumnMap(sheetObj?.columns ?? [], columnMapping.autoMapColumn));
    }
  }

  const activePreviewSheet = useMemo(() => {
    if (!preview) return null;
    return preview.sheets.find((s) => s.name === previewSheet) ?? preview.sheets[0] ?? null;
  }, [preview, previewSheet]);

  const mappingValidation = useMemo(() => {
    if (!columnMapping || !activePreviewSheet) {
      return { duplicateTargets: [] as string[], missingRequired: [] as string[], mappedFields: new Set<string>() };
    }
    const counts = new Map<string, number>();
    const mappedFields = new Set<string>();
    for (const col of activePreviewSheet.columns) {
      const target = columnMap[col] ?? "ignore";
      if (target !== "ignore") {
        counts.set(target, (counts.get(target) ?? 0) + 1);
        mappedFields.add(target);
      }
    }
    const duplicateTargets = Array.from(counts.entries())
      .filter(([, c]) => c > 1)
      .map(([k]) => columnMapping.fields.find((f) => f.key === k)?.label ?? k);
    const missingRequired = columnMapping.fields
      .filter((f) => f.required && !mappedFields.has(f.key))
      .map((f) => f.label);
    return { duplicateTargets, missingRequired, mappedFields };
  }, [columnMapping, activePreviewSheet, columnMap]);

  async function confirmImport() {
    const file = pendingFile;
    if (!file || busy) return;
    if (mappingValidation.duplicateTargets.length > 0 || mappingValidation.missingRequired.length > 0) return;

    setBusy(true);
    setPreview(null);
    try {
      const ctx: ImportContext | undefined = columnMapping
        ? {
            sheetName: activePreviewSheet?.name,
            headerRowNumber: activePreviewSheet?.headerRowNumber ?? null,
            columnMap,
            defaults,
          }
        : undefined;
      const res = await onImport(file, ctx);
      setResult(res);
      const summary = resolveImportSummary(res, entity);
      const changed = (res.inserted ?? 0) + (res.updated ?? 0);
      if (summary.tone === "error") {
        toast.error(summary.text);
      } else if (summary.tone === "warn") {
        toast.warning(`${changed} ${entity} saved, ${res.errors.length} row(s) had errors`);
      } else if (changed > 0) {
        toast.success(`Imported ${changed} ${entity}`);
      } else {
        toast.info(summary.text);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Import failed";
      setResult({
        totalRows: 0,
        inserted: 0,
        updated: 0,
        skipped: 0,
        errors: [{ rowNumber: 0, error: msg }],
        statusMessage: "Import failed.",
      });
      toast.error(msg);
    } finally {
      setBusy(false);
      setPendingFile(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function closeDialog() {
    if (busy) return;
    setOpen(false);
    setPreview(null);
    setPendingFile(null);
    setResult(null);
    setColumnMap({});
    setDefaults({});
  }

  function downloadErrorReport() {
    if (!result) return;
    const rows = [
      ...result.errors.map((e) => ({
        Outcome: "Error",
        Sheet: e.sheet ?? "",
        Row: e.rowNumber || "",
        Ref: e.ref ?? "",
        Field: e.field ?? "",
        Details: e.error,
      })),
      ...(result.skippedRows ?? []).map((s) => ({
        Outcome: "Skipped",
        Sheet: s.sheet ?? "",
        Row: s.rowNumber || "",
        Ref: s.ref ?? "",
        Field: "",
        Details: s.reason,
      })),
    ];
    if (rows.length === 0) return;
    const ws = XLSX.utils.json_to_sheet(rows, {
      header: ["Outcome", "Sheet", "Row", "Ref", "Field", "Details"],
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Import Report");
    XLSX.writeFile(wb, `${entity}-import-report.xlsx`);
  }

  const summary = result ? resolveImportSummary(result, entity) : null;
  const totalDetected = result
    ? (result.totalRows ?? result.inserted + (result.updated ?? 0) + (result.skipped ?? 0) + result.errors.length)
    : 0;
  const skippedCount = result?.skipped ?? 0;
  const hasReportRows = Boolean(result && (result.errors.length > 0 || (result.skippedRows?.length ?? 0) > 0));
  const confirmRowCount = columnMapping ? (activePreviewSheet?.totalRows ?? 0) : (preview?.totalRows ?? 0);
  const confirmDisabled =
    busy ||
    confirmRowCount === 0 ||
    mappingValidation.duplicateTargets.length > 0 ||
    mappingValidation.missingRequired.length > 0;

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        onChange={(e) => void handleFile(e.target.files?.[0] ?? null)}
      />
      <Button variant="outline" size="sm" onClick={onTemplate} disabled={disabled} title="Download template">
        <FileSpreadsheet className="h-4 w-4" /> <span className="hidden sm:inline">Template</span>
      </Button>
      <Button variant="outline" size="sm" onClick={onExport} disabled={disabled} title={`Export ${entity}`}>
        <Download className="h-4 w-4" /> <span className="hidden sm:inline">Export</span>
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => inputRef.current?.click()}
        disabled={disabled || disableImport}
        title="Import from Excel or CSV"
      >
        <FileUp className="h-4 w-4" /> <span className="hidden sm:inline">Import</span>
      </Button>

      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : closeDialog())}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle>Import {entity}</DialogTitle>
            <DialogDescription>
              {busy
                ? pendingFile
                  ? "Importing records…"
                  : "Reading your file…"
                : summary
                  ? summary.text
                  : preview
                    ? `Preview of ${preview.fileName} — verify column mappings and sample rows before confirming.`
                    : "Pick an .xlsx, .xls or .csv file matching the template."}
            </DialogDescription>
          </DialogHeader>
          {result && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Total rows</div>
                  <div className="text-lg font-semibold">{totalDetected}</div>
                </div>
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Inserted</div>
                  <div className="text-lg font-semibold text-emerald-600 dark:text-emerald-400">
                    {result.inserted}
                  </div>
                </div>
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Updated</div>
                  <div className="text-lg font-semibold">{result.updated ?? 0}</div>
                </div>
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Skipped</div>
                  <div className="text-lg font-semibold text-amber-600 dark:text-amber-400">
                    {skippedCount}
                  </div>
                </div>
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Errors</div>
                  <div className="text-lg font-semibold text-destructive">{result.errors.length}</div>
                </div>
              </div>
              {result.errors.length > 0 && (
                <div className="max-h-64 overflow-y-auto scrollbar-thin rounded-xl border border-glass-border/60">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-card/90 backdrop-blur">
                      <tr>
                        <th className="text-left px-2 py-1.5">Row</th>
                        <th className="text-left px-2 py-1.5">Employee / Ref</th>
                        <th className="text-left px-2 py-1.5">Field</th>
                        <th className="text-left px-2 py-1.5">Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.errors.map((e, i) => (
                        <tr key={i} className="border-t border-glass-border/40">
                          <td className="px-2 py-1.5">{e.rowNumber || "—"}</td>
                          <td className="px-2 py-1.5 text-muted-foreground">
                            {[e.sheet, e.ref].filter(Boolean).join(" · ") || "—"}
                          </td>
                          <td className="px-2 py-1.5 text-muted-foreground">{e.field || "—"}</td>
                          <td className="px-2 py-1.5 text-destructive">{e.error}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {(result.skippedRows?.length ?? 0) > 0 && (
                <div className="max-h-48 overflow-y-auto scrollbar-thin rounded-xl border border-glass-border/60">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-card/90 backdrop-blur">
                      <tr>
                        <th className="text-left px-2 py-1.5">Row</th>
                        <th className="text-left px-2 py-1.5">Skipped Ref</th>
                        <th className="text-left px-2 py-1.5">Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.skippedRows!.map((s, i) => (
                        <tr key={i} className="border-t border-glass-border/40">
                          <td className="px-2 py-1.5">{s.rowNumber || "—"}</td>
                          <td className="px-2 py-1.5 text-muted-foreground">
                            {[s.sheet, s.ref].filter(Boolean).join(" · ") || "—"}
                          </td>
                          <td className="px-2 py-1.5 text-muted-foreground">{s.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
          {preview && !result && (
            <ImportPreview
              preview={preview}
              activeSheet={previewSheet}
              onSheetChange={handleSheetChange}
              columnMapping={columnMapping}
              columnMap={columnMap}
              onColumnMapChange={(col, target) => setColumnMap((prev) => ({ ...prev, [col]: target }))}
              duplicateTargets={mappingValidation.duplicateTargets}
              missingRequired={mappingValidation.missingRequired}
              mappedFields={mappingValidation.mappedFields}
              defaults={defaults}
              setDefault={(key, value) => setDefaults((prev) => ({ ...prev, [key]: value }))}
            />
          )}
          <DialogFooter>
            {hasReportRows && (
              <Button variant="outline" onClick={downloadErrorReport}>
                <Download className="h-4 w-4" /> Download report
              </Button>
            )}
            {preview && !result ? (
              <>
                <Button variant="outline" onClick={closeDialog} disabled={busy}>
                  Cancel
                </Button>
                <Button onClick={() => void confirmImport()} disabled={confirmDisabled}>
                  {busy ? "Importing…" : `Confirm import (${confirmRowCount} rows)`}
                </Button>
              </>
            ) : (
              <Button onClick={closeDialog} disabled={busy}>
                {busy ? "…" : "Close"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export interface PreviewSheet {
  name: string;
  headerRowNumber: number | null;
  columns: string[];
  rows: { rowNumber: number; data: Record<string, unknown> }[];
  totalRows: number;
}

export interface FilePreview {
  fileName: string;
  defaultSheetName: string;
  sheets: PreviewSheet[];
  totalRows: number;
}

const PREVIEW_ROWS = 5;

function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, "");
}

/**
 * Reusable header normalizer: strips UTF-8 BOM, removes asterisks/punctuation,
 * normalizes case and whitespace so "S.NO", "S.No.", "EXECUTIVE NAME", and
 * "Phone_Number*" all map cleanly.
 */
export function normalizeHeaderKey(raw: unknown): string {
  return stripBom(String(raw ?? ""))
    .replace(/[*#]+/g, "")
    .replace(/[._\-/:()]+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export async function readWorkbook(file: File, cellDates = false): Promise<XLSX.WorkBook> {
  const buf = await file.arrayBuffer();
  const isCsv = /\.csv$/i.test(file.name) || file.type === "text/csv";
  if (isCsv) {
    // HMSI portal exports are often UTF-16 (LE/BE, with a BOM) and tab-separated;
    // decoding those as UTF-8 leaves NUL bytes in every cell and nothing matches.
    const bytes = new Uint8Array(buf);
    const encoding =
      bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
      : bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be"
      : "utf-8";
    const text = stripBom(new TextDecoder(encoding).decode(bytes));
    return XLSX.read(text, { type: "string", raw: true, cellDates });
  }
  return XLSX.read(buf, { type: "array", cellDates });
}

export async function buildFilePreview(
  file: File,
  columnMapping?: ColumnMappingConfig,
): Promise<FilePreview> {
  const wb = await readWorkbook(file);

  if (columnMapping) {
    const bestOverall = extractSheetRowsSmartFromWorkbook(wb, {
      preferredSheetNames: columnMapping.preferredSheetNames,
      headerAliases: columnMapping.headerAliases,
      raw: false,
    });
    const sheets: PreviewSheet[] = wb.SheetNames.map((name) => {
      const single = extractSheetRowsSmartFromSheet(wb.Sheets[name], name, columnMapping.headerAliases, false);
      return {
        name,
        headerRowNumber: single.headerRowNumber,
        columns: single.headers,
        rows: single.rows.slice(0, PREVIEW_ROWS).map((r) => ({ rowNumber: r.rowNumber, data: r.raw })),
        totalRows: single.rows.length,
      };
    });
    const defaultSheetName = bestOverall.sheetName ?? sheets[0]?.name ?? "";
    const chosen = sheets.find((s) => s.name === defaultSheetName) ?? sheets[0];
    return {
      fileName: file.name,
      defaultSheetName,
      sheets,
      totalRows: chosen?.totalRows ?? 0,
    };
  }

  const sheets: PreviewSheet[] = wb.SheetNames.map((name) => {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], {
      defval: "",
      raw: false,
    });
    const nonEmpty: { rowNumber: number; data: Record<string, unknown> }[] = [];
    rows.forEach((r, idx) => {
      if (Object.values(r).some((v) => String(v ?? "").trim() !== "")) {
        nonEmpty.push({ rowNumber: idx + 2, data: r });
      }
    });
    const columns: string[] = [];
    for (const r of nonEmpty.slice(0, 50)) {
      for (const k of Object.keys(r.data)) {
        const clean = stripBom(k).trim();
        if (clean && !columns.includes(clean)) columns.push(clean);
      }
    }
    return {
      name,
      headerRowNumber: columns.length ? 1 : null,
      columns,
      rows: nonEmpty.slice(0, PREVIEW_ROWS),
      totalRows: nonEmpty.length,
    };
  });
  return {
    fileName: file.name,
    defaultSheetName: sheets[0]?.name ?? "",
    sheets,
    totalRows: sheets.reduce((a, s) => a + s.totalRows, 0),
  };
}

function ImportPreview({
  preview,
  activeSheet,
  onSheetChange,
  columnMapping,
  columnMap,
  onColumnMapChange,
  duplicateTargets,
  missingRequired,
  mappedFields,
  defaults,
  setDefault,
}: {
  preview: FilePreview;
  activeSheet: string;
  onSheetChange: (name: string) => void;
  columnMapping?: ColumnMappingConfig;
  columnMap: Record<string, string>;
  onColumnMapChange: (col: string, target: string) => void;
  duplicateTargets: string[];
  missingRequired: string[];
  mappedFields: ReadonlySet<string>;
  defaults: Record<string, string>;
  setDefault: (key: string, value: string) => void;
}) {
  const sheet = preview.sheets.find((s) => s.name === activeSheet) ?? preview.sheets[0];
  if (!sheet) return <p className="text-sm text-muted-foreground">No sheets found in this file.</p>;

  const fieldLabel = (key: string) => {
    if (key === "ignore") return "Ignore";
    return columnMapping?.fields.find((f) => f.key === key)?.label ?? key;
  };

  return (
    <div className="space-y-3">
      {preview.sheets.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {preview.sheets.map((s) => (
            <Button
              key={s.name}
              type="button"
              size="sm"
              variant={s.name === sheet.name ? "default" : "outline"}
              onClick={() => onSheetChange(s.name)}
            >
              {s.name} ({s.totalRows})
            </Button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>
          Sheet: <strong className="text-foreground">{sheet.name}</strong>
        </span>
        {sheet.headerRowNumber && (
          <>
            <span>·</span>
            <span>
              Headers on <strong className="text-foreground">Row {sheet.headerRowNumber}</strong>
            </span>
          </>
        )}
        <span>·</span>
        <span>
          <strong className="text-foreground">{sheet.totalRows}</strong> data rows
        </span>
        <span>·</span>
        <span>
          <strong className="text-foreground">{sheet.columns.length}</strong> columns
        </span>
      </div>

      {columnMapping && sheet.columns.length > 0 ? (
        <div className="space-y-2 rounded-xl border border-glass-border/60 bg-muted/20 p-3">
          <div className="text-xs font-medium">Column mapping</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {sheet.columns.map((col) => {
              const selected = columnMap[col] ?? "ignore";
              return (
                <div
                  key={col}
                  className="flex items-center justify-between gap-2 rounded-lg border border-glass-border/50 bg-background/60 px-2.5 py-1.5"
                >
                  <span className="truncate text-xs font-medium" title={col}>
                    {col}
                  </span>
                  <select
                    aria-label={`Map column ${col}`}
                    className="h-8 max-w-[11rem] rounded-md border border-input bg-background px-2 text-xs"
                    value={selected}
                    onChange={(e) => onColumnMapChange(col, e.target.value)}
                  >
                    <option value="ignore">Ignore</option>
                    {columnMapping.fields.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}{f.required ? " *" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
          {duplicateTargets.length > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>Duplicate mapping for: {duplicateTargets.join(", ")}. Map each field only once.</span>
            </div>
          )}
          {missingRequired.length > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>Select a source column for required field(s): {missingRequired.join(", ")}.</span>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {sheet.columns.map((c) => (
            <span
              key={c}
              className="rounded-full border border-glass-border/60 bg-muted/40 px-2 py-0.5 text-xs"
            >
              {c}
            </span>
          ))}
        </div>
      )}

      {columnMapping?.renderDefaults &&
        columnMapping.renderDefaults({ mappedFields, defaults, setDefault })}

      {sheet.totalRows === 0 ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          No data rows found in this sheet. Add records below the header row and upload again.
        </div>
      ) : (
        <div className="max-h-72 overflow-auto scrollbar-thin rounded-xl border border-glass-border/60">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-card/90 backdrop-blur">
              <tr>
                <th className="text-left px-2 py-1.5 text-muted-foreground">Row</th>
                {sheet.columns.map((c) => {
                  const mapped = columnMapping ? columnMap[c] ?? "ignore" : null;
                  return (
                    <th key={c} className="text-left px-2 py-1.5 whitespace-nowrap">
                      <div>{c}</div>
                      {mapped && (
                        <div className={`text-[10px] font-normal ${mapped === "ignore" ? "text-muted-foreground/70" : "text-primary"}`}>
                          → {fieldLabel(mapped)}
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((r, i) => (
                <tr key={i} className="border-t border-glass-border/40">
                  <td className="px-2 py-1.5 text-muted-foreground">{r.rowNumber}</td>
                  {sheet.columns.map((c) => (
                    <td key={c} className="px-2 py-1.5 whitespace-nowrap max-w-48 truncate">
                      {String(r.data[c] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sheet.totalRows > sheet.rows.length && (
        <p className="text-xs text-muted-foreground">
          Showing first {sheet.rows.length} of {sheet.totalRows} data rows.
        </p>
      )}
    </div>
  );
}

/** Utility to read the first (or named) sheet as row objects. */
export async function readSheetRows(
  file: File,
  sheetName?: string,
): Promise<Record<string, unknown>[]> {
  const wb = await readWorkbook(file);
  const name =
    sheetName && wb.SheetNames.find((s) => s.trim().toLowerCase() === sheetName.trim().toLowerCase())
      ? wb.SheetNames.find((s) => s.trim().toLowerCase() === sheetName.trim().toLowerCase())!
      : wb.SheetNames[0];
  if (!name) return [];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], { defval: "", raw: false });
}

export interface SmartSheetRow {
  /** Exact 1-based Excel row number. */
  rowNumber: number;
  /** Values keyed by original trimmed header string. */
  raw: Record<string, unknown>;
  /** Values keyed by normalized header key (lowercase, single spaces, no BOM/punctuation). */
  normalized: Record<string, unknown>;
}

export interface SmartSheetResult {
  sheetName: string | null;
  sheetNames: string[];
  headers: string[];
  headerRowNumber: number | null;
  rows: SmartSheetRow[];
}

const SKIP_SHEET_PATTERN = /^(instructions?|readme|guide|help|lookup|lookups|reference|notes?)$/i;

function extractSheetRowsSmartFromSheet(
  ws: XLSX.WorkSheet | undefined,
  sheetName: string,
  headerAliases: string[][],
  raw: boolean,
  explicitHeaderRowNumber?: number | null,
): {
  headerIndex: number | null;
  headerRowNumber: number | null;
  headers: string[];
  rows: SmartSheetRow[];
  matchedGroups: number;
} {
  if (!ws) {
    return { headerIndex: null, headerRowNumber: null, headers: [], rows: [], matchedGroups: 0 };
  }

  const aliasSets = headerAliases.map((list) => new Set(list.map((a) => normalizeHeaderKey(a))));
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    blankrows: true,
    defval: "",
    raw,
  });

  let headerIndex: number | null = null;
  let matchedGroups = 0;

  if (explicitHeaderRowNumber && explicitHeaderRowNumber >= 1 && explicitHeaderRowNumber <= grid.length) {
    headerIndex = explicitHeaderRowNumber - 1;
    const normCells = (grid[headerIndex] ?? []).map((c) => normalizeHeaderKey(c));
    for (const set of aliasSets) {
      if (normCells.some((c) => c && set.has(c))) matchedGroups++;
    }
  } else {
    const scanLimit = Math.min(grid.length, 30);
    let bestRow = -1;
    let bestMatches = 0;
    let bestNonEmpty = 0;

    for (let i = 0; i < scanLimit; i++) {
      const rowCells = (grid[i] ?? []).map((c) => stripBom(String(c ?? "")).trim());
      const nonEmptyCount = rowCells.filter(Boolean).length;
      if (nonEmptyCount === 0) continue;
      const normCells = rowCells.map((c) => normalizeHeaderKey(c));
      let matches = 0;
      for (const set of aliasSets) {
        if (normCells.some((c) => c && set.has(c))) matches++;
      }
      // Prefer row with most recognized header aliases; tie-break by more non-empty cells (avoids single-cell merged title rows)
      if (matches > bestMatches || (matches > 0 && matches === bestMatches && nonEmptyCount > bestNonEmpty)) {
        bestRow = i;
        bestMatches = matches;
        bestNonEmpty = nonEmptyCount;
      }
    }

    if (bestRow >= 0) {
      headerIndex = bestRow;
      matchedGroups = bestMatches;
    } else {
      // Fallback: first row with >= 2 non-empty cells (or first non-empty row) so manual column mapping works!
      let fallback = -1;
      for (let i = 0; i < scanLimit; i++) {
        const count = (grid[i] ?? []).filter((c) => String(c ?? "").trim() !== "").length;
        if (count >= 2) {
          fallback = i;
          break;
        }
        if (count === 1 && fallback === -1) fallback = i;
      }
      headerIndex = fallback >= 0 ? fallback : null;
    }
  }

  if (headerIndex === null) {
    return { headerIndex: null, headerRowNumber: null, headers: [], rows: [], matchedGroups: 0 };
  }

  // Deduplicate identical header labels cleanly if any exist
  const rawHeaderRow = (grid[headerIndex] ?? []).map((c) => stripBom(String(c ?? "")).trim());
  const headerNames: string[] = [];
  const seenCounts = new Map<string, number>();
  for (let c = 0; c < rawHeaderRow.length; c++) {
    const base = rawHeaderRow[c];
    if (!base) {
      headerNames.push("");
      continue;
    }
    const n = (seenCounts.get(base) ?? 0) + 1;
    seenCounts.set(base, n);
    headerNames.push(n === 1 ? base : `${base} (${n})`);
  }

  const normHeaderNames = headerNames.map((h) => normalizeHeaderKey(h));
  const rows: SmartSheetRow[] = [];

  for (let rIdx = headerIndex + 1; rIdx < grid.length; rIdx++) {
    const cells = grid[rIdx] ?? [];
    const rawObj: Record<string, unknown> = {};
    const normObj: Record<string, unknown> = {};
    let hasAnyValue = false;

    const maxCols = Math.max(headerNames.length, cells.length);
    for (let c = 0; c < maxCols; c++) {
      const val = cells[c] ?? "";
      if (String(val).trim() !== "") hasAnyValue = true;
      const origKey = headerNames[c] || `__EMPTY_${c}`;
      const normKey = normHeaderNames[c] || `__empty_${c}`;
      rawObj[origKey] = val;
      if (!(normKey in normObj) || String(normObj[normKey] ?? "").trim() === "") {
        normObj[normKey] = val;
      }
    }

    if (!hasAnyValue) continue;
    rows.push({
      rowNumber: rIdx + 1,
      raw: rawObj,
      normalized: normObj,
    });
  }

  return {
    headerIndex,
    headerRowNumber: headerIndex + 1,
    headers: headerNames.filter(Boolean),
    rows,
    matchedGroups,
  };
}

/**
 * Selects the worksheet containing actual tabular data by matching known header aliases,
 * skipping instruction/lookup sheets and leading title/blank rows, and returning exact
 * 1-based Excel row numbers alongside normalized header keys.
 */
export function extractSheetRowsSmartFromWorkbook(
  wb: XLSX.WorkBook,
  opts: {
    preferredSheetNames?: string[];
    explicitSheetName?: string;
    explicitHeaderRowNumber?: number | null;
    headerAliases: string[][];
    raw?: boolean;
  },
): SmartSheetResult {
  const raw = opts.raw ?? true;

  if (opts.explicitSheetName && wb.Sheets[opts.explicitSheetName]) {
    const res = extractSheetRowsSmartFromSheet(
      wb.Sheets[opts.explicitSheetName],
      opts.explicitSheetName,
      opts.headerAliases,
      raw,
      opts.explicitHeaderRowNumber,
    );
    return {
      sheetName: opts.explicitSheetName,
      sheetNames: wb.SheetNames,
      headers: res.headers,
      headerRowNumber: res.headerRowNumber,
      rows: res.rows,
    };
  }

  const preferred = (opts.preferredSheetNames ?? []).map((n) => n.trim().toLowerCase());
  const orderedSheets = [...wb.SheetNames].sort((a, b) => {
    const aLow = a.trim().toLowerCase();
    const bLow = b.trim().toLowerCase();
    const aPref = preferred.includes(aLow) ? 0 : SKIP_SHEET_PATTERN.test(aLow) ? 2 : 1;
    const bPref = preferred.includes(bLow) ? 0 : SKIP_SHEET_PATTERN.test(bLow) ? 2 : 1;
    return aPref - bPref;
  });

  let best: {
    sheetName: string;
    res: ReturnType<typeof extractSheetRowsSmartFromSheet>;
    score: number;
  } | null = null;

  for (const name of orderedSheets) {
    const res = extractSheetRowsSmartFromSheet(wb.Sheets[name], name, opts.headerAliases, raw);
    const isPreferred = preferred.includes(name.trim().toLowerCase()) ? 0.5 : 0;
    const isInstruction = SKIP_SHEET_PATTERN.test(name.trim()) ? -2 : 0;
    const hasRowsBonus = res.rows.length > 0 ? 0.25 : 0;
    const score = res.matchedGroups + isPreferred + isInstruction + hasRowsBonus;
    if (!best || score > best.score) {
      best = { sheetName: name, res, score };
    }
  }

  if (!best) {
    return {
      sheetName: null,
      sheetNames: wb.SheetNames,
      headers: [],
      headerRowNumber: null,
      rows: [],
    };
  }

  return {
    sheetName: best.sheetName,
    sheetNames: wb.SheetNames,
    headers: best.res.headers,
    headerRowNumber: best.res.headerRowNumber,
    rows: best.res.rows,
  };
}

export async function readSheetRowsSmart(
  file: File,
  opts: {
    preferredSheetNames?: string[];
    explicitSheetName?: string;
    explicitHeaderRowNumber?: number | null;
    headerAliases: string[][];
    raw?: boolean;
  },
): Promise<SmartSheetResult> {
  const wb = await readWorkbook(file);
  return extractSheetRowsSmartFromWorkbook(wb, opts);
}

/**
 * Same as readSheetRows but keeps raw cell values (dates stay Excel serial
 * numbers), so a sale date can never be shifted by the device clock.
 */
export async function readSheetRowsDated(
  file: File,
  sheetName?: string,
): Promise<Record<string, unknown>[]> {
  const wb = await readWorkbook(file);
  const name = sheetName && wb.SheetNames.includes(sheetName) ? sheetName : wb.SheetNames[0];
  if (!name) return [];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], { defval: "", raw: true });
}

/**
 * Find the sheet that really holds the data, instead of assuming it is the
 * first tab. Vendor reports often lead with pivot/summary tabs and with a few
 * blank rows before the header line, so every sheet is scanned for a row whose
 * cells contain one of the expected column names; that row becomes the header.
 */
export async function readSheetRowsByHeader(
  file: File,
  requiredAliases: string[][],
): Promise<{ rows: Record<string, unknown>[]; sheetName: string | null; sheetNames: string[] }> {
  const wb = await readWorkbook(file);
  const wanted = requiredAliases.map((list) => list.map((a) => normalizeHeaderKey(a)));
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: true, raw: false });
    const limit = Math.min(grid.length, 30);
    for (let i = 0; i < limit; i++) {
      const cells = (grid[i] ?? []).map((c) => normalizeHeaderKey(c));
      if (!cells.length) continue;
      const hit = wanted.some((list) => list.some((a) => cells.includes(a)));
      if (!hit) continue;
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
        defval: "",
        raw: true,
        range: i,
      });
      if (rows.length) return { rows, sheetName: name, sheetNames: wb.SheetNames };
    }
  }
  return { rows: [], sheetName: null, sheetNames: wb.SheetNames };
}

/**
 * Same header detection, but returns every sheet that carries a matching
 * header row — monthly insurer reports keep one sheet per insurer.
 */
export async function readAllSheetRowsByHeader(
  file: File,
  requiredAliases: string[][],
): Promise<{ sheets: { name: string; rows: Record<string, unknown>[] }[]; sheetNames: string[] }> {
  const wb = await readWorkbook(file);
  const wanted = requiredAliases.map((list) => list.map((a) => normalizeHeaderKey(a)));
  const sheets: { name: string; rows: Record<string, unknown>[] }[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: true, raw: false });
    const limit = Math.min(grid.length, 30);
    for (let i = 0; i < limit; i++) {
      const cells = (grid[i] ?? []).map((c) => normalizeHeaderKey(c));
      if (!cells.length) continue;
      if (!wanted.some((list) => list.some((a) => cells.includes(a)))) continue;
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "", raw: true, range: i });
      if (rows.length) { sheets.push({ name, rows }); break; }
    }
  }
  return { sheets, sheetNames: wb.SheetNames };
}

export async function readWorkbookSheets(file: File): Promise<Record<string, Record<string, unknown>[]>> {
  const wb = await readWorkbook(file);
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const name of wb.SheetNames) {
    out[name] = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], { defval: "", raw: false });
  }
  return out;
}

export function writeWorkbook(
  filename: string,
  sheets: { name: string; rows: Record<string, unknown>[]; header?: string[] }[],
) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows, s.header ? { header: s.header } : undefined);
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }
  XLSX.writeFile(wb, filename);
}
