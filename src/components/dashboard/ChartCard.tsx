import type { ReactNode } from "react";

export function ChartCard({ title, subtitle, action, children, className = "" }: { title: ReactNode; subtitle?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`glass rounded-2xl p-3 sm:p-4 shadow-card min-w-0 overflow-hidden ${className}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 mb-3">
        <div className="min-w-0">
          <div className="text-sm font-medium truncate">{title}</div>
          {subtitle && <div className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 line-clamp-2">{subtitle}</div>}
        </div>
        {action}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
