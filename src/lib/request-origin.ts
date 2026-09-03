/**
 * Resolve a browser-usable origin from a request.
 * Next dev binds to 0.0.0.0 and may report that as the host; browsers cannot
 * load http://0.0.0.0 — map it to localhost so redirects stay reachable.
 */
export function getPublicOrigin(request: {
  headers: Headers;
  nextUrl: URL;
}): string {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const hostHeader = request.headers.get("host");
  const host = (forwardedHost ?? hostHeader ?? request.nextUrl.host).split(",")[0].trim();

  const [hostname, port] = host.includes(":")
    ? (() => {
        const idx = host.lastIndexOf(":");
        return [host.slice(0, idx), host.slice(idx + 1)] as const;
      })()
    : [host, request.nextUrl.port || "3000"];

  const safeHost =
    !hostname || hostname === "0.0.0.0" || hostname === "[::]"
      ? `localhost${port ? `:${port}` : ""}`
      : host;

  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    request.nextUrl.protocol.replace(":", "") ||
    "http";

  return `${proto}://${safeHost}`;
}

/** Only allow same-app relative paths (blocks open redirects and 0.0.0.0 URLs). */
export function safeCallbackPath(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  if (value.includes("://")) return "/";
  return value;
}
