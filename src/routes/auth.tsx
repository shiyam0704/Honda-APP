import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Loader2, ShieldCheck } from "lucide-react";
import {
  getAuthUser,
  signInWithEmailPassword,
  signOutUser,
} from "@/services/database";
import { verifyAdminAccess } from "@/lib/access.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/app/PasswordInput";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [{ title: "Admin Sign-in — Smart Work Plus" }],
    links: [{ rel: "manifest", href: "/api/public/manifest.webmanifest" }],
  }),
  component: PlatformAuthPage,
});

function formatAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) {
    return "Invalid email or password. Please check your credentials and try again.";
  }
  if (/email not confirmed/i.test(message)) {
    return "Your email address has not been confirmed yet.";
  }
  return message || "Sign in failed";
}

function PlatformAuthPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: user } = await getAuthUser();
      if (!user || cancelled) return;
      try {
        const access = await verifyAdminAccess();
        if (cancelled) return;
        const result = access.destination;
        if (result.kind === "platform") {
          navigate({ to: "/platform", replace: true });
        } else if (result.kind === "workspace") {
          navigate({ to: "/c/$slug/dashboard", params: { slug: result.slug }, replace: true });
        } else {
          await signOutUser();
        }
      } catch {
        // Ignore transient or expired session errors and keep sign-in form ready.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMessage(null);
    try {
      const { data, error } = await signInWithEmailPassword(email.trim(), password);
      if (error) throw new Error(formatAuthError(error.message));
      const uid = data?.user?.id;
      if (!uid) throw new Error("Unable to verify user account.");

      // Validate admin permissions on the server side before redirecting.
      const access = await verifyAdminAccess();
      const result = access.destination;
      if (result.kind === "platform") {
        navigate({ to: "/platform", replace: true });
      } else if (result.kind === "workspace") {
        toast.success(`Signed in to ${result.name}`);
        navigate({ to: "/c/$slug/dashboard", params: { slug: result.slug }, replace: true });
      } else {
        await signOutUser();
        const msg = "This login is for admins only. Please sign in at your company URL.";
        setErrorMessage(msg);
        toast.error(msg);
      }
    } catch (err) {
      const msg = formatAuthError(err instanceof Error ? err.message : "Sign in failed");
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center p-4">
      <div className="glass-strong w-full max-w-sm rounded-2xl p-6 shadow-card">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-primary text-white shadow-glow">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-display font-bold">Admin Sign-in</h1>
          <p className="text-xs text-muted-foreground">Platform and company admins only. Employees must use their company URL.</p>
        </div>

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
            <Label htmlFor="admin-email">Email</Label>
            <Input
              id="admin-email"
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
            <Label htmlFor="admin-password">Password</Label>
            <PasswordInput
              id="admin-password"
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
      </div>
    </div>
  );
}
