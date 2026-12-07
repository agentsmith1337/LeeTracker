// Shapes exchanged between the API server and the browser client.

export interface NotificationSettings {
  /** IANA zone of the user's device, so "9:00" means 9:00 for them. */
  timeZone: string;
  /** Morning summary of revisions that are due. */
  daily: boolean;
  /** "HH:MM", 24-hour. */
  dailyTime: string;
  /** Heads-up before a contest starts. */
  contests: boolean;
  contestLeadMinutes: number;
}

export interface NotificationState {
  /** VAPID public key the browser subscribes with. */
  publicKey: string;
  settings: NotificationSettings;
  /** How many of the user's devices are subscribed. */
  devices: number;
}

export const CONTEST_LEAD_OPTIONS = [10, 30, 60, 180, 1440] as const;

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
