import { formatInTimeZone, toZonedTime, fromZonedTime } from "date-fns-tz";
import { useWorkspace } from "@/hooks/use-workspace";

/**
 * The app runs on India time regardless of the viewer's device timezone.
 * Every "today", day boundary and rendered timestamp is resolved in this zone
 * unless a company explicitly picks another one in Company settings.
 */
export const APP_TIMEZONE = "Asia/Kolkata";

/** Current instant, expressed as a Date whose *local fields* are the zone's wall clock. */
export const nowInTz = (tz: string = APP_TIMEZONE) => toZonedTime(new Date(), tz);

/** Turn a zone wall-clock Date (from nowInTz / date-fns ops on it) back into a real instant. */
export const instantFromTz = (wallClock: Date, tz: string = APP_TIMEZONE) => fromZonedTime(wallClock, tz);

/** `yyyy-MM-dd` for an instant, as seen in the app timezone. */
export const zonedYmd = (d: Date, tz: string = APP_TIMEZONE) => formatInTimeZone(d, tz, "yyyy-MM-dd");


export const DATE_FORMAT_OPTIONS = [
  { value: "dd MMM yyyy", label: "15 Jan 2026 (dd MMM yyyy)" },
  { value: "dd-MM-yyyy", label: "15-01-2026 (DD-MM-YYYY)" },
  { value: "dd/MM/yyyy", label: "15/01/2026 (dd/MM/yyyy)" },
  { value: "MM/dd/yyyy", label: "01/15/2026 (MM/dd/yyyy)" },
  { value: "yyyy-MM-dd", label: "2026-01-15 (yyyy-MM-dd)" },
] as const;

export const TIME_FORMAT_OPTIONS = [
  { value: "HH:mm", label: "14:30 (24-hour)" },
  { value: "hh:mm a", label: "02:30 PM (12-hour)" },
] as const;

export const TIMEZONE_OPTIONS = [
  { value: "Asia/Kolkata", label: "(GMT+05:30) India — Asia/Kolkata" },
  { value: "Asia/Dubai", label: "(GMT+04:00) Dubai — Asia/Dubai" },
  { value: "UTC", label: "(GMT+00:00) UTC" },
  { value: "Europe/London", label: "(GMT+00:00) London — Europe/London" },
  { value: "America/New_York", label: "(GMT-05:00) New York — America/New_York" },
] as const;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function toDate(v: Date | string | number | null | undefined): Date | null {
  if (v == null || v === "") return null;
  // Plain `yyyy-MM-dd` values are calendar days, not instants — pin them to the
  // zone's noon so no timezone conversion can shift the day.
  if (typeof v === "string" && DATE_ONLY.test(v)) {
    return fromZonedTime(`${v}T12:00:00`, APP_TIMEZONE);
  }

  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

export function formatDate(
  v: Date | string | number | null | undefined,
  pattern = "dd MMM yyyy",
  tz: string = APP_TIMEZONE,
) {
  const d = toDate(v);
  if (!d) return "";
  try {
    return formatInTimeZone(d, tz, pattern);
  } catch {
    return formatInTimeZone(d, APP_TIMEZONE, "dd MMM yyyy");
  }
}

export function formatTime(
  v: Date | string | number | null | undefined,
  pattern = "HH:mm",
  tz: string = APP_TIMEZONE,
) {
  const d = toDate(v);
  if (!d) return "";
  try {
    return formatInTimeZone(d, tz, pattern);
  } catch {
    return formatInTimeZone(d, APP_TIMEZONE, "HH:mm");
  }
}

export function useWorkspaceFormat() {
  const { currentWorkspace } = useWorkspace();
  const datePattern = currentWorkspace?.date_format ?? "dd MMM yyyy";
  const timePattern = currentWorkspace?.time_format ?? "HH:mm";
  const tz = (currentWorkspace as { timezone?: string | null } | null | undefined)?.timezone || APP_TIMEZONE;
  return {
    datePattern,
    timePattern,
    timezone: tz,
    formatDate: (v: Date | string | number | null | undefined) => formatDate(v, datePattern, tz),
    formatTime: (v: Date | string | number | null | undefined) => formatTime(v, timePattern, tz),
    formatDateTime: (v: Date | string | number | null | undefined) => {
      const date = formatDate(v, datePattern, tz);
      const time = formatTime(v, timePattern, tz);
      return date && time ? `${date} ${time}` : date || time;
    },
  };

}
