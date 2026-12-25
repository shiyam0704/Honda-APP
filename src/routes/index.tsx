import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Bike,
  Boxes,
  Building2,
  CheckSquare,
  FileSpreadsheet,
  LayoutDashboard,
  PieChart,
  Receipt,
  ShieldCheck,
  ShieldPlus,
  ShoppingCart,
  Smartphone,
  Target,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { getAuthSession, getAuthUser, signOutUser } from "@/services/database";
import { verifyAdminAccess } from "@/lib/access.functions";
import { fmtNumber } from "@/lib/dashboard";
import type { PublicOverviewResponse } from "@/routes/api/public/overview";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Smart Honda — Dealership Management Platform" },
      {
        name: "description",
        content:
          "Manage sales, leads, inventory, purchases, employees and daily operations across all your dealership branches from one smart platform.",
      },
    ],
    links: [{ rel: "manifest", href: "/api/public/manifest.webmanifest" }],
  }),
  component: LandingPage,
});

interface FeatureItem {
  title: string;
  description: string;
  icon: LucideIcon;
}

const FEATURES: FeatureItem[] = [
  {
    title: "Dashboard & Analytics",
    description: "Track business performance and key metrics.",
    icon: LayoutDashboard,
  },
  {
    title: "Lead Management",
    description: "Manage enquiries and executive performance.",
    icon: Target,
  },
  {
    title: "Sales Management",
    description: "Manage bookings, allocations and invoices.",
    icon: Receipt,
  },
  {
    title: "Stock Management",
    description: "Monitor available stock, ageing and transfers.",
    icon: Boxes,
  },
  {
    title: "Purchase Management",
    description: "Manage purchase requests, orders and suppliers.",
    icon: ShoppingCart,
  },
  {
    title: "Load Planning",
    description: "Track incoming vehicles and future stock.",
    icon: Truck,
  },
  {
    title: "Product Catalogue",
    description: "Explore vehicle models, specifications and offers.",
    icon: Bike,
  },
  {
    title: "Insurance & Registration",
    description: "Manage vehicle documentation.",
    icon: ShieldPlus,
  },
  {
    title: "Employee Management",
    description: "Organize employees and departments.",
    icon: Users,
  },
  {
    title: "Task Management",
    description: "Assign and track daily operational tasks.",
    icon: CheckSquare,
  },
  {
    title: "Reports & Analytics",
    description: "Monitor dealership performance.",
    icon: BarChart3,
  },
  {
    title: "Excel Import & Export",
    description: "Simplify bulk data management.",
    icon: FileSpreadsheet,
  },
  {
    title: "Multi-Branch Management",
    description: "Manage multiple dealership locations.",
    icon: Building2,
  },
  {
    title: "Role-Based Access",
    description: "Control user permissions and workspace access.",
    icon: ShieldCheck,
  },
  {
    title: "Mobile Friendly",
    description: "Access the platform across devices.",
    icon: Smartphone,
  },
];

const STEPS = [
  {
    num: "01",
    title: "Manage",
    description: "Manage your dealership operations from a single workspace.",
  },
  {
    num: "02",
    title: "Track",
    description: "Monitor sales, stock, leads and employee activities.",
  },
  {
    num: "03",
    title: "Grow",
    description: "Make informed business decisions with reports and analytics.",
  },
];

interface OverviewCardItem {
  label: string;
  meta: string;
  value: number | null;
  badge: string;
  badgeCls: string;
}

