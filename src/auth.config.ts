import type { NextAuthConfig } from "next-auth";
import { getPublicOrigin, safeCallbackPath } from "@/lib/request-origin";

export const authConfig: NextAuthConfig = {
  // Required for LAN / multi-host access (localhost vs 192.168.x.x).
  trustHost: true,
  pages: {
    signIn: "/login",
  },
  providers: [],
  session: { strategy: "jwt" },
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user && token.id) {
        session.user.id = token.id as string;
      }
      return session;
    },
    redirect({ url, baseUrl }) {
      // Never send the browser to 0.0.0.0 even if baseUrl is wrong.
      const safeBase = baseUrl.includes("0.0.0.0")
        ? baseUrl.replace("0.0.0.0", "localhost")
        : baseUrl;

      if (url.startsWith("/")) {
        return `${safeBase}${url}`;
      }
      try {
        const target = new URL(url);
        if (target.hostname === "0.0.0.0") {
          target.hostname = "localhost";
          return target.toString();
        }
        if (target.origin === safeBase || target.origin === baseUrl) {
          return target.toString();
        }
      } catch {
        // ignore invalid absolute URLs
      }
      return safeBase;
    },
    authorized({ auth, request }) {
      const pathname = request.nextUrl.pathname;
      const isAuthPage =
        pathname.startsWith("/login") || pathname.startsWith("/signup");
      const isLoggedIn = Boolean(auth?.user);
      const origin = getPublicOrigin(request);

      if (isAuthPage) {
        if (isLoggedIn) {
          return Response.redirect(new URL("/", origin));
        }
        return true;
      }

      if (!isLoggedIn) {
        const loginUrl = new URL("/login", origin);
        // Relative callback only — never request.nextUrl.href (can be 0.0.0.0).
        const callback = safeCallbackPath(pathname + request.nextUrl.search);
        if (callback !== "/") {
          loginUrl.searchParams.set("callbackUrl", callback);
        }
        return Response.redirect(loginUrl);
      }

      return true;
    },
  },
};
