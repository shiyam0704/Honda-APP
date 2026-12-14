import type { ReactNode } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PageHeader({
  title,
  subtitle,
  actions,
  backTo,
  showBack,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  backTo?: string;
  showBack?: boolean;
}) {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const segments = pathname.split("/").filter(Boolean);
  // Auto: show back when deeper than a module root under /c/{slug}/{module}
  // e.g. /c/sms/settings/company (4 segs) → back; /c/sms/settings (3) → no back.
  const autoShow = segments[0] === "c" && segments.length > 3;
  const shouldShowBack = showBack ?? (backTo ? true : autoShow);

  function handleBack() {
    if (backTo) {
      router.navigate({ to: backTo });
      return;
    }
    // Prefer history back; fall back to parent path when no history entry exists.
    const hasHistory = typeof window !== "undefined" && window.history.length > 1;
    if (hasHistory) {
      router.history.back();
    } else {
      const parent = "/" + segments.slice(0, -1).join("/");
      router.navigate({ to: parent || "/" });
    }
  }

  return (
    <header className="border-b border-glass-border/60 backdrop-blur-sm">
      <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6">
        <div className="flex items-center gap-2 min-w-0">
          {shouldShowBack && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleBack}
              className="shrink-0 -ml-2 h-8 px-2"
              aria-label="Back"
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Back</span>
            </Button>
          )}
          <div className="min-w-0">
            <h1 className="text-lg font-display font-semibold tracking-tight truncate">{title}</h1>
            {subtitle && <p className="text-xs text-muted-foreground mt-0.5 truncate">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex min-w-0 items-center gap-2 sm:shrink-0">{actions}</div>}
      </div>
    </header>
  );
}
