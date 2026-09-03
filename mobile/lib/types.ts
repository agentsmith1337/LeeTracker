export type RevisionCategory = "CODING" | "RIDDLE" | "QUANT";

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

export interface Revision {
  id: string;
  category: RevisionCategory;
  title: string;
  description: string | null;
  url: string | null;
  platform: string | null;
  revisionDate: string;
  createdAt: string;
}

export interface LectureVideo {
  id: string;
  position: number;
  title: string;
  videoId: string | null;
  url: string | null;
  thumbnailPath: string | null;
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

export interface Contest {
  id: string;
  title: string;
  platform: string | null;
  url: string | null;
  startsAt: string;
  notes: string | null;
  createdAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}