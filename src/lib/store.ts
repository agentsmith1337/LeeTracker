import { useEffect, useSyncExternalStore } from "react";
import { formatDisplayDate, todayString } from "../../shared/dates.ts";
import type {
  ActivityDay,
  Contest,
  ContestInput,
  LecturePlaylist,
  Revision,
  RevisionInput,
  Routine,
  RoutineInput,
} from "../../shared/types.ts";
import { api, errorMessage } from "./api.ts";
import { resetPush } from "./push.ts";
import { showError, showToast } from "./toast.ts";

// ---- generic resource -----------------------------------------------------

interface ResourceState<T> {
  data: T[];
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
}

function createResource<T>(path: string, sort?: (a: T, b: T) => number) {
  const initial: ResourceState<T> = { data: [], status: "idle", error: null };
  let state = initial;
  const listeners = new Set<() => void>();

  const setState = (next: Partial<ResourceState<T>>) => {
    state = { ...state, ...next };
    if (sort && next.data) state.data = [...state.data].sort(sort);
    for (const listener of listeners) listener();
  };

  const load = async () => {
    setState({ status: state.status === "ready" ? "ready" : "loading", error: null });
    try {
      setState({ data: await api<T[]>(path), status: "ready" });
    } catch (error) {
      setState({ status: "error", error: errorMessage(error) });
    }
  };

  const subscribe = (callback: () => void) => {
    listeners.add(callback);
    return () => listeners.delete(callback);
  };

  return {
    get: () => state,
    load,
    reset: () => setState(initial),
    setData: (update: (data: T[]) => T[]) => setState({ data: update(state.data) }),
    use(): ResourceState<T> & { reload: () => Promise<void> } {
      const current = useSyncExternalStore(subscribe, () => state);
      useEffect(() => {
        if (state.status === "idle") void load();
      }, []);
      return { ...current, reload: load };
    },
  };
}

type Resource<T extends { id: string }> = ReturnType<typeof createResource<T>>;

// ---- deletes with undo ----------------------------------------------------

const pendingDeletes = new Map<string, { url: string; timer: number }>();

// If the tab closes while an undo window is open, finish the delete anyway.
window.addEventListener("pagehide", () => {
  for (const { url, timer } of pendingDeletes.values()) {
    window.clearTimeout(timer);
    void fetch(url, { method: "DELETE", keepalive: true, credentials: "same-origin" });
  }
  pendingDeletes.clear();
});

function deleteWithUndo<T extends { id: string }>(
  resource: Resource<T>,
  id: string,
  path: string,
  label: string,
) {
  const item = resource.get().data.find((entry) => entry.id === id);
  if (!item) return;

  resource.setData((data) => data.filter((entry) => entry.id !== id));
  const restore = () => resource.setData((data) => [...data, item]);

  const timer = window.setTimeout(async () => {
    pendingDeletes.delete(id);
    try {
      await api(path, { method: "DELETE" });
    } catch (error) {
      restore();
      showError(errorMessage(error, `Couldn't delete ${label.toLowerCase()}.`));
    }
  }, 5000);

  pendingDeletes.set(id, { url: `/api${path}`, timer });

  showToast(`${label} deleted`, {
    duration: 5000,
    action: {
      label: "Undo",
      run: () => {
        window.clearTimeout(timer);
        pendingDeletes.delete(id);
        restore();
      },
    },
  });
}

// ---- revisions ------------------------------------------------------------

export const revisions = createResource<Revision>(
  "/revisions",
  (a, b) => a.revisionDate.localeCompare(b.revisionDate) || a.createdAt.localeCompare(b.createdAt),
);

export async function addRevision(input: RevisionInput) {
  const created = await api<Revision>("/revisions", { method: "POST", body: input });
  revisions.setData((data) => [...data, created]);
  showToast(`Added · first review ${formatDisplayDate(created.revisionDate)}`);
}

/**
 * Moves a revision to a new date. With `completed`, it also counts as revised
 * today, which feeds the revisions heatmap.
 */
export async function rescheduleRevision(id: string, revisionDate: string, { completed = false } = {}) {
  const before = revisions.get().data.find((item) => item.id === id);
  if (!before) return;

  const completedOn = completed ? todayString() : null;
  revisions.setData((data) => data.map((item) => (item.id === id ? { ...item, revisionDate } : item)));
  if (completedOn) bumpActivity(completedOn, 1);
  try {
    await api(`/revisions/${id}`, { method: "PATCH", body: { revisionDate, completedOn } });
    if (!completedOn) {
      showToast(`Next review ${formatDisplayDate(revisionDate)}`);
      return;
    }
    showToast(`Revised · next review ${formatDisplayDate(revisionDate)}`, {
      duration: 6000,
      action: { label: "Undo", run: () => void undoCompletion(before, completedOn) },
    });
  } catch (error) {
    revisions.setData((data) => data.map((item) => (item.id === id ? before : item)));
    if (completedOn) bumpActivity(completedOn, -1);
    showError(errorMessage(error, "Couldn't reschedule."));
  }
}

