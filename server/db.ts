import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type Db = DatabaseSync;

const NOW = `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

// Each entry upgrades the schema by one version (tracked in PRAGMA user_version).
// Never edit a migration that has shipped; append a new one instead.
const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id            TEXT PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    name          TEXT,
    created_at    TEXT NOT NULL DEFAULT ${NOW}
  );

  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT ${NOW},
    expires_at TEXT NOT NULL
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE revisions (
    id            TEXT PRIMARY KEY,
    user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category      TEXT NOT NULL CHECK (category IN ('CODING', 'RIDDLE', 'QUANT')),
    title         TEXT NOT NULL,
    description   TEXT,
    url           TEXT,
    platform      TEXT,
    revision_date TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX revisions_user_date ON revisions(user_id, revision_date);

  CREATE TABLE contests (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    platform   TEXT,
    url        TEXT,
    starts_at  TEXT NOT NULL,
    notes      TEXT,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX contests_user_start ON contests(user_id, starts_at);

  CREATE TABLE playlists (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    url        TEXT NOT NULL,
    title      TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX playlists_user_order ON playlists(user_id, sort_order);

  CREATE TABLE videos (
    id          TEXT PRIMARY KEY,
    playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    position    INTEGER NOT NULL,
    title       TEXT NOT NULL,
    video_id    TEXT,
    url         TEXT,
    watched     INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX videos_playlist_position ON videos(playlist_id, position);
  `,
  `
  -- Server-wide values, e.g. the generated Web Push (VAPID) key pair.
  CREATE TABLE app_settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- One row per device that turned on notifications.
  CREATE TABLE push_subscriptions (
    endpoint   TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    p256dh     TEXT NOT NULL,
    auth       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX push_subscriptions_user ON push_subscriptions(user_id);

  CREATE TABLE notification_settings (
    user_id              TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    time_zone            TEXT NOT NULL DEFAULT 'UTC',
    daily_enabled        INTEGER NOT NULL DEFAULT 1,
    daily_time           TEXT NOT NULL DEFAULT '09:00',
    contest_enabled      INTEGER NOT NULL DEFAULT 1,
    contest_lead_minutes INTEGER NOT NULL DEFAULT 30
  );

  -- Reminders already sent, so each one goes out once (keys like "daily:<user>:<date>").
  CREATE TABLE sent_notifications (
    key     TEXT PRIMARY KEY,
    sent_at TEXT NOT NULL DEFAULT ${NOW}
  );
  `,
  `
  -- Quizzes and mock tests (GATE, GATE Overflow, Made Easy, NPTEL) share the contests list.
  ALTER TABLE contests ADD COLUMN kind TEXT NOT NULL DEFAULT 'contest' CHECK (kind IN ('contest', 'mock'));
  ALTER TABLE contests ADD COLUMN subject TEXT;
  ALTER TABLE contests ADD COLUMN paper TEXT CHECK (paper IN ('CSE', 'DA'));
  `,
  `
  -- Daily habits (HDLBits, TryHackMe, Kaggle...) and the days each was done.
  CREATE TABLE routines (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    url        TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX routines_user_order ON routines(user_id, sort_order);

  CREATE TABLE routine_logs (
    routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
    date       TEXT NOT NULL,
    PRIMARY KEY (routine_id, date)
  );

  -- One row each time a due revision is marked as revised. Kept if the revision is deleted.
  CREATE TABLE revision_logs (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    revision_id TEXT REFERENCES revisions(id) ON DELETE SET NULL,
    date        TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT ${NOW},
    UNIQUE (revision_id, date)
  );
  CREATE INDEX revision_logs_user_date ON revision_logs(user_id, date);
  `,
];

/** Opens (creating if needed) the SQLite database and brings its schema up to date. */
export function openDatabase(file: string): Db {
  if (file !== ":memory:") {
    mkdirSync(path.dirname(file), { recursive: true });
  }

  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA busy_timeout = 5000");

  migrate(db);
  return db;
}

function migrate(db: Db) {
  const { user_version: current } = db
    .prepare("PRAGMA user_version")
    .get() as { user_version: number };

  for (let version = current; version < MIGRATIONS.length; version++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[version]);
      db.exec(`PRAGMA user_version = ${version + 1}`);
    });
  }
}

export function transaction<T>(db: Db, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function newId(): string {
  return crypto.randomUUID();
}
