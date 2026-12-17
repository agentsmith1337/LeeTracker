import assert from "node:assert/strict";
import { createECDH, createPublicKey, randomBytes, verify } from "node:crypto";
import { beforeEach, describe, it } from "node:test";
import { createApp } from "../server/app.ts";
import { type Db, openDatabase } from "../server/db.ts";
import { localNow, sendDueReminders } from "../server/notifier.ts";
import {
  encryptPayload,
  isPushEndpoint,
  type PushMessage,
  type PushResult,
  type PushSubscriptionKeys,
  vapidAuthorization,
  vapidKeys,
} from "../server/push.ts";

describe("web push crypto", () => {
  it("matches the RFC 8291 example message exactly", () => {
    const body = encryptPayload(
      Buffer.from("When I grow up, I want to be a watermelon"),
      {
        p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
      },
      {
        salt: Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"),
        senderPrivateKey: Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"),
      },
    );
    assert.equal(
      body.toString("base64url"),
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  it("signs a VAPID token the public key verifies, and reuses the stored keys", () => {
    const db = openDatabase(":memory:");
    const keys = vapidKeys(db);
    assert.deepEqual(vapidKeys(db), keys);

    const header = vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", keys, Date.UTC(2030, 0, 1));
    const match = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
    assert.ok(match, header);
    const [, head, payload, signature, publicKey] = match;
    assert.equal(publicKey, keys.publicKey);
    assert.deepEqual(JSON.parse(Buffer.from(payload, "base64url").toString()), {
      aud: "https://fcm.googleapis.com",
      exp: Date.UTC(2030, 0, 1) / 1000 + 12 * 3600,
      sub: "mailto:leetrack@example.com",
    });

    const point = Buffer.from(publicKey, "base64url");
    const key = createPublicKey({
      key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") },
      format: "jwk",
    });
    const valid = verify(
      "sha256",
      Buffer.from(`${head}.${payload}`),
      { key, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"),
    );
    assert.ok(valid);
  });

  it("only accepts real push services as endpoints", () => {
    assert.ok(isPushEndpoint("https://fcm.googleapis.com/fcm/send/x"));
    assert.ok(isPushEndpoint("https://web.push.apple.com/abc"));
    assert.ok(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x"));
    assert.ok(!isPushEndpoint("http://fcm.googleapis.com/fcm/send/x"));
    assert.ok(!isPushEndpoint("https://evil.example/fcm.googleapis.com"));
    assert.ok(!isPushEndpoint("https://192.168.1.1/"));
  });
});

// ---- API + scheduler --------------------------------------------------------

function fakeDevice(endpoint = `https://fcm.googleapis.com/fcm/send/${randomBytes(6).toString("hex")}`) {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    endpoint,
    keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") },
  };
}

let db: Db;
let outbox: { endpoint: string; message: PushMessage }[];
let pushResult: PushResult;
const sender = async (subscription: PushSubscriptionKeys, message: PushMessage) => {
  outbox.push({ endpoint: subscription.endpoint, message });
  return pushResult;
};
let call: (method: string, path: string, body?: unknown) => Promise<{ status: number; data: any }>;

beforeEach(async () => {
  db = openDatabase(":memory:");
  outbox = [];
  pushResult = "sent";
  const app = createApp(db, { sendPush: sender });
  let cookie = "";
  call = async (method, path, body) => {
    const response = await app.request(`/api${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    return { status: response.status, data: await response.json() };
  };
  await call("POST", "/auth/signup", { email: "me@example.com", password: "secret123" });
});

describe("notifications API", () => {
  it("reports defaults and the public key before any device subscribes", async () => {
    const { data } = await call("GET", "/notifications");
    assert.equal(Buffer.from(data.publicKey, "base64url").length, 65);
    assert.equal(data.devices, 0);
    assert.deepEqual(data.settings, {
      timeZone: "UTC",
      daily: true,
      dailyTime: "09:00",
      contests: true,
      contestLeadMinutes: 30,
    });
  });

  it("subscribes a device, validates input, and sends a test", async () => {
    assert.equal((await call("POST", "/notifications/test")).status, 400);
    assert.equal(
      (await call("POST", "/notifications/subscribe", { subscription: fakeDevice("https://evil.example/x") })).status,
      400,
    );
    const broken = fakeDevice();
    broken.keys.auth = "short";
    assert.equal((await call("POST", "/notifications/subscribe", { subscription: broken })).status, 400);
    assert.equal(
      (await call("POST", "/notifications/subscribe", { subscription: fakeDevice(), timeZone: "Mars/Base" })).status,
      400,
    );

    const device = fakeDevice();
    const subscribed = await call("POST", "/notifications/subscribe", { subscription: device, timeZone: "Asia/Kolkata" });
    assert.equal(subscribed.status, 201);
    assert.equal(subscribed.data.devices, 1);
    assert.equal(subscribed.data.settings.timeZone, "Asia/Kolkata");

    // Re-subscribing the same device doesn't duplicate it.
    assert.equal((await call("POST", "/notifications/subscribe", { subscription: device })).data.devices, 1);

    const test = await call("POST", "/notifications/test");
    assert.deepEqual(test.data, { sent: 1, devices: 1 });
    assert.equal(outbox[0].endpoint, device.endpoint);

    const off = await call("POST", "/notifications/unsubscribe", { endpoint: device.endpoint });
    assert.equal(off.data.devices, 0);
  });

  it("updates settings and rejects bad values", async () => {
    const saved = await call("PATCH", "/notifications/settings", { dailyTime: "07:30", contestLeadMinutes: 60, daily: false });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.settings.dailyTime, "07:30");
    assert.equal(saved.data.settings.contestLeadMinutes, 60);
    assert.equal(saved.data.settings.daily, false);
    assert.equal((await call("PATCH", "/notifications/settings", { dailyTime: "25:00" })).status, 400);
    assert.equal((await call("PATCH", "/notifications/settings", { contestLeadMinutes: 7 })).status, 400);
  });

  it("forgets a device the push service reports as gone", async () => {
    await call("POST", "/notifications/subscribe", { subscription: fakeDevice() });
    pushResult = "gone";
    assert.deepEqual((await call("POST", "/notifications/test")).data, { sent: 0, devices: 1 });
    assert.equal((await call("GET", "/notifications")).data.devices, 0);
  });
});

describe("reminder scheduler", () => {
  beforeEach(async () => {
    await call("POST", "/notifications/subscribe", { subscription: fakeDevice(), timeZone: "Asia/Kolkata" });
  });

  it("converts to the user's local date and time", () => {
    assert.deepEqual(localNow(new Date("2030-01-01T20:00:00Z"), "Asia/Kolkata"), { date: "2030-01-02", time: "01:30" });
  });

  it("sends the daily summary once, at or after the chosen local time", async () => {
    await call("POST", "/revisions", { category: "RIDDLE", title: "Overdue one", revisionDate: "2030-01-01" });
    await call("POST", "/revisions", { category: "QUANT", title: "Today one", revisionDate: "2030-01-05" });
    await call("POST", "/revisions", { category: "QUANT", title: "Future", revisionDate: "2030-01-06" });

    // 08:59 IST on Jan 5 = 03:29 UTC: too early.
    await sendDueReminders(db, sender, new Date("2030-01-05T03:29:00Z"));
    assert.equal(outbox.length, 0);

    await sendDueReminders(db, sender, new Date("2030-01-05T03:30:00Z"));
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].message.title, "2 revisions due today");
    assert.equal(outbox[0].message.body, "Overdue one, Today one");

    await sendDueReminders(db, sender, new Date("2030-01-05T10:00:00Z"));
    assert.equal(outbox.length, 1, "only once per day");
  });

  it("lists the day's routines that aren't done yet", async () => {
    const hdl = await call("POST", "/routines", { name: "HDLBits" });
    await call("POST", "/routines", { name: "Kaggle daily" });
    await call("PUT", `/routines/${hdl.data.id}/days/2030-01-05`);

    await sendDueReminders(db, sender, new Date("2030-01-05T03:30:00Z"));
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].message.title, "1 routine to do");
    assert.equal(outbox[0].message.body, "Routines: Kaggle daily");

    await call("POST", "/revisions", { category: "QUANT", title: "Bayes", revisionDate: "2030-01-06" });
    await sendDueReminders(db, sender, new Date("2030-01-06T03:30:00Z"));
    assert.equal(outbox[1].message.title, "1 revision due today · 2 routines to do");
    assert.equal(outbox[1].message.body, "Bayes\nRoutines: HDLBits, Kaggle daily");
  });

  it("stays quiet when nothing is due or the reminder is off", async () => {
    await sendDueReminders(db, sender, new Date("2030-01-05T05:00:00Z"));
    assert.equal(outbox.length, 0);

    await call("POST", "/revisions", { category: "RIDDLE", title: "x", revisionDate: "2030-01-01" });
    await call("PATCH", "/notifications/settings", { daily: false });
    await sendDueReminders(db, sender, new Date("2030-01-06T05:00:00Z"));
    assert.equal(outbox.length, 0);
  });

  it("warns before a contest, once, and again if it is rescheduled", async () => {
    const contest = await call("POST", "/contests", {
      title: "Div 2",
      platform: "Codeforces",
      startsAt: "2030-01-05T14:35:00Z",
    });

    await sendDueReminders(db, sender, new Date("2030-01-05T13:59:00Z")); // 36 min before
    assert.equal(outbox.length, 0);

    await sendDueReminders(db, sender, new Date("2030-01-05T14:06:00Z")); // 29 min before
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].message.title, "Div 2 starts in 29 min");
    assert.equal(outbox[0].message.body, "Codeforces · Starts at 8:05 PM");
    assert.equal(outbox[0].message.url, "/contests");

    await sendDueReminders(db, sender, new Date("2030-01-05T14:20:00Z"));
    assert.equal(outbox.length, 1, "not twice");

    await call("PATCH", `/contests/${contest.data.id}`, { startsAt: "2030-01-05T14:45:00Z" });
    await sendDueReminders(db, sender, new Date("2030-01-05T14:21:00Z"));
    assert.equal(outbox.length, 2, "new start time, new reminder");

    await sendDueReminders(db, sender, new Date("2030-01-05T15:00:00Z"));
    assert.equal(outbox.length, 2, "nothing after it started");
  });
});
