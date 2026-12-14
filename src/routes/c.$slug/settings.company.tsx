import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Building2, Link2, Upload, Trash2, ShieldCheck, Smartphone, Copy } from "lucide-react";
import { InstallAppButton } from "@/components/app/InstallAppButton";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { getWorkspaceById, unwrap, updateWorkspaceById, uploadStorageFile } from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DATE_FORMAT_OPTIONS, TIME_FORMAT_OPTIONS, TIMEZONE_OPTIONS, formatDate, formatTime } from "@/lib/format";
import { companyLogoSrc } from "@/lib/logo";

export const Route = createFileRoute("/c/$slug/settings/company")({
  head: () => ({ meta: [{ title: "Company — Smart Work Plus" }] }),
  component: CompanyPage,
});

const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;
const RESERVED = new Set(["auth","platform","c","api","admin","settings","login","signin","signup","dashboard"]);
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

function validateSlug(v: string): string | null {
  if (!v) return "URL slug is required.";
  if (v.length < 3) return "Must be at least 3 characters.";
  if (v.length > 32) return "Must be 32 characters or fewer.";
  if (!SLUG_REGEX.test(v)) return "Lowercase letters, digits, and hyphens only. No leading/trailing hyphen.";
  if (RESERVED.has(v)) return "This word is reserved. Pick another.";
  return null;
}

