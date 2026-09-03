import type { Platform } from "@/types/revision";

const PLATFORM_STYLES: Record<Platform, { label: string; className: string }> = {
  leetcode: {
    label: "LeetCode",
    className:
      "bg-amber-100 text-amber-800 ring-amber-300 dark:bg-amber-900 dark:text-amber-100 dark:ring-amber-700",
  },
  gfg: {
    label: "GFG",
    className:
      "bg-emerald-100 text-emerald-800 ring-emerald-300 dark:bg-emerald-900 dark:text-emerald-100 dark:ring-emerald-700",
  },
  codeforces: {
    label: "Codeforces",
    className:
      "bg-sky-100 text-sky-800 ring-sky-300 dark:bg-sky-900 dark:text-sky-100 dark:ring-sky-700",
  },
  hackerrank: {
    label: "HackerRank",
    className:
      "bg-green-100 text-green-800 ring-green-300 dark:bg-green-900 dark:text-green-100 dark:ring-green-700",
  },
  codechef: {
    label: "CodeChef",
    className:
      "bg-amber-100 text-amber-900 ring-amber-300 dark:bg-amber-900 dark:text-amber-100 dark:ring-amber-700",
  },
  cses: {
    label: "CSES",
    className:
      "bg-indigo-100 text-indigo-800 ring-indigo-300 dark:bg-indigo-900 dark:text-indigo-100 dark:ring-indigo-700",
  },
  code360: {
    label: "Code 360",
    className:
      "bg-orange-100 text-orange-800 ring-orange-300 dark:bg-orange-900 dark:text-orange-100 dark:ring-orange-700",
  },
  interviewbit: {
    label: "InterviewBit",
    className:
      "bg-teal-100 text-teal-800 ring-teal-300 dark:bg-teal-900 dark:text-teal-100 dark:ring-teal-700",
  },
  atcoder: {
    label: "AtCoder",
    className:
      "bg-zinc-200 text-zinc-800 ring-zinc-400 dark:bg-zinc-700 dark:text-zinc-100 dark:ring-zinc-500",
  },
  other: {
    label: "Other",
    className:
      "bg-zinc-100 text-zinc-700 ring-zinc-300 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-600",
  },
};

export function PlatformBadge({ platform }: { platform: string }) {
  const key = (platform in PLATFORM_STYLES ? platform : "other") as Platform;
  const style = PLATFORM_STYLES[key];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${style.className}`}
    >
      {style.label}
    </span>
  );
}