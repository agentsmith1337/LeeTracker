export function toDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayString(): string {
  return toDateString(new Date());
}

export function addDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

export function addWeeks(weeks: number): string {
  return addDays(weeks * 7);
}

export function addMonths(months: number): string {
  const date = new Date();
  date.setMonth(date.getMonth() + months);
  return toDateString(date);
}

export const SCHEDULE_PRESETS = [
  { label: "+1 day", getDate: () => addDays(1) },
  { label: "+1 week", getDate: () => addWeeks(1) },
  { label: "+1 month", getDate: () => addMonths(1) },
  { label: "+3 months", getDate: () => addMonths(3) },
] as const;

export function formatDisplayDate(dateString: string): string {
  const [year, month, day] = dateString.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function isDueToday(revisionDate: string): boolean {
  return revisionDate <= todayString();
}

export function isOverdue(revisionDate: string): boolean {
  return revisionDate < todayString();
}

export function daysUntil(revisionDate: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [year, month, day] = revisionDate.split("-").map(Number);
  const target = new Date(year, month - 1, day);
  const diff = target.getTime() - today.getTime();
  return Math.round(diff / (1000 * 60 * 60 * 24));
}

export function toDateTimeLocalValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatCountdown(iso: string, now = Date.now()): string {
  const start = new Date(iso).getTime();
  if (Number.isNaN(start)) return "";
  const diff = start - now;
  if (diff <= 0) {
    if (-diff < 4 * 60 * 60 * 1000) return "live / started";
    return "ended";
  }
  const minutes = Math.round(diff / 60000);
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `in ${hours}h`;
  const days = Math.round(hours / 24);
  return `in ${days}d`;
}