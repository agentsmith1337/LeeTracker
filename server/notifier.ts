// Decides which reminders are due and sends them. Runs inside the server
// process, once a minute, so reminders go out only while the server is up.

import type { NotificationSettings } from "../shared/types.ts";
import type { Db } from "./db.ts";
import type { PushMessage, PushSender, PushSubscriptionKeys } from "./push.ts";

const DEFAULT_SETTINGS: NotificationSettings = {
  timeZone: "UTC",
  daily: true,
  dailyTime: "09:00",
  contests: true,
  contestLeadMinutes: 30,
};

type SettingsRow = {
  user_id: string;
  time_zone: string;
  daily_enabled: number;
  daily_time: string;
  contest_enabled: number;
  contest_lead_minutes: number;
};

const toSettings = (row: SettingsRow): NotificationSettings => ({
  timeZone: row.time_zone,
  daily: row.daily_enabled === 1,
  dailyTime: row.daily_time,
  contests: row.contest_enabled === 1,
  contestLeadMinutes: row.contest_lead_minutes,
});

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function getSettings(db: Db, userId: string): NotificationSettings {
  const row = db.prepare("SELECT * FROM notification_settings WHERE user_id = ?").get(userId) as
    | SettingsRow
    | undefined;
  return row ? toSettings(row) : { ...DEFAULT_SETTINGS };
}

export function saveSettings(db: Db, userId: string, settings: NotificationSettings) {
  db.prepare(
    `INSERT INTO notification_settings
       (user_id, time_zone, daily_enabled, daily_time, contest_enabled, contest_lead_minutes)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       time_zone = excluded.time_zone,
       daily_enabled = excluded.daily_enabled,
       daily_time = excluded.daily_time,
       contest_enabled = excluded.contest_enabled,
       contest_lead_minutes = excluded.contest_lead_minutes`,
  ).run(
    userId,
    settings.timeZone,
    settings.daily ? 1 : 0,
    settings.dailyTime,
    settings.contests ? 1 : 0,
    settings.contestLeadMinutes,
  );
}

export function userSubscriptions(db: Db, userId: string): PushSubscriptionKeys[] {
  return db
    .prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?")
    .all(userId) as unknown as PushSubscriptionKeys[];
}

/** Sends to every device of a user; forgets devices the push service says are gone. */
export async function sendToUser(db: Db, send: PushSender, userId: string, message: PushMessage) {
  let sent = 0;
  for (const subscription of userSubscriptions(db, userId)) {
    const result = await send(subscription, message);
    if (result === "sent") sent++;
    if (result === "gone") {
      db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(subscription.endpoint);
    }
  }
  return sent;
}

/** The calendar date and wall-clock time in a time zone: { date: "2026-12-07", time: "09:30" }. */
export function localNow(now: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function formatClock(iso: string, timeZone: string) {
  return new Date(iso).toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
}

function formatLead(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

/** Marks a reminder as sent. Returns false if it already was. */
function claim(db: Db, key: string, now: Date): boolean {
  return (
    db.prepare("INSERT OR IGNORE INTO sent_notifications (key, sent_at) VALUES (?, ?)").run(key, now.toISOString())
      .changes === 1
  );
}

/** One pass: sends every reminder that is due at `now`. */
export async function sendDueReminders(db: Db, send: PushSender, now = new Date()) {
  const users = db
    .prepare(
      `SELECT s.* FROM notification_settings s
       WHERE EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = s.user_id)`,
    )
    .all() as SettingsRow[];

  for (const row of users) {
    const settings = toSettings(row);
    const userId = row.user_id;
    const local = localNow(now, settings.timeZone);

    // Morning summary: once per local day, at or after the chosen time.
    // (If the server was off at that time, it goes out when the server starts.)
    if (settings.daily && local.time >= settings.dailyTime && claim(db, `daily:${userId}:${local.date}`, now)) {
      const due = db
        .prepare(
          "SELECT title FROM revisions WHERE user_id = ? AND revision_date <= ? ORDER BY revision_date, created_at",
        )
        .all(userId, local.date) as { title: string }[];
      const routines = db
        .prepare(
          `SELECT name FROM routines r WHERE user_id = ?
             AND NOT EXISTS (SELECT 1 FROM routine_logs l WHERE l.routine_id = r.id AND l.date = ?)
           ORDER BY sort_order, created_at`,
        )
        .all(userId, local.date) as { name: string }[];

      if (due.length > 0 || routines.length > 0) {
        const names = due.slice(0, 3).map((item) => item.title);
        const more = due.length > 3 ? ` and ${due.length - 3} more` : "";
        const title = [
          due.length === 0 ? null : due.length === 1 ? "1 revision due today" : `${due.length} revisions due today`,
          routines.length === 0 ? null : routines.length === 1 ? "1 routine to do" : `${routines.length} routines to do`,
        ]
          .filter(Boolean)
          .join(" · ");
        const body = [
          due.length > 0 ? `${names.join(", ")}${more}` : null,
          routines.length > 0 ? `Routines: ${routines.map((item) => item.name).join(", ")}` : null,
        ]
          .filter(Boolean)
          .join("\n");
        await sendToUser(db, send, userId, { title, body, url: "/", tag: "daily" });
      }
    }

    // Contest heads-up: once per contest (and again if its start time changes).
    if (settings.contests) {
      const horizon = new Date(now.getTime() + settings.contestLeadMinutes * 60_000).toISOString();
      const soon = db
        .prepare(
          "SELECT id, kind, title, platform, subject, paper, url, starts_at FROM contests WHERE user_id = ? AND starts_at > ? AND starts_at <= ?",
        )
        .all(userId, now.toISOString(), horizon) as {
        id: string;
        kind: string;
        title: string;
        platform: string | null;
        subject: string | null;
        paper: string | null;
        url: string | null;
        starts_at: string;
      }[];

      for (const contest of soon) {
        if (!claim(db, `contest:${contest.id}:${contest.starts_at}`, now)) continue;
        const lead = formatLead(new Date(contest.starts_at).getTime() - now.getTime());
        await sendToUser(db, send, userId, {
          title: `${contest.title} starts in ${lead}`,
          body: [
            contest.platform,
            contest.kind === "mock" && contest.paper ? `GATE ${contest.paper}` : null,
            contest.subject,
            `Starts at ${formatClock(contest.starts_at, settings.timeZone)}`,
          ]
            .filter(Boolean)
            .join(" · "),
          url: contest.url ?? "/contests",
          tag: `contest:${contest.id}`,
        });
      }
    }
  }

  // The log only needs to outlive the reminders it guards.
  db.prepare("DELETE FROM sent_notifications WHERE sent_at < ?").run(
    new Date(now.getTime() - 14 * 86_400_000).toISOString(),
  );
}

/** Checks for due reminders every minute. Returns a stop function. */
export function startNotifier(db: Db, send: PushSender) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await sendDueReminders(db, send);
    } catch (error) {
      console.error("Reminder check failed:", error);
    } finally {
      running = false;
    }
  };
  const first = setTimeout(tick, 5_000);
  const interval = setInterval(tick, 60_000);
  return () => {
    clearTimeout(first);
    clearInterval(interval);
  };
}