async function undoCompletion(before: Revision, completedOn: string) {
  revisions.setData((data) => data.map((item) => (item.id === before.id ? before : item)));
  bumpActivity(completedOn, -1);
  try {
    await api(`/revisions/${before.id}`, {
      method: "PATCH",
      body: { revisionDate: before.revisionDate, uncompletedOn: completedOn },
    });
  } catch (error) {
    showError(errorMessage(error, "Couldn't undo that."));
    void revisions.load();
    void revisionActivity.load();
  }
}

/** Revisions completed per day, for the heatmap. */
export const revisionActivity = createResource<ActivityDay>("/revisions/activity");

function bumpActivity(date: string, delta: number) {
  // Only adjust a loaded copy; an unloaded one will fetch the server's count.
  if (revisionActivity.get().status !== "ready") return;
  revisionActivity.setData((data) => {
    const found = data.some((day) => day.date === date);
    const next = found
      ? data.map((day) => (day.date === date ? { ...day, count: day.count + delta } : day))
      : [...data, { date, count: delta }];
    return next.filter((day) => day.count > 0);
  });
}

// ---- routines -------------------------------------------------------------

export const routines = createResource<Routine>(
  "/routines",
  (a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt),
);

export async function saveRoutine(input: RoutineInput, id?: string) {
  const saved = await api<Routine>(id ? `/routines/${id}` : "/routines", {
    method: id ? "PATCH" : "POST",
    body: input,
  });
  routines.setData((data) => [...data.filter((item) => item.id !== saved.id), saved]);
}

export function deleteRoutine(id: string) {
  deleteWithUndo(routines, id, `/routines/${id}`, "Routine");
}

export async function setRoutineDone(id: string, date: string, done: boolean) {
  const apply = (value: boolean) =>
    routines.setData((data) =>
      data.map((item) => {
        if (item.id !== id) return item;
        const others = item.doneDates.filter((day) => day !== date);
        return { ...item, doneDates: value ? [...others, date].sort() : others };
      }),
    );

  apply(done);
  try {
    await api(`/routines/${id}/days/${date}`, { method: done ? "PUT" : "DELETE" });
  } catch (error) {
    apply(!done);
    showError(errorMessage(error, "Couldn't update that routine."));
  }
}

export function deleteRevision(id: string) {
  deleteWithUndo(revisions, id, `/revisions/${id}`, "Revision");
}

// ---- contests -------------------------------------------------------------

export const contests = createResource<Contest>("/contests", (a, b) =>
  a.startsAt.localeCompare(b.startsAt),
);

export async function saveContest(input: ContestInput, id?: string) {
  const saved = await api<Contest>(id ? `/contests/${id}` : "/contests", {
    method: id ? "PATCH" : "POST",
    body: input,
  });
  contests.setData((data) => [...data.filter((item) => item.id !== saved.id), saved]);
}

export function deleteContest(id: string, label = "Contest") {
  deleteWithUndo(contests, id, `/contests/${id}`, label);
}

// ---- lectures -------------------------------------------------------------

export const playlists = createResource<LecturePlaylist>("/lectures", (a, b) => a.sortOrder - b.sortOrder);

export async function importPlaylist(url: string) {
  const created = await api<LecturePlaylist>("/lectures/import", { method: "POST", body: { url } });
  playlists.setData((data) => [created, ...data.map((item) => ({ ...item, sortOrder: item.sortOrder + 1 }))]);
  showToast(`Imported ${created.videos.length} videos`);
}

export async function movePlaylist(id: string, direction: -1 | 1) {
  const ordered = playlists.get().data;
  const index = ordered.findIndex((item) => item.id === id);
  const target = index + direction;
  if (index === -1 || target < 0 || target >= ordered.length) return;

  const next = [...ordered];
  [next[index], next[target]] = [next[target], next[index]];
  playlists.setData(() => next.map((item, sortOrder) => ({ ...item, sortOrder })));

  try {
    await api("/lectures/reorder", { method: "PATCH", body: { orderedIds: next.map((item) => item.id) } });
  } catch (error) {
    showError(errorMessage(error, "Couldn't save the new order."));
    void playlists.load();
  }
}

export async function deletePlaylist(id: string) {
  await api(`/lectures/${id}`, { method: "DELETE" });
  playlists.setData((data) => data.filter((item) => item.id !== id));
}

export async function setVideoWatched(videoId: string, watched: boolean) {
  const apply = (value: boolean) =>
    playlists.setData((data) =>
      data.map((playlist) => ({
        ...playlist,
        videos: playlist.videos.map((video) => (video.id === videoId ? { ...video, watched: value } : video)),
      })),
    );

  apply(watched);
  try {
    await api(`/lectures/videos/${videoId}`, { method: "PATCH", body: { watched } });
  } catch (error) {
    apply(!watched);
    showError(errorMessage(error, "Couldn't update that video."));
  }
}

/** Clears cached data, e.g. after signing out. */
export function resetStores() {
  revisions.reset();
  revisionActivity.reset();
  routines.reset();
  contests.reset();
  playlists.reset();
  resetPush();
}
