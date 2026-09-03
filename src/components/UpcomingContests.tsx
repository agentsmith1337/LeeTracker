"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  formatCountdown,
  formatDateTime,
  toDateTimeLocalValue,
} from "@/lib/dates";
import type { Contest } from "@/types/revision";
import type { ContestPayload } from "@/hooks/useContests";

const INPUT_CLASS =
  "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none placeholder:text-zinc-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100";

const STALE_AFTER_MS = 4 * 60 * 60 * 1000;

type ContestFormState = {
  title: string;
  platform: string;
  url: string;
  startsAt: string;
  notes: string;
};

const emptyForm = (): ContestFormState => ({
  title: "",
  platform: "",
  url: "",
  startsAt: toDateTimeLocalValue(new Date()),
  notes: "",
});

function contestToForm(contest: Contest): ContestFormState {
  return {
    title: contest.title,
    platform: contest.platform ?? "",
    url: contest.url ?? "",
    startsAt: toDateTimeLocalValue(new Date(contest.startsAt)),
    notes: contest.notes ?? "",
  };
}

function formToPayload(form: ContestFormState): ContestPayload {
  return {
    title: form.title.trim(),
    platform: form.platform.trim() || undefined,
    url: form.url.trim() || undefined,
    startsAt: new Date(form.startsAt).toISOString(),
    notes: form.notes.trim() || undefined,
  };
}

export function UpcomingContests({
  contests,
  onAdd,
  onUpdate,
  onDelete,
}: {
  contests: Contest[];
  onAdd: (payload: ContestPayload) => Promise<void>;
  onUpdate: (id: string, payload: ContestPayload) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ContestFormState>(emptyForm);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showPast, setShowPast] = useState(false);

  const { upcoming, past } = useMemo(() => {
    const cutoff = Date.now() - STALE_AFTER_MS;
    const upcoming: Contest[] = [];
    const past: Contest[] = [];
    for (const contest of contests) {
      const start = new Date(contest.startsAt).getTime();
      if (Number.isNaN(start) || start < cutoff) past.push(contest);
      else upcoming.push(contest);
    }
    past.reverse();
    return { upcoming, past };
  }, [contests]);

  const visible = showPast ? [...upcoming, ...past] : upcoming;

  const resetForm = () => {
    setForm(emptyForm());
    setEditingId(null);
    setFormOpen(false);
    setError("");
  };

  const openCreate = () => {
    setForm(emptyForm());
    setEditingId(null);
    setFormOpen(true);
    setError("");
  };

  const openEdit = (contest: Contest) => {
    setForm(contestToForm(contest));
    setEditingId(contest.id);
    setFormOpen(true);
    setError("");
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (!form.title.trim()) throw new Error("Please enter a contest title.");
      if (!form.startsAt) throw new Error("Please pick a start time.");
      const payload = formToPayload(form);
      if (Number.isNaN(new Date(payload.startsAt).getTime())) {
        throw new Error("Please pick a valid start time.");
      }
      if (editingId) await onUpdate(editingId, payload);
      else await onAdd(payload);
      resetForm();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Failed to save contest.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const updateField = (field: keyof ContestFormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            Upcoming Contests
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Track rounds you plan to sit — add them yourself
          </p>
        </div>
        <div className="flex items-center gap-2">
          {past.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPast((value) => !value)}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {showPast ? "Hide past" : `Past (${past.length})`}
            </button>
          )}
          <button
            type="button"
            onClick={formOpen && !editingId ? resetForm : openCreate}
            className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {formOpen && !editingId ? "Cancel" : "Add contest"}
          </button>
        </div>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="mb-4 grid gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 sm:grid-cols-2 dark:border-zinc-700 dark:bg-zinc-950"
        >
          <input
            value={form.title}
            onChange={(event) => updateField("title", event.target.value)}
            placeholder="Contest title"
            className={INPUT_CLASS}
          />
          <input
            value={form.platform}
            onChange={(event) => updateField("platform", event.target.value)}
            placeholder="Platform (Codeforces, LeetCode…)"
            className={INPUT_CLASS}
          />
          <input
            type="url"
            value={form.url}
            onChange={(event) => updateField("url", event.target.value)}
            placeholder="Contest URL (optional)"
            className={INPUT_CLASS}
          />
          <input
            type="datetime-local"
            value={form.startsAt}
            onChange={(event) => updateField("startsAt", event.target.value)}
            className={INPUT_CLASS}
          />
          <input
            value={form.notes}
            onChange={(event) => updateField("notes", event.target.value)}
            placeholder="Notes (optional)"
            className={`${INPUT_CLASS} sm:col-span-2`}
          />
          {error && (
            <p className="text-sm text-rose-600 sm:col-span-2">{error}</p>
          )}
          <div className="flex gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-60"
            >
              {submitting
                ? "Saving..."
                : editingId
                  ? "Save changes"
                  : "Save contest"}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-300 px-4 py-6 text-center text-sm text-zinc-400 dark:border-zinc-700">
          No upcoming contests yet. Add a Codeforces round, LeetCode weekly, or
          AtCoder ABC.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {visible.map((contest) => {
            const countdown = formatCountdown(contest.startsAt);
            const ended = countdown === "ended";
            return (
              <li
                key={contest.id}
                className={`flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0 ${
                  ended ? "opacity-60" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                      {contest.url ? (
                        <a
                          href={contest.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline"
                        >
                          {contest.title}
                        </a>
                      ) : (
                        contest.title
                      )}
                    </h3>
                    {contest.platform && (
                      <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {contest.platform}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        ended
                          ? "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
                          : countdown === "live / started"
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-100"
                            : "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100"
                      }`}
                    >
                      {countdown}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    {formatDateTime(contest.startsAt)}
                  </p>
                  {contest.notes && (
                    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">
                      {contest.notes}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(contest)}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void onDelete(contest.id);
                    }}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-500 hover:bg-rose-100 hover:text-rose-700 dark:text-zinc-400 dark:hover:bg-rose-950 dark:hover:text-rose-300"
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