function CompanyPage() {
  const { slug: currentSlug } = Route.useParams();
  const { currentWorkspace, isAdmin, loading } = useWorkspace();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [tz, setTz] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [dateFormat, setDateFormat] = useState("dd MMM yyyy");
  const [timeFormat, setTimeFormat] = useState("HH:mm");
  const [slugError, setSlugError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!currentWorkspace) return;
    setName(currentWorkspace.name);
    setSlug(currentWorkspace.slug);
    setLogoPath(currentWorkspace.logo_path ?? null);
    setLogoUrl(companyLogoSrc(currentWorkspace));
    setDateFormat(currentWorkspace.date_format ?? "dd MMM yyyy");
    setTimeFormat(currentWorkspace.time_format ?? "HH:mm");
    getWorkspaceById<{ timezone?: string | null }>(currentWorkspace.id, "timezone").then((res) => {
      if (res.ok) setTz(res.data?.timezone ?? "");
    });
  }, [currentWorkspace]);

  const save = useMutation({
    mutationFn: async () => {
      const err = validateSlug(slug);
      if (err) throw new Error(err);
      const logoChanged = (logoPath ?? null) !== (currentWorkspace?.logo_path ?? null);
      const res = await updateWorkspaceById(currentWorkspace!.id, {
        name, slug, timezone: tz,
        logo_path: logoPath,
        logo_url: null,
        ...(logoChanged ? { logo_updated_at: new Date().toISOString() } : {}),
        date_format: dateFormat, time_format: timeFormat,
      });
      if (!res.ok) {
        const error = res.error;
        if (error?.code === "23505" || /duplicate|unique/i.test(error?.message ?? "")) {
          throw new Error("This URL slug is already taken. Try another.");
        }
        if (error?.code === "23514" || /check/i.test(error?.message ?? "")) {
          throw new Error("Slug format is invalid or reserved.");
        }
        throw new Error(error?.message ?? "Failed");
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ws-bundle"] });
      toast.success("Saved");
      if (slug !== currentSlug) {
        navigate({ to: "/c/$slug/settings/company", params: { slug }, replace: true });
      }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  async function onPickFile(f: File | null) {
    if (!f || !currentWorkspace) return;
    if (!ALLOWED_TYPES.includes(f.type)) { toast.error("Use a PNG, JPG, WEBP or SVG image."); return; }
    if (f.size > MAX_LOGO_BYTES) { toast.error("Logo must be under 2MB."); return; }
    setUploading(true);
    try {
      const ext = f.name.split(".").pop()?.toLowerCase() || "png";
      const path = `${currentWorkspace.id}/logo.${ext}`;
      unwrap(
        await uploadStorageFile({
          bucket: "workspace-logos",
          path,
          file: f,
          cacheControl: "300",
          upsert: true,
          contentType: f.type,
        }),
      );
      setLogoPath(path);
      setLogoUrl(URL.createObjectURL(f));
      toast.success("Logo uploaded. Click Save to apply.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }


  if (loading) return <div className="p-8 text-sm text-muted-foreground">Loading…</div>;

  if (!isAdmin) {
    return (
      <div className="p-6">
        <EmptyState icon={ShieldCheck} title="Admins only" description="Only the Company Admin or Super Admin can edit company details." />
      </div>
    );
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const previewUrl = `${origin}/c/${slug || "your-slug"}`;
  const previewNow = new Date();

  return (
    <div>
      <PageHeader
        title={<span className="flex items-center gap-2"><Building2 className="h-5 w-5 text-primary" /> Company</span>}
        subtitle="Branding, URL & formats"
        actions={<Button asChild variant="outline" size="sm"><Link to="/c/$slug/settings" params={{ slug: currentSlug }}><ArrowLeft className="h-4 w-4" /> Back</Link></Button>}
      />
      <div className="p-4 sm:p-6 max-w-3xl">
        <div className="glass rounded-2xl p-5 shadow-card space-y-5">
          <div className="space-y-2">
            <Label>Logo</Label>
            <div className="flex items-center gap-4">
              <div className="h-20 w-20 rounded-2xl border border-glass-border bg-background/40 flex items-center justify-center overflow-hidden shrink-0">
                {logoUrl ? (
                  <img src={logoUrl} alt="Company logo" className="h-full w-full object-contain" />
                ) : (
                  <Building2 className="h-8 w-8 text-muted-foreground" />
                )}
              </div>
              <div className="flex flex-col gap-2">
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()} disabled={uploading}>
                    <Upload className="h-4 w-4" /> {uploading ? "Uploading…" : logoUrl ? "Replace" : "Upload"}
                  </Button>
                  {logoUrl && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => { setLogoUrl(null); setLogoPath(null); }}>
                      <Trash2 className="h-4 w-4" /> Remove
                    </Button>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">Square PNG, JPG, WEBP or SVG · max 2MB. Stored for future use — the app currently shows the shared Honda mark on the sidebar, mobile header, sign-in page, browser tab and installed app icon for every company.</p>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Company name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5"><Link2 className="h-3.5 w-3.5" /> Company URL slug</Label>
            <Input
              value={slug}
              onChange={(e) => {
                const v = e.target.value.toLowerCase().trim();
                setSlug(v);
                setSlugError(validateSlug(v));
              }}
              placeholder="acme-corp"
              className="font-mono"
            />
            <p className="text-[11px] text-muted-foreground break-all">
              Employees sign in at <span className="font-mono text-foreground">{previewUrl}/auth</span>
            </p>
            {slugError && <p className="text-[11px] text-destructive">{slugError}</p>}
          </div>

          <div className="space-y-1.5">
            <Label>Timezone</Label>
            <Select value={tz} onValueChange={setTz}>
              <SelectTrigger><SelectValue placeholder="Select timezone" /></SelectTrigger>
              <SelectContent className="max-h-72">
                {TIMEZONE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Date format</Label>
              <Select value={dateFormat} onValueChange={setDateFormat}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DATE_FORMAT_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">Preview: <span className="font-mono text-foreground">{formatDate(previewNow, dateFormat)}</span></p>
            </div>
            <div className="space-y-1.5">
              <Label>Time format</Label>
              <Select value={timeFormat} onValueChange={setTimeFormat}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TIME_FORMAT_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">Preview: <span className="font-mono text-foreground">{formatTime(previewNow, timeFormat)}</span></p>
            </div>
          </div>

          <Button onClick={() => save.mutate()} disabled={save.isPending || !!slugError} className="bg-gradient-primary">
            {save.isPending ? "…" : "Save changes"}
          </Button>
        </div>

        <div className="glass rounded-2xl p-5 shadow-card space-y-4 mt-6">
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-primary" />
            <div>
              <div className="font-display font-semibold text-sm">Install as app</div>
              <div className="text-[11px] text-muted-foreground">Employees can install {name || "this company"} directly to their phone home screen with your logo as the app icon.</div>
            </div>
          </div>
          {(() => {
            const installUrl = `${origin}/c/${slug || currentSlug}`;
            const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(installUrl)}`;
            return (
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <img src={qrSrc} alt="Install QR code" width={140} height={140} className="rounded-lg border border-glass-border bg-white p-2" />
                <div className="flex-1 space-y-3 w-full">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Install link</Label>
                    <div className="flex gap-2">
                      <Input readOnly value={installUrl} className="font-mono text-xs" />
                      <Button type="button" variant="outline" size="sm" onClick={() => { navigator.clipboard.writeText(installUrl).then(() => toast.success("Link copied")); }}>
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                    <p className="text-[11px] text-muted-foreground">Share this link. On phones, browsers will offer "Add to Home Screen" and use your company logo as the icon.</p>
                  </div>
                  <InstallAppButton companyName={currentWorkspace?.name ?? "this company"} logoUrl={logoUrl} />
                  {slug !== currentSlug && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400">If you change the URL slug, employees who already installed the app will need to reinstall from the new link.</p>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
