import { Clock, Database, RefreshCw, UploadCloud } from "lucide-react";
import { format, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { LeadDatasetMeta } from "@/lib/smart-cache";

function formatStamp(iso: string | null | undefined): string {
  if (!iso) return "No uploads yet";
  try {
    return format(parseISO(iso), "dd MMM yyyy, HH:mm");
  } catch {
    return iso;
  }
}

interface LeadFreshnessBarProps {
  meta: LeadDatasetMeta | null | undefined;
  isRefreshing?: boolean;
  onRefresh: () => void;
  compact?: boolean;
  className?: string;
}

/**
 * Compact Lead Data Freshness Indicator displaying:
 * - Last Data Upload timestamp (and filename tooltip)
 * - Last Cache Refresh timestamp
 * - Refresh button (revalidates cache without zeroing out displayed metrics)
 */
export function LeadFreshnessBar({
  meta,
  isRefreshing,
  onRefresh,
  compact = false,
  className,
}: LeadFreshnessBarProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-card/50 px-3 py-1.5 text-[11px] text-muted-foreground",
        compact && "px-2.5 py-1 text-[10px]",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
        <span
          className="inline-flex items-center gap-1.5 min-w-0"
          title={meta?.lastUploadFile ? `File: ${meta.lastUploadFile}` : undefined}
        >
          <UploadCloud className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span>Last Data Upload:</span>
          <strong className="font-semibold text-foreground tabular-nums truncate">
            {formatStamp(meta?.lastUploadAt)}
          </strong>
        </span>

        <span className="inline-flex items-center gap-1.5">
          <Clock className="h-3 w-3 shrink-0 text-muted-foreground" />
          <span>Last Cache Refresh:</span>
          <strong className="font-medium text-foreground/90 tabular-nums">
            {meta?.cachedAt ? formatStamp(meta.cachedAt) : "—"}
          </strong>
        </span>

        {meta && (
          <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
            <Database className="h-2.5 w-2.5" />
            {isRefreshing ? "Syncing…" : "Cached"}
          </span>
        )}
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isRefreshing}
        onClick={onRefresh}
        className={cn("h-7 px-2.5 text-xs gap-1.5 shrink-0", compact && "h-6 px-2 text-[10px]")}
        title="Check for newer lead data and refresh cache"
      >
        <RefreshCw className={cn("h-3 w-3", isRefreshing && "animate-spin")} />
        <span>Refresh</span>
      </Button>
    </div>
  );
}
