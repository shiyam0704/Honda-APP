import { Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard } from "@/components/dashboard/ChartCard";
import type { ForecastResult } from "@/lib/demand-forecast";

export function DemandForecastChart({ f, title, today }: { f: ForecastResult; title: string; today: string }) {
  const short = f.days.filter((d) => d.short);
  const todayLabel = f.days.find((d) => d.date === today)?.label;
  const cards = [
    { label: "Open bookings", value: f.openBookings, sub: "Waiting for a bike", bad: false },
    { label: "Before next load", value: f.beforeNextLoad, sub: f.nextLoadDate ? `Short until ${f.nextLoadDate.slice(8, 10)}-${f.nextLoadDate.slice(5, 7)}` : "No load planned", bad: f.beforeNextLoad > 0 },
    { label: "Oversold", value: f.oversold, sub: "Beyond stock + planned loads", bad: f.oversold > 0 },
  ];
  return (
    <ChartCard
      title={title}
      subtitle={`Bookings vs future stock · ${f.dailyRate.toFixed(1)} bookings/day so far`}
      action={
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${f.firstShortDate ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"}`}>
          {f.firstShortDate ? `Demand outstrips stock from ${f.firstShortDate.slice(8, 10)}-${f.firstShortDate.slice(5, 7)}` : "Stock covers demand"}
        </span>
      }
    >
      <div className="grid grid-cols-3 gap-2 mb-3">
        {cards.map((c) => (
          <div key={c.label} className={`rounded-xl p-3 ${c.bad ? "bg-destructive/10" : "bg-muted/50"}`}>
            <div className="text-[11px] text-muted-foreground">{c.label}</div>
            <div className={`text-lg font-semibold tabular-nums ${c.bad ? "text-destructive" : ""}`}>{c.value}</div>
            <div className="text-[10px] text-muted-foreground">{c.sub}</div>
          </div>
        ))}
      </div>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={f.days} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
            <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {short.length > 0 && (
              <ReferenceArea x1={short[0].label} x2={short[short.length - 1].label} fill="#ef4444" fillOpacity={0.08} />
            )}
            {todayLabel && <ReferenceLine x={todayLabel} stroke="#94a3b8" strokeDasharray="4 4" label={{ value: "Today", fontSize: 10, position: "top" }} />}
            <ReferenceLine y={0} stroke="#ef4444" />
            <Bar dataKey="bookings" name="Bookings" fill="#f97316" radius={[3, 3, 0, 0]} />
            <Bar dataKey="projected" name="Projected bookings" fill="#fdba74" radius={[3, 3, 0, 0]} />
            <Bar dataKey="arrivals" name="Planned arrivals" fill="#8b5cf6" radius={[3, 3, 0, 0]} />
            <Line dataKey="cumBookings" name="Total bookings" stroke="#ea580c" dot={false} strokeWidth={2} />
            <Line dataKey="stock" name="Free stock after bookings" stroke="#0ea5e9" dot={false} strokeWidth={2} strokeDasharray="6 3" connectNulls={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
