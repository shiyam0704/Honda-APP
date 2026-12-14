import { fmtNumber, type KpiTone } from "@/lib/dashboard";
import type { FlowStageKey, FlowStageSummary } from "@/lib/flow-dashboard";

export const STAGE_TONES: Record<FlowStageKey, KpiTone> = {
  lead: "violet",
  booking: "indigo",
  allocation: "sky",
  invoice: "emerald",
  insurance: "amber",
  registration: "rose",
  full_fit: "emerald",
  total_stock: "sky",
  in_transit: "amber",
  future_stock: "violet",
};

export function secondaryLineFor(stage: FlowStageSummary): { text: string; alert?: boolean } {
  switch (stage.key) {
    case "lead": {
      const open = stage.pending ?? 0;
      const overdue = stage.overdue ?? 0;
      return {
        text: `${fmtNumber(open)} open · ${fmtNumber(overdue)} overdue`,
        alert: overdue > 0,
      };
    }
    case "booking": {
      const pending = stage.pending ?? 0;
      const overdue = stage.overdue ?? 0;
      return {
        text: `${fmtNumber(pending)} open${overdue > 0 ? ` · ${fmtNumber(overdue)} overdue` : ""}`,
        alert: overdue > 0,
      };
    }
    case "allocation": {
      const pending = stage.pending ?? 0;
      const overdue = stage.overdue ?? 0;
      return {
        text: `${fmtNumber(pending)} pending${overdue > 0 ? ` · ${fmtNumber(overdue)} aged` : ""}`,
        alert: overdue > 0,
      };
    }
    case "invoice": {
      const pending = stage.pending ?? 0;
      return {
        text: pending > 0 ? `${fmtNumber(pending)} draft pending` : "Retail invoiced",
      };
    }
    case "insurance": {
      const pending = stage.pending ?? 0;
      return {
        text: `${fmtNumber(pending)} pending policy`,
        alert: (stage.overdue ?? 0) > 0,
      };
    }
    case "registration": {
      const pending = stage.pending ?? 0;
      return {
        text: `${fmtNumber(pending)} pending RTO`,
        alert: (stage.overdue ?? 0) > 0,
      };
    }
    case "full_fit":
      return { text: stage.subtitle };
    case "total_stock":
      return {
        text: `${fmtNumber(stage.completed ?? 0)} free · ${fmtNumber(stage.pending ?? 0)} allocated`,
      };
    case "in_transit": {
      const delayed = stage.overdue ?? 0;
      return {
        text:
          delayed > 0
            ? `${fmtNumber(delayed)} delayed · ${fmtNumber(stage.pending ?? 0)} allocated`
            : `${fmtNumber(stage.pending ?? 0)} allocated`,
        alert: delayed > 0,
      };
    }
    case "future_stock":
      return {
        text: "Upcoming Supply · Independent of Date Filter",
      };
  }
}
