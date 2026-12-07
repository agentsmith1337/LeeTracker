// Revision dates are local calendar days stored as "YYYY-MM-DD" strings, so
// plain string comparison orders them correctly.

export function toDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayString(): string {
  return toDateString(new Date());
}

function parseDateString(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function isDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return toDateString(parseDateString(value)) === value;
}

export function addDays(days: number, from = new Date()): string {
  const date = new Date(from);
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

export function addWeeks(weeks: number, from = new Date()): string {
  return addDays(weeks * 7, from);
}

export function addMonths(months: number, from = new Date()): string {
  const date = new Date(from);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  // Clamp so Jan 31 + 1 month lands on Feb 28/29 rather than rolling into March.
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, lastDay));
  return toDateString(date);
}

export const SCHEDULE_PRESETS = [
  { label: "+1 day", short: "1d", getDate: () => addDays(1) },
  { label: "+1 week", short: "1w", getDate: () => addWeeks(1) },
  { label: "+1 month", short: "1m", getDate: () => addMonths(1) },
  { label: "+3 months", short: "3m", getDate: () => addMonths(3) },
] as const;

export function daysUntil(revisionDate: string, today = todayString()): number {
  const diff =
    parseDateString(revisionDate).getTime() - parseDateString(today).getTime();
  return Math.round(diff / 86_400_000);
}

export function formatDisplayDate(dateString: string): string {
  return parseDateString(dateString).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function formatLongDate(dateString: string): string {
  return parseDateString(dateString).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

/** "Today", "Tomorrow", "in 12 days", "3 days overdue". */
export function relativeDayLabel(revisionDate: string, today = todayString()): string {
  const days = daysUntil(revisionDate, today);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "1 day overdue";
  if (days < 0) return `${-days} days overdue`;
  return `in ${days} days`;
}

export type UpcomingBucket = "This week" | "Next 30 days" | "Later";

export function upcomingBucket(revisionDate: string, today = todayString()): UpcomingBucket {
  const days = daysUntil(revisionDate, today);
  if (days <= 7) return "This week";
  if (days <= 30) return "Next 30 days";
  return "Later";
}

export function toDateTimeLocalValue(date: Date): string {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${toDateString(date)}T${hours}:${minutes}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Contests count as "live" for this long after their start time. */
export const CONTEST_LIVE_WINDOW_MS = 4 * 60 * 60 * 1000;

export function formatCountdown(iso: string, now = Date.now()): string {
  const start = new Date(iso).getTime();
  if (Number.isNaN(start)) return "";
  const diff = start - now;
  if (diff <= 0) {
    return -diff < CONTEST_LIVE_WINDOW_MS ? "Live now" : "Ended";
  }
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `in ${hours}h`;
  return `in ${Math.round(hours / 24)}d`;
}