function buildOverviewMetrics(data: PublicOverviewResponse | undefined): OverviewCardItem[] {
  const sales = data ? data.sales : null;
  const bookings = data ? data.bookings : null;
  const activeLeads = data ? data.activeLeads : null;
  const overdueFollowUps = data ? data.overdueFollowUps : 0;
  const availableStock = data ? data.availableStock : null;

  return [
    {
      label: "Sales",
      meta: "Invoiced this month",
      value: sales,
      badge: sales == null ? "Unavailable" : sales > 0 ? "This Month" : "No Invoices",
      badgeCls:
        sales == null
          ? "bg-white/5 text-slate-400 border-white/10"
          : sales > 0
            ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/25"
            : "bg-white/10 text-slate-300 border-white/10",
    },
    {
      label: "Bookings",
      meta: "Pending allocation",
      value: bookings,
      badge: bookings == null ? "Unavailable" : bookings > 0 ? "Pending" : "Clear",
      badgeCls:
        bookings == null
          ? "bg-white/5 text-slate-400 border-white/10"
          : bookings > 0
            ? "bg-[#EF3333]/15 text-[#EF3333] border-[#EF3333]/30"
            : "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
    },
    {
      label: "Active Leads",
      meta: "Follow-ups scheduled",
      value: activeLeads,
      badge:
        activeLeads == null
          ? "Unavailable"
          : overdueFollowUps > 0
            ? `${fmtNumber(overdueFollowUps)} Overdue`
            : activeLeads > 0
              ? "Scheduled"
              : "None",
      badgeCls:
        activeLeads == null
          ? "bg-white/5 text-slate-400 border-white/10"
          : overdueFollowUps > 0
            ? "bg-amber-500/15 text-amber-400 border-amber-500/25"
            : activeLeads > 0
              ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/25"
              : "bg-white/10 text-slate-300 border-white/10",
    },
    {
      label: "Available Stock",
      meta: "Across all branches",
      value: availableStock,
      badge: availableStock == null ? "Unavailable" : availableStock > 0 ? "Ready" : "Empty",
      badgeCls:
        availableStock == null
          ? "bg-white/5 text-slate-400 border-white/10"
          : availableStock > 0
            ? "bg-white/10 text-slate-200 border-white/15"
            : "bg-amber-500/15 text-amber-400 border-amber-500/25",
    },
  ];
}

