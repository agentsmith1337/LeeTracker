// Shapes exchanged between the API server and the browser client.

export const CATEGORIES = ["CODING", "RIDDLE", "QUANT"] as const;
export type RevisionCategory = (typeof CATEGORIES)[number];

export type Platform =
  | "leetcode"
  | "gfg"
  | "codeforces"
  | "hackerrank"
  | "codechef"
  | "cses"
  | "code360"
  | "interviewbit"
  | "atcoder"
  | "other";

export interface User {
  id: string;
  email: string;
  name: string | null;
}

export interface Revision {
  id: string;
  category: RevisionCategory;
  title: string;
  description: string | null;
  url: string | null;
  platform: string | null;
  /** Local calendar date, YYYY-MM-DD. */
  revisionDate: string;
  createdAt: string;
}

export interface RevisionInput {
  category: RevisionCategory;
  title: string;
  description?: string | null;
  url?: string | null;
  platform?: string | null;
  revisionDate: string;
}

export interface Contest {
  id: string;
  title: string;
  platform: string | null;
  url: string | null;
  /** ISO timestamp. */
  startsAt: string;
  notes: string | null;
  createdAt: string;
}

export interface ContestInput {
  title: string;
  platform?: string | null;
  url?: string | null;
  startsAt: string;
  notes?: string | null;
}

export interface LectureVideo {
  id: string;
  position: number;
  title: string;
  videoId: string | null;
  url: string | null;
  watched: boolean;
}

export interface LecturePlaylist {
  id: string;
  url: string;
  title: string | null;
  sortOrder: number;
  createdAt: string;
  videos: LectureVideo[];
}
