import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type ThemeName = "wooden" | "slate" | "emerald" | "navy" | "red";
export type ColorMode = "light" | "dark" | "system";
export type ColorSystem = "single" | "dual";

interface ThemeMeta {
  value: ThemeName;
  label: string;
  description: string;
  /** Primary swatch (light-mode reference) */
  primary: string;
  /** Accent swatch (light-mode reference) */
  accent: string;
  /** Card surface for the mini preview */
  surface: string;
  /** Whether the mini preview should render on a dark surface */
  dark: boolean;
}

export const THEME_OPTIONS: ThemeMeta[] = [
  {
    value: "red",
    label: "Crimson Red",
    description: "Bold #CC0000 red. High-impact, retail, alerts.",
    primary: "oklch(0.52 0.22 27)",
    accent: "oklch(0.68 0.19 32)",
    surface: "oklch(0.96 0.02 25)",
    dark: false,
  },
  {
    value: "wooden",
    label: "Wooden",
    description: "Warm oak & walnut. Cozy, editorial, high readability.",
    primary: "oklch(0.48 0.09 55)",
    accent: "oklch(0.62 0.11 40)",
    surface: "oklch(0.96 0.02 80)",
    dark: false,
  },
  {
    value: "slate",
    label: "Midnight Slate",
    description: "Cool charcoal with steel-blue accent. Sharp and professional.",
    primary: "oklch(0.32 0.02 260)",
    accent: "oklch(0.55 0.13 235)",
    surface: "oklch(0.93 0.01 260)",
    dark: false,
  },
  {
    value: "emerald",
    label: "Emerald Prestige",
    description: "Deep emerald with a gold accent. Luxury & finance feel.",
    primary: "oklch(0.46 0.13 160)",
    accent: "oklch(0.72 0.14 85)",
    surface: "oklch(0.94 0.02 155)",
    dark: false,
  },
  {
    value: "navy",
    label: "Navy Trust",
    description: "Deep navy with azure accent. Enterprise, legal, banking.",
    primary: "oklch(0.36 0.11 260)",
    accent: "oklch(0.62 0.15 235)",
    surface: "oklch(0.94 0.02 260)",
    dark: false,
  },
];

export interface Appearance {
  theme: ThemeName;
  mode: ColorMode;
  highContrast: boolean;
  colorSystem: ColorSystem;
}

export const APPEARANCE_DEFAULT: Appearance = {
  theme: "red",
  mode: "system",
  highContrast: false,
  colorSystem: "single",
};

interface Ctx extends Appearance {
  resolvedMode: "light" | "dark";
  applyAppearance: (a: Partial<Appearance> | null, cacheKey?: string | null) => void;
}

const ThemeContext = createContext<Ctx>({
  ...APPEARANCE_DEFAULT,
  resolvedMode: "light",
  applyAppearance: () => {},
});

const LS_PREFIX = "swp-appearance:";
const LEGACY_THEME_MAP: Record<string, ThemeName> = { indigo: "wooden", crimson: "navy" };

function normalizeTheme(v: unknown): ThemeName {
  if (typeof v !== "string") return APPEARANCE_DEFAULT.theme;
  if (v in LEGACY_THEME_MAP) return LEGACY_THEME_MAP[v];
  return (["wooden", "slate", "emerald", "navy", "red"] as const).includes(v as ThemeName)
    ? (v as ThemeName)
    : APPEARANCE_DEFAULT.theme;
}

function readCache(key: string | null): Appearance | null {
  if (typeof window === "undefined" || !key) return null;
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<Appearance>;
    return {
      theme: normalizeTheme(p.theme),
      mode: (p.mode as ColorMode) ?? APPEARANCE_DEFAULT.mode,
      highContrast: !!p.highContrast,
      colorSystem: (p.colorSystem as ColorSystem) ?? APPEARANCE_DEFAULT.colorSystem,
    };
  } catch { return null; }
}

function writeCache(key: string, a: Appearance) {
  try { localStorage.setItem(LS_PREFIX + key, JSON.stringify(a)); } catch { /* ignore */ }
}

function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
}

function guessCacheKeyFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const m = window.location.pathname.match(/^\/c_?\/([^/]+)/);
  return m ? m[1].toLowerCase() : null;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearance] = useState<Appearance>(APPEARANCE_DEFAULT);
  const [systemDark, setSystemDark] = useState<boolean>(false);

  useEffect(() => {
    const cached = readCache(guessCacheKeyFromUrl());
    if (cached) setAppearance(cached);
    setSystemDark(systemPrefersDark());
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  const resolvedMode: "light" | "dark" =
    appearance.mode === "system" ? (systemDark ? "dark" : "light") : appearance.mode;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", resolvedMode === "dark");
    root.classList.toggle("hc", appearance.highContrast);
    for (const opt of THEME_OPTIONS) root.classList.remove(`theme-${opt.value}`);
    root.classList.add(`theme-${appearance.theme}`);
    root.dataset.colorSystem = appearance.colorSystem;
  }, [appearance.theme, appearance.highContrast, appearance.colorSystem, resolvedMode]);

  const applyAppearance = useCallback<Ctx["applyAppearance"]>((patch, cacheKey) => {
    setAppearance((prev) => {
      const next: Appearance = patch
        ? {
            theme: patch.theme !== undefined ? normalizeTheme(patch.theme) : prev.theme,
            mode: (patch.mode as ColorMode) ?? prev.mode,
            highContrast: patch.highContrast ?? prev.highContrast,
            colorSystem: (patch.colorSystem as ColorSystem) ?? prev.colorSystem,
          }
        : APPEARANCE_DEFAULT;
      if (
        prev.theme === next.theme &&
        prev.mode === next.mode &&
        prev.highContrast === next.highContrast &&
        prev.colorSystem === next.colorSystem
      ) {
        return prev;
      }
      if (cacheKey) writeCache(cacheKey, next);
      return next;
    });
  }, []);

  const value: Ctx = useMemo(() => ({
    ...appearance,
    resolvedMode,
    applyAppearance,
  }), [appearance, resolvedMode, applyAppearance]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