function LandingPage() {
  const navigate = useNavigate();

  const overviewQ = useQuery({
    queryKey: ["public-business-overview"],
    staleTime: 25_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    queryFn: async (): Promise<PublicOverviewResponse> => {
      const res = await fetch("/api/public/overview", { cache: "no-store" });
      if (!res.ok) throw new Error("Unavailable");
      const json = (await res.json()) as PublicOverviewResponse;
      if (!json?.ok) throw new Error("Unavailable");
      return json;
    },
  });

  const isLoadingOverview = overviewQ.isLoading && !overviewQ.data;
  const isErrorOverview = overviewQ.isError && !overviewQ.data;
  const metrics = buildOverviewMetrics(overviewQ.data);

  // Preserve authenticated-user redirect without blocking public landing page render
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: sessionData } = await getAuthSession();
        if (!sessionData?.session || cancelled) return;
        const { data: user } = await getAuthUser();
        if (!user || cancelled) return;
        const access = await verifyAdminAccess();
        if (cancelled) return;
        const dest = access.destination;
        if (dest.kind === "platform") {
          navigate({ to: "/platform", replace: true });
        } else if (dest.kind === "workspace") {
          navigate({ to: "/c/$slug/dashboard", params: { slug: dest.slug }, replace: true });
        } else {
          await signOutUser();
        }
      } catch {
        // Stay on public landing page if session is absent or expired
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  return (
    <div className="min-h-dvh bg-[#0B0F19] text-white flex flex-col selection:bg-[#EF3333]/30 selection:text-white">
      {/* 1. Minimal Header */}
      <header className="border-b border-white/[0.08] bg-[#0B0F19]/95 backdrop-blur sticky top-0 z-30">
        <div className="mx-auto flex h-16 w-full max-w-[1100px] items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#161B25] border border-white/[0.08] p-1">
              <img
                src="/honda-logo.png"
                alt="Smart Honda logo"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="leading-tight">
              <div className="font-display text-sm font-bold tracking-wide text-white">
                SMART HONDA
              </div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                Smart Work Plus
              </div>
            </div>
          </Link>

          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-8 rounded-md border-white/15 bg-[#161B25] px-3.5 text-xs font-medium text-white hover:bg-white/10 hover:text-white"
          >
            <Link to="/auth">Sign in</Link>
          </Button>
        </div>
      </header>

      <main className="flex-1">
        {/* 2. Hero Section */}
        <section className="mx-auto w-full max-w-[1100px] px-4 pt-12 pb-14 sm:px-6 sm:pt-16 sm:pb-16">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left Copy */}
            <div className="lg:col-span-7 space-y-5">
              <h1 className="font-display text-3xl font-bold tracking-tight leading-[1.12] sm:text-5xl">
                <span className="block text-white">Every dealership operation.</span>
                <span className="mt-1 block text-[#EF3333]">One smart platform.</span>
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-slate-400 sm:text-base">
                Manage sales, leads, inventory, purchases, employees and daily operations across all
                your dealership branches from one powerful platform.
              </p>
              <div className="pt-1">
                <Button
                  asChild
                  className="h-10 rounded-md bg-gradient-to-r from-[#EF3333] to-[#DC2626] px-6 text-sm font-semibold text-white shadow-[0_8px_24px_-6px_rgba(239,51,51,0.55)] hover:opacity-95 transition-opacity"
                >
                  <Link to="/auth">Sign in</Link>
                </Button>
              </div>
            </div>

            {/* Right Compact Live Business Overview Card */}
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-white/[0.08] bg-[#161B25] p-4 shadow-2xl">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                    <PieChart className="h-3.5 w-3.5 text-[#EF3333]" />
                    <span>Business Overview</span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                    </span>
                    Live Data
                  </span>
                </div>

                <div className="space-y-2.5">
                  {metrics.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#0B0F19]/85 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white">{item.label}</div>
                        <div className="text-[11px] text-slate-400 truncate">{item.meta}</div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        {isLoadingOverview ? (
                          <>
                            <span className="h-5 w-12 rounded bg-white/10 animate-pulse" />
                            <span className="h-5 w-14 rounded bg-white/10 animate-pulse" />
                          </>
                        ) : isErrorOverview || item.value === null ? (
                          <span className="text-xs font-medium text-slate-400">Unavailable</span>
                        ) : (
                          <>
                            <span className="font-display text-base font-bold tabular-nums text-white">
                              {fmtNumber(item.value)}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${item.badgeCls}`}
                            >
                              {item.badge}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Everything you need */}
        <section className="mx-auto w-full max-w-[1100px] px-4 py-10 sm:px-6">
          <h2 className="mb-5 font-display text-lg font-semibold tracking-tight text-white">
            Everything you need
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-xl border border-white/[0.08] bg-[#161B25] p-4 transition-colors hover:border-white/15"
                >
                  <div className="mb-3 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#EF3333]/35 bg-[#EF3333]/10 text-[#EF3333]">
                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                  </div>
                  <h3 className="text-sm font-semibold text-white">{feat.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{feat.description}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. How it works */}
        <section className="mx-auto w-full max-w-[1100px] px-4 py-10 sm:px-6">
          <h2 className="mb-5 font-display text-lg font-semibold tracking-tight text-white">
            How it works
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {STEPS.map((step) => (
              <div
                key={step.num}
                className="rounded-xl border border-white/[0.08] bg-[#161B25] p-4 flex items-start gap-3"
              >
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EF3333]/15 text-[11px] font-bold text-[#EF3333] border border-[#EF3333]/35">
                  {step.num}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-white">
                    {step.num} — {step.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{step.description}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Bottom CTA Strip */}
        <section className="mx-auto w-full max-w-[1100px] px-4 pt-6 pb-12 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-4 border-t border-white/[0.08] pt-8 sm:flex-row sm:items-center">
            <p className="text-xs text-slate-400 sm:text-sm">
              Accounts are created by your company administrator.
            </p>
            <Button
              asChild
              className="h-9 rounded-md bg-gradient-to-r from-[#EF3333] to-[#DC2626] px-5 text-xs font-semibold text-white shadow-[0_6px_18px_-4px_rgba(239,51,51,0.5)] hover:opacity-95 transition-opacity"
            >
              <Link to="/auth">Sign in</Link>
            </Button>
          </div>
        </section>
      </main>

      {/* 6. Footer */}
      <footer className="border-t border-white/[0.08] bg-[#0B0F19]">
        <div className="mx-auto flex w-full max-w-[1100px] items-center justify-between px-4 py-5 sm:px-6">
          <p className="text-xs text-slate-500">© 2026 Smart Honda. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
