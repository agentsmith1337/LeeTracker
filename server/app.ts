import { Hono } from "hono";
import { isDateString } from "../shared/dates.ts";
import { detectPlatform, extractProblemName } from "../shared/problems.ts";
import {
  CATEGORIES,
  CONTEST_KINDS,
  CONTEST_LEAD_OPTIONS,
  type Contest,
  type ContestKind,
  GATE_PAPERS,
  type GatePaper,
  type LecturePlaylist,
  type LectureVideo,
  type NotificationSettings,
  type NotificationState,
  type Revision,
  MOCK_SOURCES,
  type RevisionCategory,
  type ActivityDay,
  type Routine,
} from "../shared/types.ts";
import {
  type AppEnv,
  endSession,
  getUser,
  hashPassword,
  requireUser,
  sameOrigin,
  startSession,
  verifyPassword,
} from "./auth.ts";
import { type Db, newId, transaction } from "./db.ts";
import { getSettings, isTimeZone, saveSettings, sendToUser, userSubscriptions } from "./notifier.ts";
import { createPushSender, isPushEndpoint, type PushSender, vapidKeys } from "./push.ts";
import { extractPlaylistId, fetchPlaylistVideos } from "./youtube.ts";

/** Thrown inside handlers to return a 4xx with a user-facing message. */
class HttpError extends Error {
  status: 400 | 401 | 404 | 409;
  constructor(status: 400 | 401 | 404 | 409, message: string) {
    super(message);
    this.status = status;
  }
}

type Body = Record<string, unknown>;

// ---- input helpers --------------------------------------------------------

function optionalText(value: unknown, max = 2000): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim().slice(0, max);
  return text || null;
}

function requiredText(value: unknown, field: string, max = 300): string {
  const text = optionalText(value, max);
  if (!text) throw new HttpError(400, `${field} is required.`);
  return text;
}

function optionalUrl(value: unknown, label = "link"): string | null {
  const text = optionalText(value, 2000);
  if (!text) return null;
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error();
  } catch {
    throw new HttpError(400, `Please enter a valid ${label} (starting with http:// or https://).`);
  }
  return text;
}

function revisionDate(value: unknown): string {
  const text = String(value ?? "");
  if (!isDateString(text)) throw new HttpError(400, "Please pick a valid revision date.");
  return text;
}

function dayParam(value: unknown): string {
  const text = String(value ?? "");
  if (!isDateString(text)) throw new HttpError(400, "Expected a date like 2026-12-31.");
  return text;
}

function contestStart(value: unknown): string {
  const date = new Date(String(value ?? ""));
  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, "A valid start date and time is required.");
  }
  return date.toISOString();
}

async function readJson(c: { req: { json: () => Promise<unknown> } }): Promise<Body> {
  try {
    const body = await c.req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Body;
  } catch {
    // handled below
  }
  throw new HttpError(400, "Expected a JSON object body.");
}

// ---- row mappers ----------------------------------------------------------

type RevisionRow = {
  id: string;
  category: RevisionCategory;
  title: string;
  description: string | null;
  url: string | null;
  platform: string | null;
  revision_date: string;
  created_at: string;
};

const toRevision = (row: RevisionRow): Revision => ({
  id: row.id,
  category: row.category,
  title: row.title,
  description: row.description,
  url: row.url,
  platform: row.platform,
  revisionDate: row.revision_date,
  createdAt: row.created_at,
});

type ContestRow = {
  id: string;
  kind: ContestKind;
  title: string;
  platform: string | null;
  subject: string | null;
  paper: GatePaper | null;
  url: string | null;
  starts_at: string;
  notes: string | null;
  created_at: string;
};

const toContest = (row: ContestRow): Contest => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  platform: row.platform,
  subject: row.subject,
  paper: row.paper,
  url: row.url,
  startsAt: row.starts_at,
  notes: row.notes,
  createdAt: row.created_at,
});

type RoutineRow = {
  id: string;
  name: string;
  url: string | null;
  sort_order: number;
  created_at: string;
};

type VideoRow = {
  id: string;
  playlist_id: string;
  position: number;
  title: string;
  video_id: string | null;
  url: string | null;
  watched: number;
};

const toVideo = (row: VideoRow): LectureVideo => ({
  id: row.id,
  position: row.position,
  title: row.title,
  videoId: row.video_id,
  url: row.url,
  watched: row.watched === 1,
});

type PlaylistRow = {
  id: string;
  url: string;
  title: string | null;
  sort_order: number;
  created_at: string;
};

