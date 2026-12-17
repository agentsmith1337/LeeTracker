import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createApp } from "../server/app.ts";
import { openDatabase } from "../server/db.ts";

type App = ReturnType<typeof createApp>;

/** Minimal client that carries the session cookie between requests. */
function client(app: App) {
  let cookie = "";
  return async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await app.request(`/api${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    // Response bodies vary per route; tests assert on their shape directly.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = (await response.json()) as any;
    return { status: response.status, data, setCookie };
  };
}

const fakePlaylist = async () => ({
  title: "Graphs",
  videos: [
    { videoId: "aaaaaaaaaaa", title: "BFS", position: 1 },
    { videoId: "bbbbbbbbbbb", title: "DFS", position: 2 },
  ],
});

let app: App;
let call: ReturnType<typeof client>;

beforeEach(async () => {
  app = createApp(openDatabase(":memory:"), { fetchPlaylist: fakePlaylist });
  call = client(app);
});

async function signUp(request = call, email = "me@example.com") {
  const result = await request("POST", "/auth/signup", { name: "Me", email, password: "secret123" });
  assert.equal(result.status, 201);
  return result;
}

describe("auth", () => {
  it("rejects anonymous requests", async () => {
    const result = await call("GET", "/revisions");
    assert.equal(result.status, 401);
  });

  it("signs up, sets an HttpOnly cookie, and reports the user", async () => {
    const { setCookie } = await signUp();
    assert.match(setCookie ?? "", /lt_session=.+HttpOnly/i);
    const me = await call("GET", "/auth/me");
    assert.equal(me.status, 200);
    assert.equal(me.data.email, "me@example.com");
  });

  it("refuses duplicate emails regardless of case", async () => {
    await signUp();
    const again = await client(app)("POST", "/auth/signup", { email: "ME@example.com", password: "secret123" });
    assert.equal(again.status, 409);
  });

  it("logs in with the right password only", async () => {
    await signUp();
    const fresh = client(app);
    assert.equal((await fresh("POST", "/auth/login", { email: "me@example.com", password: "nope" })).status, 401);
    assert.equal((await fresh("POST", "/auth/login", { email: "Me@Example.com", password: "secret123" })).status, 200);
    assert.equal((await fresh("GET", "/revisions")).status, 200);
  });

  it("logout invalidates the session", async () => {
    await signUp();
    await call("POST", "/auth/logout");
    assert.equal((await call("GET", "/revisions")).status, 401);
  });

  it("blocks cross-site writes", async () => {
    await signUp();
    const result = await call(
      "POST",
      "/revisions",
      { category: "RIDDLE", title: "x", revisionDate: "2030-01-01" },
      { Origin: "https://evil.example", Host: "localhost:3000" },
    );
    assert.equal(result.status, 403);
  });
});

describe("revisions", () => {
  beforeEach(() => signUp());

  it("creates a coding revision and derives title + platform from the URL", async () => {
    const created = await call("POST", "/revisions", {
      category: "CODING",
      url: "https://leetcode.com/problems/two-sum/",
      revisionDate: "2030-01-15",
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.title, "Two Sum");
    assert.equal(created.data.platform, "leetcode");
  });

  it("validates input", async () => {
    const noUrl = await call("POST", "/revisions", { category: "CODING", revisionDate: "2030-01-15" });
    assert.equal(noUrl.status, 400);
    const badDate = await call("POST", "/revisions", { category: "RIDDLE", title: "x", revisionDate: "2030-02-31" });
    assert.equal(badDate.status, 400);
    const badCategory = await call("POST", "/revisions", { category: "GATE", title: "x", revisionDate: "2030-01-01" });
    assert.equal(badCategory.status, 400);
  });

  it("lists in date order, reschedules, and deletes", async () => {
    const later = await call("POST", "/revisions", { category: "QUANT", title: "Later", revisionDate: "2030-03-01" });
    await call("POST", "/revisions", { category: "RIDDLE", title: "Sooner", revisionDate: "2030-01-01" });

    let list = await call("GET", "/revisions");
    assert.deepEqual(list.data.map((item: { title: string }) => item.title), ["Sooner", "Later"]);

    const patched = await call("PATCH", `/revisions/${later.data.id}`, { revisionDate: "2029-12-01" });
    assert.equal(patched.data.revisionDate, "2029-12-01");

    list = await call("GET", "/revisions");
    assert.equal(list.data[0].title, "Later");

    assert.equal((await call("DELETE", `/revisions/${later.data.id}`)).status, 200);
    assert.equal((await call("GET", "/revisions")).data.length, 1);
  });

  it("keeps users' data separate", async () => {
    const mine = await call("POST", "/revisions", { category: "RIDDLE", title: "Mine", revisionDate: "2030-01-01" });
    const other = client(app);
    await signUp(other, "other@example.com");
    assert.equal((await other("GET", "/revisions")).data.length, 0);
    assert.equal((await other("DELETE", `/revisions/${mine.data.id}`)).status, 404);
  });
});

describe("routines", () => {
  beforeEach(() => signUp());

  it("creates routines and records the days they were done", async () => {
    const created = await call("POST", "/routines", { name: "HDLBits", url: "https://hdlbits.01xz.net" });
    assert.equal(created.status, 201);
    assert.deepEqual(created.data.doneDates, []);
    await call("POST", "/routines", { name: "Kaggle daily" });

    const id = created.data.id;
    assert.equal((await call("PUT", `/routines/${id}/days/2030-01-02`)).status, 200);
    assert.equal((await call("PUT", `/routines/${id}/days/2030-01-01`)).status, 200);
    assert.equal((await call("PUT", `/routines/${id}/days/2030-01-01`)).status, 200, "ticking twice is fine");
    assert.equal((await call("PUT", `/routines/${id}/days/2030-02-30`)).status, 400);

    let list = await call("GET", "/routines");
    assert.deepEqual(list.data.map((item: { name: string }) => item.name), ["HDLBits", "Kaggle daily"]);
    assert.deepEqual(list.data[0].doneDates, ["2030-01-01", "2030-01-02"]);
    assert.deepEqual(list.data[1].doneDates, []);

    await call("DELETE", `/routines/${id}/days/2030-01-02`);
    const renamed = await call("PATCH", `/routines/${id}`, { name: "HDLBits problems" });
    assert.equal(renamed.data.name, "HDLBits problems");
    assert.deepEqual(renamed.data.doneDates, ["2030-01-01"]);

    assert.equal((await call("POST", "/routines", { name: " " })).status, 400);

    const other = client(app);
    await signUp(other, "other@example.com");
    assert.equal((await other("GET", "/routines")).data.length, 0);
    assert.equal((await other("PUT", `/routines/${id}/days/2030-01-03`)).status, 404);

    assert.equal((await call("DELETE", `/routines/${id}`)).status, 200);
    list = await call("GET", "/routines");
    assert.equal(list.data.length, 1);
  });
});

describe("revision activity", () => {
  beforeEach(() => signUp());

  it("logs a revision as done only when marked completed", async () => {
    const one = await call("POST", "/revisions", { category: "RIDDLE", title: "a", revisionDate: "2030-01-01" });
    const two = await call("POST", "/revisions", { category: "QUANT", title: "b", revisionDate: "2030-01-01" });

    // Just moving a date doesn't count.
    await call("PATCH", `/revisions/${one.data.id}`, { revisionDate: "2030-01-03" });
    assert.deepEqual((await call("GET", "/revisions/activity")).data, []);

    await call("PATCH", `/revisions/${one.data.id}`, { revisionDate: "2030-02-01", completedOn: "2030-01-03" });
    await call("PATCH", `/revisions/${two.data.id}`, { revisionDate: "2030-02-01", completedOn: "2030-01-03" });
    await call("PATCH", `/revisions/${two.data.id}`, { revisionDate: "2030-03-01", completedOn: "2030-01-03" });
    assert.deepEqual((await call("GET", "/revisions/activity")).data, [{ date: "2030-01-03", count: 2 }]);

    assert.equal(
      (await call("PATCH", `/revisions/${one.data.id}`, { revisionDate: "2030-02-01", completedOn: "yesterday" })).status,
      400,
    );

    // Undo takes the tick back and restores the date.
    const undone = await call("PATCH", `/revisions/${two.data.id}`, { revisionDate: "2030-01-01", uncompletedOn: "2030-01-03" });
    assert.equal(undone.data.revisionDate, "2030-01-01");
    assert.deepEqual((await call("GET", "/revisions/activity")).data, [{ date: "2030-01-03", count: 1 }]);
    await call("PATCH", `/revisions/${two.data.id}`, { revisionDate: "2030-02-01", completedOn: "2030-01-03" });

    // History stays when the revision is deleted.
    await call("DELETE", `/revisions/${one.data.id}`);
    assert.deepEqual((await call("GET", "/revisions/activity")).data, [{ date: "2030-01-03", count: 2 }]);
  });
});

describe("contests", () => {
  beforeEach(() => signUp());

  it("creates, updates, and deletes", async () => {
    const created = await call("POST", "/contests", {
      title: "Div 2",
      platform: "Codeforces",
      startsAt: "2030-01-01T14:35:00.000Z",
    });
    assert.equal(created.status, 201);

    const updated = await call("PATCH", `/contests/${created.data.id}`, { notes: "virtual" });
    assert.equal(updated.data.notes, "virtual");
    assert.equal(updated.data.title, "Div 2");

    assert.equal((await call("POST", "/contests", { title: "x", startsAt: "soon" })).status, 400);
    assert.equal((await call("DELETE", `/contests/${created.data.id}`)).status, 200);
  });

  it("stores quizzes and mocks with source, subject and paper", async () => {
    const mock = await call("POST", "/contests", {
      kind: "mock",
      title: "GO weekly quiz",
      platform: "GATE Overflow",
      subject: "Operating Systems",
      paper: "CSE",
      startsAt: "2030-01-01T14:30:00.000Z",
    });
    assert.equal(mock.status, 201);
    assert.equal(mock.data.kind, "mock");
    assert.equal(mock.data.subject, "Operating Systems");
    assert.equal(mock.data.paper, "CSE");

    const moved = await call("PATCH", `/contests/${mock.data.id}`, { paper: "DA", subject: "Machine Learning" });
    assert.equal(moved.data.paper, "DA");
    assert.equal(moved.data.platform, "GATE Overflow");

    const listed = await call("GET", "/contests");
    assert.equal(listed.data[0].kind, "mock");

    // A coding contest defaults its kind and drops mock-only fields.
    const contest = await call("POST", "/contests", {
      title: "Div 2",
      subject: "ignored",
      paper: "CSE",
      startsAt: "2030-01-02T14:35:00.000Z",
    });
    assert.equal(contest.data.kind, "contest");
    assert.equal(contest.data.subject, null);
    assert.equal(contest.data.paper, null);

    const base = { kind: "mock", title: "x", startsAt: "2030-01-01T00:00:00Z" };
    assert.equal((await call("POST", "/contests", { ...base, platform: "Codeforces" })).status, 400);
    assert.equal((await call("POST", "/contests", { ...base, paper: "ECE" })).status, 400);
    assert.equal((await call("POST", "/contests", { ...base, kind: "exam" })).status, 400);
  });
});

describe("lectures", () => {
  beforeEach(() => signUp());

  it("imports, marks watched, reorders, and deletes playlists", async () => {
    const bad = await call("POST", "/lectures/import", { url: "https://youtube.com/watch?v=x" });
    assert.equal(bad.status, 400);

    const first = await call("POST", "/lectures/import", { url: "https://www.youtube.com/playlist?list=PL1" });
    assert.equal(first.status, 201);
    assert.equal(first.data.videos.length, 2);
    const second = await call("POST", "/lectures/import", { url: "https://www.youtube.com/playlist?list=PL2" });

    // Newest import goes on top.
    let list = await call("GET", "/lectures");
    assert.deepEqual(list.data.map((p: { id: string }) => p.id), [second.data.id, first.data.id]);

    const video = first.data.videos[0];
    const watched = await call("PATCH", `/lectures/videos/${video.id}`, { watched: true });
    assert.equal(watched.data.watched, true);

    await call("PATCH", "/lectures/reorder", { orderedIds: [first.data.id, second.data.id] });
    list = await call("GET", "/lectures");
    assert.equal(list.data[0].id, first.data.id);
    assert.equal(list.data[0].videos[0].watched, true);

    const invalid = await call("PATCH", "/lectures/reorder", { orderedIds: [first.data.id, first.data.id] });
    assert.equal(invalid.status, 400);

    assert.equal((await call("DELETE", `/lectures/${second.data.id}`)).status, 200);
    assert.equal((await call("GET", "/lectures")).data.length, 1);
  });
});
