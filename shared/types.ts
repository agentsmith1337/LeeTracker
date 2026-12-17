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

/** "contest" is a coding round; "mock" is a GATE-style quiz or mock test. */
export const CONTEST_KINDS = ["contest", "mock"] as const;
export type ContestKind = (typeof CONTEST_KINDS)[number];

/** Where a quiz or mock comes from (stored in `platform`). */
export const MOCK_SOURCES = ["GATE", "GATE Overflow", "Made Easy", "NPTEL"] as const;

export const GATE_PAPERS = ["CSE", "DA"] as const;
export type GatePaper = (typeof GATE_PAPERS)[number];

export interface Contest {
  id: string;
  kind: ContestKind;
  title: string;
  /** Contest platform, or for a mock one of MOCK_SOURCES. */
  platform: string | null;
  /** Mocks only: free-text subject, e.g. "Operating Systems". */
  subject: string | null;
  /** Mocks only. */
  paper: GatePaper | null;
  url: string | null;
  /** ISO timestamp. */
  startsAt: string;
  notes: string | null;
  createdAt: string;
}

export interface ContestInput {
  kind?: ContestKind;
  title: string;
  platform?: string | null;
  subject?: string | null;
  paper?: GatePaper | null;
  url?: string | null;
  startsAt: string;
  notes?: string | null;
}

/** A daily habit, e.g. HDLBits, a TryHackMe lab or Kaggle. */
export interface Routine {
  id: string;
  name: string;
  url: string | null;
  sortOrder: number;
  createdAt: string;
  /** Local calendar days (YYYY-MM-DD) it was done, ascending. */
  doneDates: string[];
}

export interface RoutineInput {
  name: string;
  url?: string | null;
}

/** How many revisions were completed on a local calendar day. */
export interface ActivityDay {
  date: string;
  count: number;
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
