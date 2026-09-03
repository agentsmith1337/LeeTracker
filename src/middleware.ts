import NextAuth from "next-auth";
import type { NextFetchEvent, NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";

const authMiddleware = NextAuth(authConfig).auth;

export default function middleware(req: NextRequest, event: NextFetchEvent) {
  const hostHeader = (req.headers.get("host") ?? "").split(",")[0].trim();
  const hostname = hostHeader.split(":")[0];
  const port = hostHeader.includes(":") ? hostHeader.split(":").pop() : "3000";

  // Next prints "Network: http://0.0.0.0:3000" when binding all interfaces.
  // Browsers cannot load 0.0.0.0 — redirect before Auth.js runs so it never
  // writes authjs.callback-url=http://0.0.0.0:3000 cookies.
  if (hostname === "0.0.0.0" || hostname === "[::]") {
    const target = new URL(
      req.nextUrl.pathname + req.nextUrl.search,
      `http://localhost:${port || "3000"}`,
    );
    return NextResponse.redirect(target);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (authMiddleware as any)(req, event);
}

export const config = {
  // Exclude all Next internals + public static files from auth.
  // (theme-init.js and /_next/* were being redirected to /login, which
  // broke the app shell — especially over LAN.)
  matcher: [
    "/((?!api|_next/|__nextjs|favicon.ico|theme-init\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|xml)$).*)",
  ],
};
