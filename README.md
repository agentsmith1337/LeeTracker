# LeeTrack

A personal study tracker:

- **Revisions**: spaced repetition for coding problems, riddles and quant. Paste a problem URL and LeeTrack names it and detects the platform (LeetCode, Codeforces, GFG, AtCoder, CodeChef, CSES, Code 360, InterviewBit, HackerRank). When something is due, one tap pushes it out 1 week, 1 month or 3 months.
- **Contests**: rounds you plan to sit, with live countdowns.
- **Lectures**: import a YouTube playlist and tick videos off in order, with progress and an "Up next" shortcut.

It runs as one small Node server that you can open from your laptop and install on your phone.

## Quick start

You need **Node.js 22.18 or newer** (`node -v`). Nothing else: no database server, no Docker, no Android SDK.

```bash
npm install
npm run dev
```

The server prints its addresses:

```
  LeeTrack (dev) is running

  Local:    http://localhost:3000
  Network:  http://192.168.1.5:3000   ← open this on your phone
```

Open it, create an account, and you're done. Your data is stored in `data/leetrack.db`, which is created automatically.

## Use it on your phone

1. Keep the PC and phone on the same Wi-Fi and start the server (`npm start` after a build, or `npm run dev`).
2. On the phone, open the **Network** address the server printed.
3. If the page doesn't load, the PC's firewall is blocking it. On Windows, allow **Node.js** on **Private networks** (Windows usually asks the first time you run the server).

### Install it as an app

LeeTrack is an installable web app (PWA): it gets its own icon, opens full-screen, and has no browser bar.

- **Over HTTPS or on `localhost`:** in Chrome, open the **⋮** menu and choose **Install app** (or use the **Install LeeTrack** button on the *More* tab). On iPhone, use Safari's **Share → Add to Home Screen**.
- **Over plain `http://192.168.x.x` on your home Wi-Fi:** Chrome only installs apps from secure origins. Pick one of:
  - **One-time Chrome setting (simplest):** on the phone, open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, enter your server address (for example `http://192.168.1.5:3000`), set the flag to **Enabled**, then tap **Relaunch**. *Install app* now works.
  - **Tailscale (also works away from home):** install [Tailscale](https://tailscale.com) on the PC and phone, then run `tailscale serve --bg 3000` on the PC. Open the `https://<your-pc>.<tailnet>.ts.net` address it prints on the phone and install from there.

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` then `npm start` | Production build, served by the same one-process server |
| `npm test` | API and logic tests (in-memory database) |
| `npm run typecheck` | TypeScript check |

Optional settings (`PORT`, `HOST`, `DATABASE_FILE`) go in `.env`; see `.env.example`.

**Backups:** stop the server and copy `data/leetrack.db`. That one file is all your data.

## Upgrading from v1 (Next.js + Postgres)

Your old data can be copied across once. With the old Postgres running:

```bash
npm run import:postgres          # uses DATABASE_URL from your existing .env
# or
npm run import:postgres -- postgresql://user:pass@localhost:5432/leetrack
```

Accounts, passwords, revisions, contests and lecture progress all carry over. The script refuses to run if `data/leetrack.db` already has users, so it can't create duplicates. After that you can uninstall Postgres.

## How it's built

```
server/   Hono API on Node's built-in http + node:sqlite (no ORM, no codegen)
  main.ts   one server: /api/* → API; everything else → Vite (dev) or dist/ (prod)
  app.ts    routes + validation        db.ts    schema + migrations (PRAGMA user_version)
  auth.ts   bcrypt passwords, HttpOnly session cookie, same-origin check
src/      React UI (Vite). No CSS framework: one stylesheet with light/dark tokens
shared/   types, date maths and URL parsing used by both sides
public/   PWA manifest, service worker, icons
```

The server runs TypeScript directly through Node's built-in type stripping, so there is no compile step for the backend.
