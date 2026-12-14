import { useIsMobile } from "@/hooks/use-mobile";

/**
 * Shared responsive chart settings so every dashboard chart fits a phone
 * screen: shorter heights, tighter margins, smaller ticks and truncated
 * category labels instead of tilted/clipped text.
 */
export function useChartLayout() {
  const isMobile = useIsMobile();

  const height = isMobile ? 210 : 260;
  const tick = { fontSize: isMobile ? 10 : 11, fill: "var(--muted-foreground)" } as const;
  // Vertical (horizontal-bar) charts: keep category axis narrow on mobile.
  const catWidth = isMobile ? 74 : 120;
  const margin = isMobile
    ? { top: 12, right: 12, left: -18, bottom: 0 }
    : { top: 18, right: 16, left: 0, bottom: 4 };
  const verticalMargin = isMobile
    ? { top: 4, right: 20, left: 0, bottom: 0 }
    : { top: 4, right: 28, left: 8, bottom: 4 };
  const legend = { wrapperStyle: { fontSize: isMobile ? 10 : 12 } } as const;
  const xAxisCategory = isMobile
    ? { interval: 0 as const, angle: 0, textAnchor: "middle" as const, height: 30 }
    : { interval: 0 as const, angle: -15, textAnchor: "end" as const, height: 50 };

  const truncate = (max = isMobile ? 10 : 18) => (value: unknown) => {
    const s = String(value ?? "");
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  };

  return { isMobile, height, tick, catWidth, margin, verticalMargin, legend, xAxisCategory, truncate };
}
