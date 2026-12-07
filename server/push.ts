// Web Push (RFC 8030) with VAPID (RFC 8292) and aes128gcm payload
// encryption (RFC 8291), using only node:crypto.
//
// How a notification reaches the phone: this server encrypts the message and
// POSTs it to the browser's push service (Google's for Chrome on Android),
// which wakes the phone and hands it to our service worker (public/sw.js).
// The app does not need to be open.

import {
  createECDH,
  createPrivateKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign,
  createCipheriv,
  type JsonWebKey,
} from "node:crypto";
import type { Db } from "./db.ts";

export interface PushSubscriptionKeys {
  endpoint: string;
  p256dh: string; // base64url, the browser's P-256 public key
  auth: string; // base64url, 16-byte auth secret
}

export interface PushMessage {
  title: string;
  body?: string;
  /** Where tapping the notification goes: an app path or an external link. */
  url?: string;
  /** Notifications with the same tag replace each other. */
  tag?: string;
}

export type PushResult = "sent" | "gone" | "failed";
export type PushSender = (subscription: PushSubscriptionKeys, message: PushMessage) => Promise<PushResult>;

interface VapidKeys {
  publicKey: string; // base64url, 65-byte uncompressed point (what browsers want)
  privateJwk: JsonWebKey;
}

// Who push services can contact about this sender. Any mailto: or https: URL works.
const VAPID_SUBJECT = process.env.PUSH_CONTACT ?? "mailto:leetrack@example.com";

/**
 * Push services LeeTrack will deliver to. Only these hosts are accepted for a
 * subscription, so the server can't be pointed at arbitrary URLs.
 */
const PUSH_HOSTS = [
  "fcm.googleapis.com", // Chrome, Edge on Android, Samsung Internet, Brave, Opera
  "push.services.mozilla.com", // Firefox
  "push.apple.com", // Safari / iOS home-screen apps
  "notify.windows.com", // Edge on Windows
];

export function isPushEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      PUSH_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))
    );
  } catch {
    return false;
  }
}

/** Loads the server's VAPID key pair, generating and storing it on first use. */
export function vapidKeys(db: Db): VapidKeys {
  const row = db.prepare("SELECT value FROM app_settings WHERE key = 'vapid'").get() as
    | { value: string }
    | undefined;
  if (row) return JSON.parse(row.value) as VapidKeys;

  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const privateJwk = privateKey.export({ format: "jwk" });
  const keys: VapidKeys = { publicKey: publicKeyFromJwk(privateJwk), privateJwk };
  db.prepare("INSERT INTO app_settings (key, value) VALUES ('vapid', ?)").run(JSON.stringify(keys));
  return keys;
}

function publicKeyFromJwk(jwk: JsonWebKey): string {
  const point = Buffer.concat([
    Buffer.from([0x04]),
    Buffer.from(jwk.x!, "base64url"),
    Buffer.from(jwk.y!, "base64url"),
  ]);
  return point.toString("base64url");
}

/** Signed JWT proving this server owns the key the subscription was made with. */
export function vapidAuthorization(endpoint: string, keys: VapidKeys, now = Date.now()): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ typ: "JWT", alg: "ES256" })}.${encode({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 60 * 60,
    sub: VAPID_SUBJECT,
  })}`;
  const signature = sign("sha256", Buffer.from(unsigned), {
    key: createPrivateKey({ key: keys.privateJwk, format: "jwk" }),
    dsaEncoding: "ieee-p1363",
  });
  return `vapid t=${unsigned}.${signature.toString("base64url")}, k=${keys.publicKey}`;
}

/**
 * Encrypts a payload for one subscription (RFC 8291, single record).
 * `salt` and `senderPrivateKey` are only passed by tests (RFC test vector).
 */
export function encryptPayload(
  plaintext: Buffer,
  subscription: Pick<PushSubscriptionKeys, "p256dh" | "auth">,
  { salt = randomBytes(16), senderPrivateKey }: { salt?: Buffer; senderPrivateKey?: Buffer } = {},
): Buffer {
  const receiverPublic = Buffer.from(subscription.p256dh, "base64url");
  const authSecret = Buffer.from(subscription.auth, "base64url");

  const sender = createECDH("prime256v1");
  if (senderPrivateKey) sender.setPrivateKey(senderPrivateKey);
  else sender.generateKeys();
  const senderPublic = sender.getPublicKey();
  const sharedSecret = sender.computeSecret(receiverPublic);

  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), receiverPublic, senderPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", sharedSecret, authSecret, keyInfo, 32));
  const contentKey = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));

  const cipher = createCipheriv("aes-128-gcm", contentKey, nonce);
  // 0x02 marks the last (and only) record; no padding.
  const encrypted = Buffer.concat([cipher.update(Buffer.concat([plaintext, Buffer.from([2])])), cipher.final()]);

  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16); // record size
  header.writeUInt8(senderPublic.length, 20);
  return Buffer.concat([header, senderPublic, encrypted, cipher.getAuthTag()]);
}

/** Creates the function that delivers a message to one subscribed device. */
export function createPushSender(db: Db): PushSender {
  const keys = vapidKeys(db);

  return async (subscription, message) => {
    try {
      const response = await fetch(subscription.endpoint, {
        method: "POST",
        headers: {
          Authorization: vapidAuthorization(subscription.endpoint, keys),
          "Content-Encoding": "aes128gcm",
          "Content-Type": "application/octet-stream",
          // Drop the message if the phone is unreachable for a day; it would be stale.
          TTL: "86400",
          Urgency: "high",
        },
        body: new Uint8Array(encryptPayload(Buffer.from(JSON.stringify(message)), subscription)),
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) return "sent";
      // 404/410: the browser dropped this subscription (app uninstalled, permission revoked…).
      if (response.status === 404 || response.status === 410) return "gone";
      console.warn(`Push failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
      return "failed";
    } catch (error) {
      console.warn(`Push failed: ${error instanceof Error ? error.message : error}`);
      return "failed";
    }
  };
}
