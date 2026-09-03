"use client";

import { signOut } from "next-auth/react";

/**
 * Sign out without letting Auth.js pick an absolute redirect host.
 * Server-built callback URLs can point at 0.0.0.0 (dev bind address)
 * or a fixed AUTH_URL, which breaks LAN access and "doesn't load again".
 */
export async function signOutToLogin() {
  await signOut({ redirect: false });
  window.location.assign("/login");
}