// ---- app ------------------------------------------------------------------

export interface AppOptions {
  /** Override YouTube fetching (used by tests). */
  fetchPlaylist?: typeof fetchPlaylistVideos;
  /** Override push delivery (used by tests). */
  sendPush?: PushSender;
}

export function createApp(db: Db, options: AppOptions = {}) {
  const fetchPlaylist = options.fetchPlaylist ?? fetchPlaylistVideos;
  const sendPush = options.sendPush ?? createPushSender(db);
  const app = new Hono<AppEnv>().basePath("/api");

  app.use("*", sameOrigin);

  app.onError((error, c) => {
    if (error instanceof HttpError) {
      return c.json({ error: error.message }, error.status);
    }
    console.error(error);
    return c.json({ error: "Something went wrong on the server." }, 500);
  });

  app.notFound((c) => c.json({ error: "Not found." }, 404));

  app.get("/health", (c) => c.json({ ok: true }));

  // ---- auth ---------------------------------------------------------------

  app.post("/auth/signup", async (c) => {
    const body = await readJson(c);
    const email = requiredText(body.email, "Email", 254).toLowerCase();
    const password = String(body.password ?? "");
    const name = optionalText(body.name, 100);

    if (!/^[^\s@]+@[^\s@]+$/.test(email)) {
      throw new HttpError(400, "Please enter a valid email address.");
    }
    if (password.length < 6) {
      throw new HttpError(400, "Password must be at least 6 characters.");
    }
    if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
      throw new HttpError(409, "An account with this email already exists.");
    }

    const id = newId();
    db.prepare(
      "INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)",
    ).run(id, email, await hashPassword(password), name);

    startSession(c, db, id);
    return c.json(getUser(db, id), 201);
  });

  app.post("/auth/login", async (c) => {
    const body = await readJson(c);
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    const row = db
      .prepare("SELECT id, password_hash FROM users WHERE email = ?")
      .get(email) as { id: string; password_hash: string } | undefined;

    if (!row || !(await verifyPassword(password, row.password_hash))) {
      throw new HttpError(401, "Invalid email or password.");
    }

    startSession(c, db, row.id);
    return c.json(getUser(db, row.id));
  });

  app.post("/auth/logout", (c) => {
    endSession(c, db);
    return c.json({ ok: true });
  });

  // Everything below requires a signed-in user.
  const authed = requireUser(db);

  app.get("/auth/me", authed, (c) => {
    const user = getUser(db, c.var.userId);
    if (!user) throw new HttpError(401, "Please sign in.");
    return c.json(user);
  });

  // ---- revisions ----------------------------------------------------------

  app.get("/revisions/activity", authed, (c) => {
    const rows = db
      .prepare("SELECT date, COUNT(*) AS count FROM revision_logs WHERE user_id = ? GROUP BY date ORDER BY date")
      .all(c.var.userId) as unknown as ActivityDay[];
    return c.json(rows.map((row) => ({ date: row.date, count: Number(row.count) })));
  });

  app.get("/revisions", authed, (c) => {
    const rows = db
      .prepare(
        "SELECT * FROM revisions WHERE user_id = ? ORDER BY revision_date, created_at",
      )
      .all(c.var.userId) as RevisionRow[];
    return c.json(rows.map(toRevision));
  });

  app.post("/revisions", authed, async (c) => {
    const body = await readJson(c);
    const category = body.category as RevisionCategory;
    if (!CATEGORIES.includes(category)) {
      throw new HttpError(400, "Pick a category: Coding, Riddle, or Quant.");
    }

    const url = optionalUrl(body.url, category === "CODING" ? "problem URL" : "link");
    if (category === "CODING" && !url) {
      throw new HttpError(400, "Coding revisions need a problem URL.");
    }

    const title =
      optionalText(body.title, 300) ??
      (category === "CODING" && url ? extractProblemName(url) : null);
    if (!title) throw new HttpError(400, "Title is required.");

    const id = newId();
    db.prepare(
      `INSERT INTO revisions (id, user_id, category, title, description, url, platform, revision_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      c.var.userId,
      category,
      title,
      optionalText(body.description),
      url,
      category === "CODING" && url ? detectPlatform(url) : null,
      revisionDate(body.revisionDate),
    );

    const row = db.prepare("SELECT * FROM revisions WHERE id = ?").get(id) as RevisionRow;
    return c.json(toRevision(row), 201);
  });

  function ownedRevision(id: string, userId: string): RevisionRow {
    const row = db
      .prepare("SELECT * FROM revisions WHERE id = ? AND user_id = ?")
      .get(id, userId) as RevisionRow | undefined;
    if (!row) throw new HttpError(404, "Revision not found.");
    return row;
  }

  app.patch("/revisions/:id", authed, async (c) => {
    const existing = ownedRevision(c.req.param("id"), c.var.userId);
    const body = await readJson(c);

    const url = "url" in body ? optionalUrl(body.url) : existing.url;
    if (existing.category === "CODING" && !url) {
      throw new HttpError(400, "Coding revisions need a problem URL.");
    }

    const next = {
      title: "title" in body ? requiredText(body.title, "Title") : existing.title,
      description: "description" in body ? optionalText(body.description) : existing.description,
      url,
      platform:
        existing.category === "CODING" && url !== existing.url && url
          ? detectPlatform(url)
          : existing.platform,
      revision_date:
        "revisionDate" in body ? revisionDate(body.revisionDate) : existing.revision_date,
    };

    // `completedOn` (the user's local date) logs that the revision was actually done,
    // as opposed to just being moved to another day.
    const completedOn = body.completedOn == null ? null : dayParam(body.completedOn);
    // `uncompletedOn` takes that back (the Undo after a mistaken tick).
    const uncompletedOn = body.uncompletedOn == null ? null : dayParam(body.uncompletedOn);

    transaction(db, () => {
      db.prepare(
        `UPDATE revisions SET title = ?, description = ?, url = ?, platform = ?, revision_date = ?
         WHERE id = ?`,
      ).run(next.title, next.description, next.url, next.platform, next.revision_date, existing.id);
      if (completedOn) {
        db.prepare(
          "INSERT OR IGNORE INTO revision_logs (id, user_id, revision_id, date) VALUES (?, ?, ?, ?)",
        ).run(newId(), c.var.userId, existing.id, completedOn);
      }
      if (uncompletedOn) {
        db.prepare("DELETE FROM revision_logs WHERE revision_id = ? AND date = ?").run(existing.id, uncompletedOn);
      }
    });

    return c.json(toRevision({ ...existing, ...next }));
  });

  app.delete("/revisions/:id", authed, (c) => {
    const existing = ownedRevision(c.req.param("id"), c.var.userId);
    db.prepare("DELETE FROM revisions WHERE id = ?").run(existing.id);
    return c.json({ ok: true });
  });

  // ---- routines -----------------------------------------------------------

  function loadRoutines(userId: string, onlyId?: string): Routine[] {
    const rows = db
      .prepare(
        `SELECT * FROM routines WHERE user_id = ? ${onlyId ? "AND id = ?" : ""} ORDER BY sort_order, created_at`,
      )
      .all(...(onlyId ? [userId, onlyId] : [userId])) as RoutineRow[];
    const logs = db
      .prepare(
        `SELECT l.routine_id, l.date FROM routine_logs l JOIN routines r ON r.id = l.routine_id
         WHERE r.user_id = ? ORDER BY l.date`,
      )
      .all(userId) as { routine_id: string; date: string }[];

    const dates = new Map<string, string[]>(rows.map((row) => [row.id, []]));
    for (const log of logs) dates.get(log.routine_id)?.push(log.date);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      url: row.url,
      sortOrder: row.sort_order,
      createdAt: row.created_at,
      doneDates: dates.get(row.id) ?? [],
    }));
  }

  function ownedRoutine(id: string, userId: string): RoutineRow {
    const row = db
      .prepare("SELECT * FROM routines WHERE id = ? AND user_id = ?")
      .get(id, userId) as RoutineRow | undefined;
    if (!row) throw new HttpError(404, "Routine not found.");
    return row;
  }

  app.get("/routines", authed, (c) => c.json(loadRoutines(c.var.userId)));

  app.post("/routines", authed, async (c) => {
    const body = await readJson(c);
    const name = requiredText(body.name, "Name", 80);
    const url = optionalUrl(body.url);
    const { next } = db
      .prepare("SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM routines WHERE user_id = ?")
      .get(c.var.userId) as { next: number };
    const id = newId();
    db.prepare("INSERT INTO routines (id, user_id, name, url, sort_order) VALUES (?, ?, ?, ?, ?)").run(
      id,
      c.var.userId,
      name,
      url,
      next,
    );
    return c.json(loadRoutines(c.var.userId, id)[0], 201);
  });

  app.patch("/routines/:id", authed, async (c) => {
    const existing = ownedRoutine(c.req.param("id"), c.var.userId);
    const body = await readJson(c);
    const name = "name" in body ? requiredText(body.name, "Name", 80) : existing.name;
    const url = "url" in body ? optionalUrl(body.url) : existing.url;
    db.prepare("UPDATE routines SET name = ?, url = ? WHERE id = ?").run(name, url, existing.id);
    return c.json(loadRoutines(c.var.userId, existing.id)[0]);
  });

  app.delete("/routines/:id", authed, (c) => {
    const existing = ownedRoutine(c.req.param("id"), c.var.userId);
    db.prepare("DELETE FROM routines WHERE id = ?").run(existing.id);
    return c.json({ ok: true });
  });

  // Mark a routine done (PUT) or not done (DELETE) on a local calendar day.
  app.put("/routines/:id/days/:date", authed, (c) => {
    const existing = ownedRoutine(c.req.param("id"), c.var.userId);
    const date = dayParam(c.req.param("date"));
    db.prepare("INSERT OR IGNORE INTO routine_logs (routine_id, date) VALUES (?, ?)").run(existing.id, date);
    return c.json({ ok: true });
  });

  app.delete("/routines/:id/days/:date", authed, (c) => {
    const existing = ownedRoutine(c.req.param("id"), c.var.userId);
    const date = dayParam(c.req.param("date"));
    db.prepare("DELETE FROM routine_logs WHERE routine_id = ? AND date = ?").run(existing.id, date);
    return c.json({ ok: true });
  });

  // ---- contests -----------------------------------------------------------

  app.get("/contests", authed, (c) => {
    const rows = db
      .prepare("SELECT * FROM contests WHERE user_id = ? ORDER BY starts_at")
      .all(c.var.userId) as ContestRow[];
    return c.json(rows.map(toContest));
  });

  function contestFields(body: Body) {
    const kind = (body.kind ?? "contest") as ContestKind;
    if (!CONTEST_KINDS.includes(kind)) throw new HttpError(400, "Unknown kind; use contest or mock.");

    const platform = optionalText(body.platform, 60);
    let subject: string | null = null;
    let paper: GatePaper | null = null;
    if (kind === "mock") {
      if (platform && !(MOCK_SOURCES as readonly string[]).includes(platform)) {
        throw new HttpError(400, `Pick a source: ${MOCK_SOURCES.join(", ")}.`);
      }
      subject = optionalText(body.subject, 120);
      paper = (optionalText(body.paper, 10) as GatePaper | null) ?? null;
      if (paper && !GATE_PAPERS.includes(paper)) throw new HttpError(400, "Paper must be CSE or DA.");
    }

    return {
      kind,
      title: requiredText(body.title, "Title"),
      platform,
      subject,
      paper,
      url: optionalUrl(body.url, "link"),
      starts_at: contestStart(body.startsAt),
      notes: optionalText(body.notes),
    };
  }

  app.post("/contests", authed, async (c) => {
    const fields = contestFields(await readJson(c));
    const id = newId();
    db.prepare(
      `INSERT INTO contests (id, user_id, kind, title, platform, subject, paper, url, starts_at, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      c.var.userId,
      fields.kind,
      fields.title,
      fields.platform,
      fields.subject,
      fields.paper,
      fields.url,
      fields.starts_at,
      fields.notes,
    );

    const row = db.prepare("SELECT * FROM contests WHERE id = ?").get(id) as ContestRow;
    return c.json(toContest(row), 201);
  });

  function ownedContest(id: string, userId: string): ContestRow {
    const row = db
      .prepare("SELECT * FROM contests WHERE id = ? AND user_id = ?")
      .get(id, userId) as ContestRow | undefined;
    if (!row) throw new HttpError(404, "Contest not found.");
    return row;
  }

  app.patch("/contests/:id", authed, async (c) => {
    const existing = ownedContest(c.req.param("id"), c.var.userId);
    const body = await readJson(c);
    const fields = contestFields({
      kind: existing.kind,
      title: existing.title,
      platform: existing.platform,
      subject: existing.subject,
      paper: existing.paper,
      url: existing.url,
      startsAt: existing.starts_at,
      notes: existing.notes,
      ...body,
    });

    db.prepare(
      `UPDATE contests SET kind = ?, title = ?, platform = ?, subject = ?, paper = ?, url = ?, starts_at = ?, notes = ?
       WHERE id = ?`,
    ).run(
      fields.kind,
      fields.title,
      fields.platform,
      fields.subject,
      fields.paper,
      fields.url,
      fields.starts_at,
      fields.notes,
      existing.id,
    );

    return c.json(toContest({ ...existing, ...fields }));
  });

  app.delete("/contests/:id", authed, (c) => {
    const existing = ownedContest(c.req.param("id"), c.var.userId);
    db.prepare("DELETE FROM contests WHERE id = ?").run(existing.id);
    return c.json({ ok: true });
  });

  // ---- lectures -----------------------------------------------------------

  function loadPlaylists(userId: string, onlyId?: string): LecturePlaylist[] {
    const playlists = (
      onlyId
        ? db.prepare("SELECT * FROM playlists WHERE user_id = ? AND id = ?").all(userId, onlyId)
        : db
            .prepare(
              "SELECT * FROM playlists WHERE user_id = ? ORDER BY sort_order, created_at DESC",
            )
            .all(userId)
    ) as PlaylistRow[];

    const videos = db
      .prepare(
        `SELECT v.* FROM videos v JOIN playlists p ON p.id = v.playlist_id
         WHERE p.user_id = ? ORDER BY v.position`,
      )
      .all(userId) as VideoRow[];

    const byPlaylist = new Map<string, LectureVideo[]>();
    for (const row of videos) {
      const list = byPlaylist.get(row.playlist_id) ?? [];
      list.push(toVideo(row));
      byPlaylist.set(row.playlist_id, list);
    }

    return playlists.map((row) => ({
      id: row.id,
      url: row.url,
      title: row.title,
      sortOrder: row.sort_order,
      createdAt: row.created_at,
      videos: byPlaylist.get(row.id) ?? [],
    }));
  }

  app.get("/lectures", authed, (c) => c.json(loadPlaylists(c.var.userId)));

  app.post("/lectures/import", authed, async (c) => {
    const body = await readJson(c);
    const url = requiredText(body.url, "Playlist URL", 2000);
    const playlistId = extractPlaylistId(url);
    if (!playlistId) {
      throw new HttpError(400, "That doesn't look like a YouTube playlist link (it needs ?list=…).");
    }

    let fetched: Awaited<ReturnType<typeof fetchPlaylistVideos>>;
    try {
      fetched = await fetchPlaylist(playlistId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load that playlist.";
      throw new HttpError(400, `${message} Check that the playlist is public.`);
    }

    const userId = c.var.userId;
    const id = newId();
    transaction(db, () => {
      db.prepare("UPDATE playlists SET sort_order = sort_order + 1 WHERE user_id = ?").run(userId);
      db.prepare(
        "INSERT INTO playlists (id, user_id, url, title, sort_order) VALUES (?, ?, ?, ?, 0)",
      ).run(id, userId, url, fetched.title);

      const insertVideo = db.prepare(
        `INSERT INTO videos (id, playlist_id, position, title, video_id, url)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const video of fetched.videos) {
        insertVideo.run(
          newId(),
          id,
          video.position,
          video.title,
          video.videoId,
          `https://www.youtube.com/watch?v=${video.videoId}&list=${playlistId}`,
        );
      }
    });

    return c.json(loadPlaylists(userId, id)[0], 201);
  });

  app.patch("/lectures/reorder", authed, async (c) => {
    const body = await readJson(c);
    const orderedIds = body.orderedIds;
    const userId = c.var.userId;

    const owned = db
      .prepare("SELECT id FROM playlists WHERE user_id = ?")
      .all(userId) as { id: string }[];
    const ownedIds = new Set(owned.map((row) => row.id));

    if (
      !Array.isArray(orderedIds) ||
      orderedIds.length !== ownedIds.size ||
      new Set(orderedIds).size !== orderedIds.length ||
      orderedIds.some((id) => !ownedIds.has(id as string))
    ) {
      throw new HttpError(400, "Invalid playlist order. Refresh and try again.");
    }

    transaction(db, () => {
      const update = db.prepare("UPDATE playlists SET sort_order = ? WHERE id = ?");
      orderedIds.forEach((id, index) => update.run(index, id as string));
    });

    return c.json({ ok: true });
  });

  app.delete("/lectures/:id", authed, (c) => {
    const result = db
      .prepare("DELETE FROM playlists WHERE id = ? AND user_id = ?")
      .run(c.req.param("id"), c.var.userId);
    if (result.changes === 0) throw new HttpError(404, "Playlist not found.");
    return c.json({ ok: true });
  });

  app.patch("/lectures/videos/:id", authed, async (c) => {
    const body = await readJson(c);
    const result = db
      .prepare(
        `UPDATE videos SET watched = ?
         WHERE id = ? AND playlist_id IN (SELECT id FROM playlists WHERE user_id = ?)`,
      )
      .run(body.watched ? 1 : 0, c.req.param("id"), c.var.userId);
    if (result.changes === 0) throw new HttpError(404, "Video not found.");

    const row = db.prepare("SELECT * FROM videos WHERE id = ?").get(c.req.param("id")) as VideoRow;
    return c.json(toVideo(row));
  });

  // ---- notifications ------------------------------------------------------

  function notificationState(userId: string): NotificationState {
    return {
      publicKey: vapidKeys(db).publicKey,
      settings: getSettings(db, userId),
      devices: userSubscriptions(db, userId).length,
    };
  }

  function mergeSettings(current: NotificationSettings, body: Body): NotificationSettings {
    const next = { ...current };
    if ("timeZone" in body) {
      const zone = String(body.timeZone ?? "");
      if (!isTimeZone(zone)) throw new HttpError(400, "Unknown time zone.");
      next.timeZone = zone;
    }
    if ("daily" in body) next.daily = Boolean(body.daily);
    if ("contests" in body) next.contests = Boolean(body.contests);
    if ("dailyTime" in body) {
      const text = String(body.dailyTime ?? "");
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) throw new HttpError(400, "Pick a time like 09:00.");
      next.dailyTime = text;
    }
    if ("contestLeadMinutes" in body) {
      const minutes = Number(body.contestLeadMinutes);
      if (!(CONTEST_LEAD_OPTIONS as readonly number[]).includes(minutes)) {
        throw new HttpError(400, "Pick one of the reminder times offered.");
      }
      next.contestLeadMinutes = minutes;
    }
    return next;
  }

  /** Checks a base64url key from the browser and its decoded length. */
  function pushKey(value: unknown, bytes: number): string {
    const text = String(value ?? "");
    if (!/^[A-Za-z0-9_-]+=*$/.test(text) || Buffer.from(text, "base64url").length !== bytes) {
      throw new HttpError(400, "That push subscription is not valid.");
    }
    return text;
  }

  app.get("/notifications", authed, (c) => c.json(notificationState(c.var.userId)));

  app.patch("/notifications/settings", authed, async (c) => {
    const userId = c.var.userId;
    saveSettings(db, userId, mergeSettings(getSettings(db, userId), await readJson(c)));
    return c.json(notificationState(userId));
  });

  // Called by a device after the browser grants permission and subscribes.
  app.post("/notifications/subscribe", authed, async (c) => {
    const userId = c.var.userId;
    const body = await readJson(c);
    const subscription = (body.subscription ?? {}) as { endpoint?: unknown; keys?: Record<string, unknown> };
    const endpoint = String(subscription.endpoint ?? "");
    if (!isPushEndpoint(endpoint)) {
      throw new HttpError(400, "This browser's push service isn't supported.");
    }
    const p256dh = pushKey(subscription.keys?.p256dh, 65);
    const auth = pushKey(subscription.keys?.auth, 16);
    const settings = mergeSettings(getSettings(db, userId), "timeZone" in body ? { timeZone: body.timeZone } : {});

    transaction(db, () => {
      // A device belongs to whoever signed in on it last.
      db.prepare(
        `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES (?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
      ).run(endpoint, userId, p256dh, auth);
      // Saving also creates the settings row the reminder loop looks for.
      saveSettings(db, userId, settings);
    });
    return c.json(notificationState(userId), 201);
  });

  app.post("/notifications/unsubscribe", authed, async (c) => {
    const body = await readJson(c);
    db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?").run(
      String(body.endpoint ?? ""),
      c.var.userId,
    );
    return c.json(notificationState(c.var.userId));
  });

  app.post("/notifications/test", authed, async (c) => {
    const userId = c.var.userId;
    const devices = userSubscriptions(db, userId).length;
    if (devices === 0) throw new HttpError(400, "Turn on notifications on a device first.");
    const sent = await sendToUser(db, sendPush, userId, {
      title: "Notifications are working",
      body: "Revision and contest reminders will look like this.",
      url: "/more",
      tag: "test",
    });
    return c.json({ sent, devices });
  });

  return app;
}
