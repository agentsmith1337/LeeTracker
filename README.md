# LeeTrack

A personal study tracker:

- **Revisions**: spaced repetition for coding problems, riddles and quant. Paste a problem URL and LeeTrack names it and detects the platform (LeetCode, Codeforces, GFG, AtCoder, CodeChef, CSES, Code 360, InterviewBit, HackerRank). When something is due, one tap pushes it out 1 week, 1 month or 3 months.
- **Contests & Mocks**: coding rounds you plan to sit, plus GATE quizzes and mock tests (GATE, GATE Overflow, Made Easy, NPTEL; any subject; GATE CSE or DA), with live countdowns.
- **Routines**: daily habits (HDLBits, a TryHackMe lab, Kaggle...) ticked off on the Today page, with streaks and a month-by-month count.
- **Progress**: yearly heatmaps, one for routines (all together or one at a time) and one for revisions you've completed.
- **Lectures**: import a YouTube playlist and tick videos off in order, with progress and an "Up next" shortcut.
- **Notifications**: a daily summary of revisions that are due and routines still to do, and a heads-up before each contest or mock, on your phone even when the app is closed.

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

### Turn on notifications

1. Get the app onto a secure address first (one of the two options above). Phones only allow notifications from HTTPS, `localhost`, or an address you allowed with the Chrome setting.
2. Open LeeTrack, go to **More → Notifications**, tap **Turn on for this device** and allow the prompt.
3. Choose when you want the daily summary (default 9:00) and how long before a contest to be warned (default 30 min). Tap **Send a test** to check it works.

Good to know:

- Reminders are sent by the LeeTrack server, so they only go out **while it's running** on your PC. If the PC was off at 9:00, the daily summary arrives when the server starts.
- They travel through the browser's push service (Google's, for Chrome on Android), so the PC and phone both need internet access. Nothing to sign up for; the server creates its own keys on first run.
- Each device is turned on separately. Signing out turns notifications off on that device.
- On iPhone, add LeeTrack to the Home Screen first and turn notifications on from there (iOS 16.4+).

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` then `npm start` | Production build, served by the same one-process server |
| `npm test` | API and logic tests (in-memory database) |
| `npm run typecheck` | TypeScript check |

Optional settings (`PORT`, `HOST`, `DATABASE_FILE`) go in `.env`; see `.env.example`.

**Backups:** stop the server and copy `data/leetrack.db`. That one file is all your data.

## How it's built

```
server/   Hono API on Node's built-in http + node:sqlite (no ORM, no codegen)
  main.ts   one server: /api/* → API; everything else → Vite (dev) or dist/ (prod)
  app.ts    routes + validation        db.ts    schema + migrations (PRAGMA user_version)
  auth.ts   bcrypt passwords, HttpOnly session cookie, same-origin check
  push.ts   Web Push (VAPID + RFC 8291 encryption) on node:crypto, no library
  notifier.ts  once-a-minute check that sends due revision / contest reminders
src/      React UI (Vite). No CSS framework: one stylesheet with light/dark tokens
shared/   types, date maths and URL parsing used by both sides
public/   PWA manifest, service worker (offline shell + notifications), icons
```

The server runs TypeScript directly through Node's built-in type stripping, so there is no compile step for the backend.
