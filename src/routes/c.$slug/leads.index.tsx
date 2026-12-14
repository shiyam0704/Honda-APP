import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ChevronRight, LayoutDashboard, List, Timer, UploadCloud, Users } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { useWorkspace } from "@/hooks/use-workspace";

export const Route = createFileRoute("/c/$slug/leads/")({
  head: () => ({
    meta: [
      { title: "Leads — Smart Work Plus" },
      { name: "description", content: "Enquiry dashboard and full lead details for your dealership." },
      { property: "og:title", content: "Leads — Smart Work Plus" },
      { property: "og:description", content: "Enquiry dashboard and full lead details for your dealership." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LeadsIndex,
});

interface Tile {
  key: string;
  path:
    | "/c/$slug/leads/dashboard"
    | "/c/$slug/leads/executive"
    | "/c/$slug/leads/duration"
    | "/c/$slug/leads/details"
    | "/c/$slug/leads/upload";
  label: string;
  desc: string;
  icon: ReactNode;
  perm: string;
}

const TILES: Tile[] = [
  {
    key: "dashboard",
    path: "/c/$slug/leads/dashboard",
    label: "Lead Dashboard",
    desc: "Funnel, conversion & trends",
    icon: <LayoutDashboard className="h-5 w-5" />,
    perm: "leads.report",
  },
  {
    key: "executive",
    path: "/c/$slug/leads/executive",
    label: "Executive Performance",
    desc: "Per-executive funnel, follow-ups & speed",
    icon: <Users className="h-5 w-5" />,
    perm: "leads.report",
  },
  {
    key: "duration",
    path: "/c/$slug/leads/duration",
    label: "Enquiry to Invoice",
    desc: "Days from first app enquiry to actual invoice",
    icon: <Timer className="h-5 w-5" />,
    perm: "leads.report",
  },
  {
    key: "details",
    path: "/c/$slug/leads/details",
    label: "Lead Data",
    desc: "Enquiries imported from the lead app",
    icon: <List className="h-5 w-5" />,
    perm: "leads.view",
  },
  {
    key: "upload",
    path: "/c/$slug/leads/upload",
    label: "Upload Excel",
    desc: "Import the daily enquiry export & follow-up summary",
    icon: <UploadCloud className="h-5 w-5" />,
    perm: "leads.import",
  },
];

function LeadsIndex() {
  const { slug } = Route.useParams();
  const { hasPermission } = useWorkspace();
  const allowed = TILES.filter((t) => hasPermission(t.perm));
  return (
    <div>
      <PageHeader title="Leads" subtitle="Enquiries, funnel & conversions" />
      <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-3">
        {allowed.map((t) => (
          <Link key={t.key} to={t.path} params={{ slug }} className="block h-full">
            <div className="flex items-center gap-3 glass rounded-2xl p-4 shadow-card hover:shadow-glow transition-shadow cursor-pointer h-full">
              <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                {t.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{t.label}</div>
                <div className="text-xs text-muted-foreground">{t.desc}</div>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
