import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { User } from "../shared/types.ts";
import type { Db } from "./db.ts";

const COOKIE_NAME = "lt_session";
const SESSION_DAYS = 90;
const DAY_MS = 86_400_000;
const BCRYPT_ROUNDS = 12;

export type AppEnv = { Variables: { userId: string } };

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function isHttps(c: Context): boolean {
  const forwarded = c.req.header("x-forwarded-proto")?.split(",")[0]?.trim();
  return (forwarded ?? new URL(c.req.url).protocol.replace(":", "")) === "https";
}

/** Creates a session row and sets the cookie. Only a hash of the token is stored. */
export function startSession(c: Context, db: Db, userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * DAY_MS);

  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
  ).run(hashToken(token), userId, expiresAt.toISOString());

  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "Lax",
    secure: isHttps(c),
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export function endSession(c: Context, db: Db) {
  const token = getCookie(c, COOKIE_NAME);
  if (token) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  }
  deleteCookie(c, COOKIE_NAME, { path: "/" });
}

function sessionUserId(c: Context, db: Db): string | null {
  const token = getCookie(c, COOKIE_NAME);
  if (!token) return null;

  const tokenHash = hashToken(token);
  const row = db
    .prepare("SELECT user_id, expires_at FROM sessions WHERE token_hash = ?")
    .get(tokenHash) as { user_id: string; expires_at: string } | undefined;
  if (!row) return null;

  const expiresAt = Date.parse(row.expires_at);
  if (expiresAt <= Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }

  // Sliding expiry: people who use the app regularly never get logged out.
  if (expiresAt - Date.now() < (SESSION_DAYS - 1) * DAY_MS) {
    const renewed = new Date(Date.now() + SESSION_DAYS * DAY_MS).toISOString();
    db.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?").run(
      renewed,
      tokenHash,
    );
    setCookie(c, COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "Lax",
      secure: isHttps(c),
      path: "/",
      maxAge: SESSION_DAYS * 24 * 60 * 60,
    });
  }

  return row.user_id;
}

export function requireUser(db: Db): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const userId = sessionUserId(c, db);
    if (!userId) {
      return c.json({ error: "Please sign in." }, 401);
    }
    c.set("userId", userId);
    await next();
  };
}

export function getUser(db: Db, userId: string): User | null {
  const row = db
    .prepare("SELECT id, email, name FROM users WHERE id = ?")
    .get(userId) as User | undefined;
  return row ?? null;
}

export function pruneExpiredSessions(db: Db) {
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date().toISOString());
}

/**
 * Rejects cross-site state-changing requests. Browsers always send Origin on
 * POST/PATCH/DELETE fetches, so a mismatch means another site is calling us.
 */
export const sameOrigin: MiddlewareHandler = async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("origin");
    if (origin) {
      const host = c.req.header("x-forwarded-host") ?? c.req.header("host");
      let originHost: string | null = null;
      try {
        originHost = new URL(origin).host;
      } catch {
        // fall through to rejection
      }
      if (!host || originHost !== host.split(",")[0].trim()) {
        return c.json({ error: "Cross-site request blocked." }, 403);
      }
    }
  }
  await next();
};
