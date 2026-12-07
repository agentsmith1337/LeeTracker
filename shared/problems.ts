import type { Platform } from "./types.ts";

function slugToTitle(slug: string): string {
  return slug
    .replace(/\.html?$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatAtCoderTask(taskId: string): string {
  const match = taskId.match(/^([a-z]+)(\d*)_([a-z0-9]+)$/i);
  if (match) {
    return `${match[1].toUpperCase()}${match[2]} ${match[3].toUpperCase()}`;
  }
  return slugToTitle(taskId);
}

function isCode360Host(hostname: string): boolean {
  return (
    hostname.includes("naukri.com") || hostname.includes("codingninjas.com")
  );
}

export function detectPlatform(url: string): Platform {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();
    if (hostname.includes("leetcode.com")) return "leetcode";
    if (hostname.includes("geeksforgeeks.org")) return "gfg";
    if (hostname.includes("codeforces.com")) return "codeforces";
    if (hostname.includes("hackerrank.com")) return "hackerrank";
    if (hostname.includes("codechef.com")) return "codechef";
    if (hostname.includes("cses.fi")) return "cses";
    if (hostname.includes("atcoder.jp")) return "atcoder";
    if (hostname.includes("interviewbit.com")) return "interviewbit";
    if (isCode360Host(hostname)) return "code360";
    return "other";
  } catch {
    return "other";
  }
}

export function extractProblemName(url: string): string {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname;

    if (hostname.includes("leetcode.com")) {
      const match = pathname.match(/\/problems\/([^/]+)/);
      if (match) return slugToTitle(match[1]);
    }

    if (hostname.includes("geeksforgeeks.org")) {
      const segments = pathname.split("/").filter(Boolean);
      const slug =
        segments.find((segment) => segment !== "problems") ??
        segments[segments.length - 1];
      if (slug) {
        // GFG appends an id to practice slugs: "rotten-oranges2536" / "subset-sum-problem-1611555638".
        return slugToTitle(
          slug.replace(/(?<=[a-z])-?\d{4,}$/i, "").replace(/-(problem|practice|set-\d+)$/i, ""),
        );
      }
    }

    if (hostname.includes("codeforces.com")) {
      // /problemset/problem/1872/E, /contest/1872/problem/E, /gym/104/problem/A → "1872E"
      const numbered =
        pathname.match(/\/problemset\/problem\/(\d+)\/([a-z]\d*)/i) ??
        pathname.match(/\/(?:contest|gym)\/(\d+)\/problem\/([a-z]\d*)/i);
      if (numbered) return `${numbered[1]}${numbered[2].toUpperCase()}`;

      const segments = pathname.split("/").filter(Boolean);
      const last = segments[segments.length - 1];
      if (last && !["problem", "problemset", "contest"].includes(last)) {
        return slugToTitle(last);
      }
    }

    if (hostname.includes("hackerrank.com")) {
      const match = pathname.match(/\/challenges\/([^/]+)/);
      if (match) return slugToTitle(match[1]);
    }

    if (hostname.includes("codechef.com")) {
      const match = pathname.match(/\/problems\/([^/]+)/);
      if (match) return slugToTitle(match[1]);
    }

    if (hostname.includes("cses.fi")) {
      const segments = pathname.split("/").filter(Boolean);
      const last = segments[segments.length - 1];
      if (last) return slugToTitle(last);
    }

    if (isCode360Host(hostname)) {
      const match = pathname.match(/\/(?:problems|problem-details)\/([^/]+)/);
      if (match) return slugToTitle(match[1].replace(/_\d+$/, ""));
    }

    if (hostname.includes("interviewbit.com")) {
      const match = pathname.match(/\/problems\/([^/]+)/);
      if (match) return slugToTitle(match[1]);
    }

    if (hostname.includes("atcoder.jp")) {
      const match = pathname.match(/\/tasks\/([^/]+)/);
      if (match) return formatAtCoderTask(match[1]);
    }

    const segments = pathname.split("/").filter(
      (segment) => segment && segment !== "problems",
    );
    if (segments.length > 0) {
      return slugToTitle(segments[segments.length - 1]);
    }

    return "Unknown Problem";
  } catch {
    return "Unknown Problem";
  }
}

export const PLATFORM_LABELS: Record<Platform, string> = {
  leetcode: "LeetCode",
  gfg: "GFG",
  codeforces: "Codeforces",
  hackerrank: "HackerRank",
  codechef: "CodeChef",
  cses: "CSES",
  code360: "Code 360",
  interviewbit: "InterviewBit",
  atcoder: "AtCoder",
  other: "Link",
};

export function platformLabel(platform: string | null | undefined): string | null {
  if (!platform) return null;
  return PLATFORM_LABELS[platform as Platform] ?? platform;
}
