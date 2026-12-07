// One-time import of data from the old Postgres/Prisma LeeTrack into SQLite.
//
//   npm run import:postgres                       (reads DATABASE_URL from .env)
//   npm run import:postgres -- postgresql://user:pass@localhost:5432/leetrack
//
// Passwords carry over (they are bcrypt hashes), so everyone logs in as before.

import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { openDatabase, transaction } from "../server/db.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = process.argv[2] ?? process.env.DATABASE_URL;
const target = process.env.DATABASE_FILE ?? path.join(ROOT, "data", "leetrack.db");

if (!source?.startsWith("postgres")) {
  console.error("Give the old Postgres URL: npm run import:postgres -- postgresql://user:pass@host:5432/leetrack");
  process.exit(1);
}

const pgClient = new pg.Client({ connectionString: source });
await pgClient.connect().catch((error: Error) => {
  console.error(`Couldn't connect to Postgres: ${error.message}`);
  process.exit(1);
});

/** Reads a Prisma table, treating a missing table (older schema) as empty. */
async function rows(table: string): Promise<Record<string, unknown>[]> {
  try {
    return (await pgClient.query(`SELECT * FROM "${table}"`)).rows;
  } catch (error) {
    if ((error as { code?: string }).code === "42P01") return [];
    throw error;
  }
}

const iso = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value));
const text = (value: unknown) => (value === null || value === undefined ? null : String(value));

// One connection runs one query at a time, so read the tables sequentially.
const users = await rows("User");
const revisions = await rows("Revision");
const contests = await rows("Contest");
const playlists = await rows("LecturePlaylist");
const videos = await rows("LectureVideo");
await pgClient.end();

const db = openDatabase(target);
const existing = db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number };
if (existing.count > 0) {
  console.error(`${target} already has ${existing.count} user(s). Move it aside first if you want a fresh import.`);
  process.exit(1);
}

transaction(db, () => {
  const insertUser = db.prepare(
    "INSERT INTO users (id, email, password_hash, name, created_at) VALUES (?, ?, ?, ?, ?)",
  );
  for (const row of users) {
    insertUser.run(text(row.id), text(row.email), text(row.password), text(row.name), iso(row.createdAt));
  }

  const insertRevision = db.prepare(
    `INSERT INTO revisions (id, user_id, category, title, description, url, platform, revision_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const row of revisions) {
    insertRevision.run(
      text(row.id), text(row.userId), text(row.category), text(row.title), text(row.description),
      text(row.url), text(row.platform), text(row.revisionDate), iso(row.createdAt),
    );
  }

  const insertContest = db.prepare(
    `INSERT INTO contests (id, user_id, title, platform, url, starts_at, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const row of contests) {
    insertContest.run(
      text(row.id), text(row.userId), text(row.title), text(row.platform), text(row.url),
      iso(row.startsAt), text(row.notes), iso(row.createdAt),
    );
  }

  const insertPlaylist = db.prepare(
    "INSERT INTO playlists (id, user_id, url, title, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  );
  for (const row of playlists) {
    insertPlaylist.run(
      text(row.id), text(row.userId), text(row.url), text(row.title), Number(row.sortOrder ?? 0), iso(row.createdAt),
    );
  }

  const insertVideo = db.prepare(
    "INSERT INTO videos (id, playlist_id, position, title, video_id, url, watched) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  for (const row of videos) {
    insertVideo.run(
      text(row.id), text(row.playlistId), Number(row.position), text(row.title),
      text(row.videoId), text(row.url), row.watched ? 1 : 0,
    );
  }
});

db.close();
console.log(
  `Imported ${users.length} users, ${revisions.length} revisions, ${contests.length} contests, ` +
    `${playlists.length} playlists, ${videos.length} videos into ${path.relative(process.cwd(), target)}`,
);
