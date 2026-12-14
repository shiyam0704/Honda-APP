import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { workspaceLogoSrc } from "@/lib/logo";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import { Building2, Loader2 } from "lucide-react";
import { getAuthUser, signInWithEmailPassword, signOutUser } from "@/services/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/app/PasswordInput";
import { getWorkspaceBranding } from "@/lib/branding.functions";
import { checkWorkspaceAccess } from "@/lib/access.functions";
import { useTheme, type ThemeName, type ColorMode, type ColorSystem } from "@/components/theme-provider";

export const Route = createFileRoute("/c_/$slug/auth")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  head: ({ params }) => {
    const slug = params.slug;
    return {
      meta: [
        { title: `Sign in — ${slug}` },
        { name: "theme-color", content: "#dc2626" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
      ],
      links: [
        { rel: "manifest", href: `/c/${encodeURIComponent(slug)}/manifest.webmanifest` },
        { rel: "apple-touch-icon", href: `/api/public/app-icon?slug=${encodeURIComponent(slug)}&size=192` },
        { rel: "icon", href: `/api/public/app-icon?slug=${encodeURIComponent(slug)}&size=192` },
      ],
    };
  },
  component: CompanyAuthPage,
});

/** Only allow same-origin paths inside this company's area. */
function safeRedirect(raw: string | undefined, slug: string): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  const prefix = `/c/${slug.toLowerCase()}`;
  const lower = raw.toLowerCase();
  if (lower !== prefix && !lower.startsWith(prefix + "/")) return null;
  if (lower.startsWith(prefix + "/auth")) return null;
  return raw;
}

function CompanyAuthPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { applyAppearance } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [denied, setDenied] = useState<{ message: string; options: { slug: string; name: string }[] } | null>(null);

  const ws = useQuery({
    queryKey: ["ws-by-slug", slug],
    queryFn: async () => {
      return await getWorkspaceBranding({ data: { slug } });
    },
  });

  useEffect(() => {
    if (!ws.data) return;
    applyAppearance(
      {
        theme: (ws.data.theme as ThemeName | null) ?? "red",
        mode: (ws.data.color_mode as ColorMode | null) ?? "system",
        highContrast: !!ws.data.high_contrast,
        colorSystem: (ws.data.color_system as ColorSystem | null) ?? "single",
      },
      ws.data.slug,
    );
  }, [ws.data, applyAppearance]);

  useEffect(() => {
    if (!ws.data) return;
    let cancelled = false;
    (async () => {
      const { data: user } = await getAuthUser();
      if (!user || cancelled) return;
      try {
        const access = await checkWorkspaceAccess({ data: { slug: ws.data!.slug } });
        if (!cancelled && access.hasAccess) {
          const target = safeRedirect(search.redirect, ws.data!.slug) ?? `/c/${ws.data!.slug}/dashboard`;
          navigate({ to: target as never, replace: true });
        }
      } catch {
        // Stay on login page if token is expired or invalid.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ws.data, search.redirect, navigate]);

  function goTo(path: string) {
    navigate({ to: path as never, replace: true });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ws.data) {
      toast.error("Company not found.");
      return;
    }
    setBusy(true);
    setDenied(null);
    setErrorMessage(null);
    try {
      const { error } = await signInWithEmailPassword(email.trim(), password);
      if (error) {
        const msg = /invalid login credentials/i.test(error.message)
          ? "Invalid email or password. Please check your credentials and try again."
          : error.message;
        throw new Error(msg);
      }

      // Map the signed-in user to the company in this URL before granting access.
      const access = await checkWorkspaceAccess({ data: { slug: ws.data.slug } });

      if (!access.hasAccess) {
        await signOutUser();
        setDenied({
          message: access.otherWorkspaces.length
            ? `This account does not have access to ${ws.data.name}.`
            : `This account does not have access to ${ws.data.name}. Please contact your administrator.`,
          options: access.otherWorkspaces,
        });
        toast.error("No access to this company");
        return;
      }

      const target = safeRedirect(search.redirect, ws.data.slug) ?? `/c/${ws.data.slug}/dashboard`;
      goTo(target);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign in failed";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  if (ws.isLoading) {
    return <div className="min-h-dvh flex items-center justify-center text-sm text-muted-foreground">Loading…</div>;
  }

  if (!ws.data) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-4">
        <div className="glass-strong w-full max-w-sm rounded-2xl p-6 shadow-card text-center">
          <Building2 className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
          <h1 className="font-display font-bold text-lg">Company not found</h1>
          <p className="text-xs text-muted-foreground mt-1">No company is registered at <span className="font-mono">/c/{slug}</span>.</p>
          <Button asChild variant="outline" className="mt-4">
            <Link to="/auth">Go to platform admin</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex items-center justify-center p-4">
      <div className="glass-strong w-full max-w-sm rounded-2xl p-6 shadow-card">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl overflow-hidden">
            {workspaceLogoSrc(ws.data) ? (
              <img src={workspaceLogoSrc(ws.data)!} alt="Honda logo" className="h-full w-full object-contain" />
            ) : (
              <Building2 className="h-7 w-7" />
            )}
          </div>
          <h1 className="text-xl font-display font-bold">Honda</h1>
          <p className="text-xs text-muted-foreground font-mono">/c/{ws.data.slug}</p>
        </div>

        {denied && (
          <div className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs">
            <p className="font-medium text-destructive">{denied.message}</p>
            {denied.options.length > 0 && (
              <div className="mt-2 space-y-1">
                <p className="text-muted-foreground">You can sign in at:</p>
                {denied.options.map((o) => (
                  <Button
                    key={o.slug}
                    variant="outline"
                    size="sm"
                    className="w-full justify-start"
                    onClick={() => goTo(`/c/${o.slug}/auth`)}
                  >
                    {o.name}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs font-medium text-destructive"
          >
            {errorMessage}
          </div>
        )}

        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="company-email">Email</Label>
            <Input
              id="company-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="company-password">Password</Label>
            <PasswordInput
              id="company-password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              required
              minLength={6}
            />
          </div>
          <Button type="submit" disabled={busy} className="w-full bg-gradient-primary text-white shadow-glow">
            {busy ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing in…
              </span>
            ) : (
              "Sign in"
            )}
          </Button>
        </form>

        <p className="mt-4 text-center text-[11px] text-muted-foreground">
          Only members of this company can sign in here.
        </p>
      </div>
    </div>
  );
}
