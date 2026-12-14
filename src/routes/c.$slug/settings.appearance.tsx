import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft, Palette, Sun, Moon, Monitor, Contrast, Check, ShieldCheck, Circle, CircleDot,
  Save, RotateCcw,
} from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { unwrap, updateWorkspaceById } from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  THEME_OPTIONS, useTheme, APPEARANCE_DEFAULT,
  type ThemeName, type ColorMode, type ColorSystem, type Appearance,
} from "@/components/theme-provider";

export const Route = createFileRoute("/c/$slug/settings/appearance")({
  head: () => ({ meta: [{ title: "Appearance — Smart Work Plus" }] }),
  component: AppearancePage,
});

const MODES: { value: ColorMode; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

const SYSTEMS: { value: ColorSystem; label: string; icon: typeof Circle }[] = [
  { value: "single", label: "Single", icon: Circle },
  { value: "dual", label: "Dual", icon: CircleDot },
];

function AppearancePage() {
  const { slug } = Route.useParams();
  const { currentWorkspace, isAdmin, loading } = useWorkspace();
  const { applyAppearance, theme, mode, highContrast, colorSystem } = useTheme();
  const qc = useQueryClient();

  // The workspace's currently-saved default (what everyone else sees).
  const savedDefault: Appearance = useMemo(() => ({
    theme: (currentWorkspace?.theme as ThemeName | null) ?? APPEARANCE_DEFAULT.theme,
    mode: (currentWorkspace?.color_mode as ColorMode | null) ?? APPEARANCE_DEFAULT.mode,
    highContrast: !!currentWorkspace?.high_contrast,
    colorSystem: (currentWorkspace?.color_system as ColorSystem | null) ?? APPEARANCE_DEFAULT.colorSystem,
  }), [currentWorkspace]);

  const current: Appearance = { theme, mode, highContrast, colorSystem };
  const dirty =
    current.theme !== savedDefault.theme ||
    current.mode !== savedDefault.mode ||
    current.highContrast !== savedDefault.highContrast ||
    current.colorSystem !== savedDefault.colorSystem;

  // Local-only preview — does NOT persist to the workspace.
  const preview = (patch: Partial<Appearance>) => {
    applyAppearance(patch, currentWorkspace?.slug ?? slug);
  };

  const setDefault = useMutation({
    mutationFn: async () => {
      if (!currentWorkspace) throw new Error("No workspace");
      unwrap(
        await updateWorkspaceById(currentWorkspace.id, {
          theme: current.theme,
          color_mode: current.mode,
          high_contrast: current.highContrast,
          color_system: current.colorSystem,
        }),
      );
    },
    onSuccess: () => {
      toast.success("Saved as workspace default");
      qc.invalidateQueries({ queryKey: ["ws-bundle"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save"),
  });

  const revert = () => {
    applyAppearance(savedDefault, currentWorkspace?.slug ?? slug);
  };

  if (loading) return <div className="p-8 text-sm text-muted-foreground">Loading…</div>;
  if (!isAdmin) {
    return (
      <div className="p-6">
        <EmptyState icon={ShieldCheck} title="Admins only" description="Only the Company Admin or Super Admin can change the workspace appearance." />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={<span className="flex items-center gap-2"><Palette className="h-5 w-5 text-primary" /> Appearance</span>}
        subtitle="Preview any theme below. Click ‘Set as workspace default’ to apply it for everyone."
        actions={<Button asChild variant="outline" size="sm"><Link to="/c/$slug/settings" params={{ slug }}><ArrowLeft className="h-4 w-4" /> All settings</Link></Button>}
      />
      <div className="p-4 sm:p-6 max-w-4xl space-y-8 pb-28">
        {/* MODE */}
        <section className="space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Mode</div>
          <div className="inline-flex rounded-full border border-border p-1 bg-card">
            {MODES.map(({ value, label, icon: Icon }) => {
              const active = mode === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => preview({ mode: value })}
                  className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm transition ${
                    active ? "bg-primary text-primary-foreground shadow-glow" : "text-foreground/80 hover:bg-accent/30"
                  }`}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              );
            })}
          </div>
        </section>

        {/* COLOR SYSTEM */}
        <section className="space-y-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Color system</div>
            <div className="text-xs text-muted-foreground mt-1">
              Solid tones only — no gradients. Single uses one color; Dual pairs primary with an accent.
            </div>
          </div>
          <div className="inline-flex rounded-full border border-border p-1 bg-card">
            {SYSTEMS.map(({ value, label, icon: Icon }) => {
              const active = colorSystem === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => preview({ colorSystem: value })}
                  className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm transition ${
                    active ? "bg-primary text-primary-foreground shadow-glow" : "text-foreground/80 hover:bg-accent/30"
                  }`}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              );
            })}
          </div>
        </section>

        {/* HIGH CONTRAST */}
        <section>
          <div className="glass rounded-2xl p-4 flex items-start justify-between gap-4 shadow-card">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Contrast className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-medium">High contrast</div>
                <div className="text-xs text-muted-foreground">
                  Tightens text and borders for maximum readability. Applies to the current theme in both light and dark modes.
                </div>
              </div>
            </div>
            <Switch checked={highContrast} onCheckedChange={(v) => preview({ highContrast: v })} />
          </div>
        </section>

        {/* PREMIUM THEMES */}
        <section className="space-y-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Premium themes</div>
            <div className="text-xs text-muted-foreground mt-1">
              Click to preview. The active workspace default is marked with a badge.
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {THEME_OPTIONS.map((opt) => {
              const active = theme === opt.value;
              const isDefault = savedDefault.theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => preview({ theme: opt.value as ThemeName })}
                  className={`text-left rounded-2xl border p-3 transition ${
                    active
                      ? "border-primary ring-2 ring-primary/40 bg-accent/10 shadow-glow"
                      : "border-border hover:bg-accent/20"
                  }`}
                >
                  <div
                    className="h-24 w-full rounded-xl flex items-center gap-3 px-4"
                    style={{ background: opt.surface }}
                  >
                    <span
                      className="h-6 w-16 rounded-full"
                      style={{ background: opt.primary }}
                      aria-hidden
                    />
                    <span
                      className="h-4 w-4 rounded-full"
                      style={{ background: opt.accent }}
                      aria-hidden
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold">{opt.label}</div>
                    <div className="flex items-center gap-1.5">
                      {isDefault && (
                        <span className="inline-flex items-center rounded-full bg-primary/10 text-primary px-2 py-0.5 text-[10px] font-semibold">
                          Default
                        </span>
                      )}
                      {active && !isDefault && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                          <Check className="h-3.5 w-3.5" /> Preview
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-1 line-clamp-2">{opt.description}</div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* STICKY SAVE BAR */}
      <div
        className={`fixed bottom-0 inset-x-0 z-40 transition-transform duration-200 ${
          dirty ? "translate-y-0" : "translate-y-full"
        }`}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        aria-hidden={!dirty}
      >
        <div className="mx-auto max-w-4xl m-3 sm:m-4 glass-strong rounded-2xl border border-border shadow-card p-3 sm:p-4 flex items-center justify-between gap-3">
          <div className="text-xs sm:text-sm">
            <div className="font-medium">Unsaved preview</div>
            <div className="text-muted-foreground">
              Only you can see this. Save to apply as the workspace default for everyone.
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={revert} disabled={setDefault.isPending}>
              <RotateCcw className="h-4 w-4" /> Revert
            </Button>
            <Button
              size="sm"
              onClick={() => setDefault.mutate()}
              disabled={setDefault.isPending}
              className="bg-gradient-primary text-white shadow-glow"
            >
              <Save className="h-4 w-4" /> {setDefault.isPending ? "Saving…" : "Set as workspace default"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
