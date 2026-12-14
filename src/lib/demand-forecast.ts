export interface ForecastInput {
  today: string; // YYYY-MM-DD
  monthStart: string;
  monthEnd: string; // last day
  freeStock: number; // bikes on hand not allocated
  openBookings: number; // bookings waiting for a bike
  bookingDates: string[]; // all live bookings this month (YYYY-MM-DD)
  arrivals: { date: string | null; qty: number }[]; // pending planned loads
}

export interface ForecastDay {
  date: string;
  label: string;
  bookings: number;
  projected: number;
  arrivals: number;
  cumBookings: number;
  stock: number | null;
  short: boolean;
}

export interface ForecastResult {
  days: ForecastDay[];
  openBookings: number;
  beforeNextLoad: number;
  nextLoadDate: string | null;
  oversold: number;
  firstShortDate: string | null;
  plannedTotal: number;
  dailyRate: number;
}

const addDay = (d: string) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
};

export function buildForecast(i: ForecastInput): ForecastResult {
  const perDay = new Map<string, number>();
  for (const d of i.bookingDates) perDay.set(d, (perDay.get(d) ?? 0) + 1);
  const arr = new Map<string, number>();
  let plannedTotal = 0;
  for (const a of i.arrivals) {
    if (a.qty <= 0) continue;
    plannedTotal += a.qty;
    const d = !a.date || a.date < i.today ? i.today : a.date > i.monthEnd ? i.monthEnd : a.date;
    arr.set(d, (arr.get(d) ?? 0) + a.qty);
  }
  const elapsed = Math.max(1, Math.round((Date.parse(i.today) - Date.parse(i.monthStart)) / 86400000) + 1);
  const soFar = i.bookingDates.filter((d) => d <= i.today).length;
  const dailyRate = soFar / elapsed;

  const days: ForecastDay[] = [];
  let cum = 0;
  let stock = i.freeStock - i.openBookings;
  let firstShortDate: string | null = null;
  for (let d = i.monthStart; d <= i.monthEnd; d = addDay(d)) {
    const future = d > i.today;
    const bookings = future ? 0 : perDay.get(d) ?? 0;
    const projected = future ? dailyRate : 0;
    const arrivals = arr.get(d) ?? 0;
    cum += bookings + projected;
    let s: number | null = null;
    if (d >= i.today) {
      stock += arrivals - projected;
      s = Math.round(stock * 10) / 10;
    }
    const short = s !== null && s < 0;
    if (short && !firstShortDate) firstShortDate = d;
    days.push({ date: d, label: `${d.slice(8, 10)}-${d.slice(5, 7)}`, bookings, projected: Math.round(projected * 10) / 10, arrivals, cumBookings: Math.round(cum), stock: s, short });
  }

  const nextLoadDate = Array.from(arr.keys()).sort()[0] ?? null;
  const daysToNext = nextLoadDate ? Math.max(0, Math.round((Date.parse(nextLoadDate) - Date.parse(i.today)) / 86400000)) : 0;
  const beforeNextLoad = Math.max(0, Math.round(i.openBookings + dailyRate * daysToNext - i.freeStock));
  const oversold = Math.max(0, i.openBookings - (i.freeStock + plannedTotal));
  return { days, openBookings: i.openBookings, beforeNextLoad, nextLoadDate, oversold, firstShortDate, plannedTotal, dailyRate };
}
