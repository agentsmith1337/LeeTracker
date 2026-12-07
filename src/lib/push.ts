// Turning reminder notifications on/off for this device, and the user's
// reminder settings (shared by all their devices, stored on the server).

import { useEffect, useSyncExternalStore } from "react";
import type { NotificationSettings, NotificationState } from "../../shared/types.ts";
import { api, errorMessage } from "./api.ts";
import { showError, showToast } from "./toast.ts";

/** Whether this browser can receive pushes, and if not, why. */
export type PushSupport = "ok" | "insecure" | "ios-install" | "unsupported";

export function pushSupport(): PushSupport {
  if (!window.isSecureContext) return "insecure";
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) return "ok";
  // iPhone/iPad Safari only offers push to apps added to the Home Screen.
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios ? "ios-install" : "unsupported";
}

interface PushStore {
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  server: NotificationState | null;
  /** This device: subscribed, not subscribed, or permission blocked in browser settings. */
  device: "on" | "off" | "blocked";
  busy: boolean;
}

const initial: PushStore = { status: "idle", error: null, server: null, device: "off", busy: false };
let state = initial;
const listeners = new Set<() => void>();

function set(next: Partial<PushStore>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

function timeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function sameKey(subscription: PushSubscription, publicKey: string) {
  const current = subscription.options.applicationServerKey;
  if (!current) return false;
  const a = new Uint8Array(current);
  const b = keyBytes(publicKey);
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function registration(): Promise<ServiceWorkerRegistration> {
  return withTimeout(
    navigator.serviceWorker.ready,
    10_000,
    "The app's background worker didn't start. Reload and try again.",
  );
}

async function currentSubscription() {
  return (await registration()).pushManager.getSubscription();
}

function saveSubscription(subscription: PushSubscription) {
  return api<NotificationState>("/notifications/subscribe", {
    method: "POST",
    body: { subscription: subscription.toJSON(), timeZone: timeZone() },
  });
}

export async function loadPush() {
  set({ status: state.server ? "ready" : "loading", error: null });
  try {
    let server = await api<NotificationState>("/notifications");
    let device: PushStore["device"] = "off";

    if (pushSupport() === "ok") {
      if (Notification.permission === "denied") {
        device = "blocked";
      } else if (Notification.permission === "granted") {
        const subscription = await currentSubscription();
        if (subscription && sameKey(subscription, server.publicKey)) {
          // Re-register every visit: keeps the server's copy and time zone current.
          server = await saveSubscription(subscription);
          device = "on";
        } else if (subscription) {
          // Made with an older server key (e.g. the database was reset): start over.
          await subscription.unsubscribe();
        }
      }
    }

    set({ status: "ready", server, device });
  } catch (error) {
    set({ status: "error", error: errorMessage(error) });
  }
}

export async function enableThisDevice() {
  if (!state.server) return;
  set({ busy: true });
  try {
    const permission = await Notification.requestPermission();
    if (permission === "denied") {
      set({ device: "blocked" });
      return;
    }
    if (permission !== "granted") return; // dismissed the prompt

    const reg = await registration();
    // The browser registers with its push service (Google's, for Chrome) here.
    const subscription = await withTimeout(
      reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(state.server.publicKey) }),
      45_000,
      "Couldn't reach the browser's push service. Check this device's internet connection and try again.",
    );
    set({ server: await saveSubscription(subscription), device: "on" });
    showToast("Notifications are on for this device.");
  } catch (error) {
    showError(errorMessage(error));
  } finally {
    set({ busy: false });
  }
}

export async function disableThisDevice({ quiet = false } = {}) {
  if (pushSupport() !== "ok") return;
  if (!quiet) set({ busy: true });
  try {
    const subscription = await currentSubscription();
    if (subscription) {
      const server = await api<NotificationState>("/notifications/unsubscribe", {
        method: "POST",
        body: { endpoint: subscription.endpoint },
      });
      await subscription.unsubscribe();
      if (!quiet) set({ server });
    }
    if (!quiet) set({ device: "off" });
  } catch (error) {
    if (!quiet) showError(errorMessage(error));
  } finally {
    if (!quiet) set({ busy: false });
  }
}

/** Signing out: stop this device getting the account's reminders. Never blocks sign-out. */
export async function forgetThisDevice() {
  if (pushSupport() !== "ok" || Notification.permission !== "granted") return;
  await Promise.race([disableThisDevice({ quiet: true }), new Promise((resolve) => setTimeout(resolve, 3000))]);
}

export async function updateSettings(patch: Partial<NotificationSettings>) {
  const previous = state.server;
  if (!previous) return;
  set({ server: { ...previous, settings: { ...previous.settings, ...patch } } });
  try {
    set({ server: await api<NotificationState>("/notifications/settings", { method: "PATCH", body: patch }) });
  } catch (error) {
    set({ server: previous });
    showError(errorMessage(error));
  }
}

export async function sendTestNotification() {
  set({ busy: true });
  try {
    const { sent, devices } = await api<{ sent: number; devices: number }>("/notifications/test", { method: "POST" });
    if (sent === 0) {
      showError("The push service didn't accept it. Is this PC online?");
    } else {
      showToast(devices === 1 ? "Test sent. It should arrive in a few seconds." : `Test sent to ${sent} of ${devices} devices.`);
    }
    // A device the push service rejected has been removed; refresh the count.
    void loadPush();
  } catch (error) {
    showError(errorMessage(error));
  } finally {
    set({ busy: false });
  }
}

export function resetPush() {
  set(initial);
}

const subscribe = (callback: () => void) => {
  listeners.add(callback);
  return () => listeners.delete(callback);
};

export function usePush(): PushStore {
  const current = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    if (state.status === "idle") void loadPush();
  }, []);
  return current;
}
