// Helpers for daily-routine streaks and the yearly heatmaps. Days are local
// calendar dates ("YYYY-MM-DD"), like revision dates.

import { addDays, toDateString } from "./dates.ts";

function parse(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

/**
 * Current and longest run of consecutive days. A run still counts as current
 * when today isn't ticked yet but yesterday was, so a streak doesn't "break"
 * every morning.
 */
export function streaks(done: ReadonlySet<string>, today: string): { current: number; longest: number } {
  let current = 0;
  let cursor = done.has(today) ? today : addDays(-1, parse(today));
  while (done.has(cursor)) {
    current++;
    cursor = addDays(-1, parse(cursor));
  }

  let longest = 0;
  let run = 0;
  let previous = "";
  for (const day of [...done].sort()) {
    run = previous && addDays(1, parse(previous)) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  return { current, longest };
}

export interface HeatmapLayout {
  /** One entry per week column; each holds 7 slots, Monday first. null = outside the year. */
  weeks: (string | null)[][];
  /** Month name and the week column where that month starts. */
  months: { label: string; week: number }[];
}

/** Lays out a calendar year as GitHub-style week columns, weeks starting Monday. */
export function heatmapLayout(year: number): HeatmapLayout {
  const weeks: (string | null)[][] = [];
  const months: { label: string; week: number }[] = [];
  const first = new Date(year, 0, 1);
  let week: (string | null)[] = Array((first.getDay() + 6) % 7).fill(null);

  for (let date = first; date.getFullYear() === year; date = new Date(year, date.getMonth(), date.getDate() + 1)) {
    if (date.getDate() === 1) {
      months.push({ label: date.toLocaleDateString(undefined, { month: "short" }), week: weeks.length });
    }
    week.push(toDateString(date));
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length > 0) weeks.push([...week, ...Array(7 - week.length).fill(null)]);
  return { weeks, months };
}

/** Days in a month (month is 0-based), or up to `today` when that month is the current one. */
export function daysSoFar(year: number, month: number, today: string): number {
  const last = new Date(year, month + 1, 0).getDate();
  const start = `${year}-${String(month + 1).padStart(2, "0")}`;
  if (today.slice(0, 7) === start) return Number(today.slice(8));
  return today < start ? 0 : last;
}
