import { ArrowDown, ArrowRight } from "lucide-react";

interface FlowConnectorArrowProps {
  flow?: "sales" | "stock";
  conversionPct?: number | null;
}

export function FlowConnectorArrow(_props: FlowConnectorArrowProps) {
  return (
    <div
      className="flex shrink-0 items-center justify-center py-1.5 md:py-0 md:px-1.5 select-none text-muted-foreground/70"
      aria-hidden="true"
    >
      <ArrowDown className="h-3.5 w-3.5 md:hidden" />
      <ArrowRight className="hidden md:block h-3.5 w-3.5" />
    </div>
  );
}
