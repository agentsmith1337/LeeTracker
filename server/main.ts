import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getRequestListener } from "@hono/node-server";
import { createApp } from "./app.ts";
import { pruneExpiredSessions } from "./auth.ts";
import { openDatabase } from "./db.ts";
import { startNotifier } from "./notifier.ts";
import { createPushSender } from "./push.ts";

type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => void;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEV = process.argv.includes("--dev");
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const DB_FILE = process.env.DATABASE_FILE ?? path.join(ROOT, "data", "leetrack.db");

const db = openDatabase(DB_FILE);
pruneExpiredSessions(db);

const sendPush = createPushSender(db);
const api = getRequestListener(createApp(db, { sendPush }).fetch);
const stopNotifier = startNotifier(db, sendPush);
let frontend: Handler = () => {};

const server = http.createServer((req, res) => {
  if (req.url?.startsWith("/api/") || req.url === "/api") {
    void api(req, res);
  } else {
    frontend(req, res);
  }
});

if (DEV) {
  const { createServer } = await import("vite");
  const vite = await createServer({
    root: ROOT,
    appType: "spa",
    // Import vite.config.ts directly. The default loader writes a temp file,
    // which `node --watch` sees as a change and restarts the server in a loop.
    configLoader: "native",
    // Share our HTTP server so hot reload works over the LAN on the same port.
    server: { middlewareMode: true, hmr: { server } },
  });
  frontend = vite.middlewares;
} else {
  frontend = staticFiles(path.join(ROOT, "dist"));
}

server.listen(PORT, HOST, () => {
  const lines = [`  Local:    http://localhost:${PORT}`];
  if (HOST === "0.0.0.0" || HOST === "::") {
    for (const ip of lanAddresses()) lines.push(`  Network:  http://${ip}:${PORT}   ← open this on your phone`);
  }
  console.log(`\n  LeeTrack${DEV ? " (dev)" : ""} is running\n\n${lines.join("\n")}`);
  console.log(`  Database: ${path.relative(process.cwd(), DB_FILE) || DB_FILE}\n`);
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`\n  Port ${PORT} is already in use. Stop the other server or run with PORT=3001.\n`);
    process.exit(1);
  }
  throw error;
});

function shutdown() {
  stopNotifier();
  server.close();
  db.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

// ---------------------------------------------------------------------------

// Adapters a phone on your Wi-Fi can never reach (VMs, containers, WSL).
const VIRTUAL_ADAPTER = /vethernet|virtualbox|vmware|vbox|docker|wsl|hyper-v|^br-|^veth|^utun|^awdl/i;

function lanAddresses(): string[] {
  const ips: string[] = [];
  for (const [name, faces] of Object.entries(networkInterfaces())) {
    if (VIRTUAL_ADAPTER.test(name)) continue;
    for (const face of faces ?? []) {
      // 192.168.56.x is VirtualBox's host-only network, whatever the adapter is called.
      if (face.family === "IPv4" && !face.internal && !face.address.startsWith("192.168.56.")) {
        ips.push(face.address);
      }
    }
  }
  return ips;
}

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};

/** Serves the built client and falls back to index.html for app routes. */
function staticFiles(dir: string): Handler {
  const indexFile = path.join(dir, "index.html");
  if (!existsSync(indexFile)) {
    console.error("\n  No build found. Run `npm run build` first (or use `npm run dev`).\n");
    process.exit(1);
  }

  return (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    let file = path.join(dir, path.normalize(pathname));
    if (file !== dir && !file.startsWith(dir + path.sep)) {
      res.writeHead(403).end();
      return;
    }

    const isFile = existsSync(file) && statSync(file).isFile();
    if (!isFile) {
      // Unknown asset → 404; anything else is a client-side route.
      if (path.extname(pathname)) {
        res.writeHead(404).end("Not found");
        return;
      }
      file = indexFile;
    }

    const immutable = pathname.startsWith("/assets/");
    res.writeHead(200, {
      "Content-Type": CONTENT_TYPES[path.extname(file)] ?? "application/octet-stream",
      "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    createReadStream(file).pipe(res);
  };
}
