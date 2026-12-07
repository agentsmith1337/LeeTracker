import { type FormEvent, useEffect, useMemo, useState } from "react";
import { CONTEST_LIVE_WINDOW_MS, formatCountdown, formatDateTime, toDateTimeLocalValue } from "../../shared/dates.ts";
import type { Contest } from "../../shared/types.ts";
import { Icon } from "../components/Icon.tsx";
import { Fab, PageHeader } from "../components/Shell.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { EmptyState, ErrorState, SkeletonList } from "../components/States.tsx";
import { errorMessage } from "../lib/api.ts";
import { contests, deleteContest, saveContest } from "../lib/store.ts";

const PLATFORMS = ["Codeforces", "LeetCode", "AtCoder", "CodeChef", "GFG", "HackerRank", "Code 360"];

/** Re-render every 30s so countdowns stay fresh. */
function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function ContestsPage() {
  const { data, status, error, reload } = contests.use();
  const [editing, setEditing] = useState<Contest | "new" | null>(null);
  const [showPast, setShowPast] = useState(false);
  const now = useNow();

  const { upcoming, past } = useMemo(() => {
    const cutoff = now - CONTEST_LIVE_WINDOW_MS;
    const upcoming = data.filter((contest) => new Date(contest.startsAt).getTime() >= cutoff);
    const past = data.filter((contest) => new Date(contest.startsAt).getTime() < cutoff).reverse();
    return { upcoming, past };
  }, [data, now]);

  return (
    <div className="page page-narrow">
      <PageHeader
        title="Contests"
        subtitle="Rounds you plan to sit"
        action={
          <button type="button" className="btn btn-primary desktop-only" onClick={() => setEditing("new")}>
            <Icon name="plus" size={18} /> Add contest
          </button>
        }
      />

      {status === "loading" || status === "idle" ? (
        <SkeletonList count={2} />
      ) : status === "error" ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="stack-lg">
          {upcoming.length === 0 ? (
            <EmptyState
              icon="trophy"
              title="No contests lined up"
              body="Add a Codeforces round, LeetCode weekly or AtCoder ABC so you don't miss it."
            >
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing("new")}>
                Add contest
              </button>
            </EmptyState>
          ) : (
            <div className="stack">
              {upcoming.map((contest) => (
                <ContestRow key={contest.id} contest={contest} now={now} onEdit={() => setEditing(contest)} />
              ))}
            </div>
          )}

          {past.length > 0 && (
            <section>
              <button type="button" className="disclosure" aria-expanded={showPast} onClick={() => setShowPast((value) => !value)}>
                <Icon name="chevronDown" size={18} className="disclosure-icon" />
                Past contests
                <span className="count-pill">{past.length}</span>
              </button>
              {showPast && (
                <div className="stack">
                  {past.map((contest) => (
                    <ContestRow key={contest.id} contest={contest} now={now} onEdit={() => setEditing(contest)} />
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      <div className="mobile-only">
        <Fab label="Add contest" onClick={() => setEditing("new")} />
      </div>
      <Sheet open={editing !== null} title={editing === "new" ? "Add contest" : "Edit contest"} onClose={() => setEditing(null)}>
        {editing !== null && (
          <ContestForm contest={editing === "new" ? null : editing} onDone={() => setEditing(null)} />
        )}
      </Sheet>
    </div>
  );
}

function ContestRow({ contest, now, onEdit }: { contest: Contest; now: number; onEdit: () => void }) {
  const start = new Date(contest.startsAt);
  const countdown = formatCountdown(contest.startsAt, now);
  const state = countdown === "Live now" ? "is-live" : countdown === "Ended" ? "is-past" : "";

  return (
    <article className={`contest ${state}`}>
      <div className="contest-date" aria-hidden="true">
        <span>{start.toLocaleDateString(undefined, { month: "short" })}</span>
        <strong>{start.getDate()}</strong>
      </div>
      <div className="contest-main">
        <h3 className="contest-title">
          {contest.url ? (
            <a href={contest.url} target="_blank" rel="noopener noreferrer">
              {contest.title}
            </a>
          ) : (
            contest.title
          )}
        </h3>
        <p className="contest-meta">
          {contest.platform && <span className="tag">{contest.platform}</span>}
          <span>{formatDateTime(contest.startsAt)}</span>
        </p>
        {contest.notes && <p className="contest-notes">{contest.notes}</p>}
      </div>
      <div className="contest-side">
        <span className={`countdown ${state}`}>{countdown}</span>
        <div className="contest-tools">
          <button type="button" className="icon-btn" aria-label="Edit contest" title="Edit" onClick={onEdit}>
            <Icon name="pencil" size={17} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-danger"
            aria-label="Delete contest"
            title="Delete"
            onClick={() => deleteContest(contest.id)}
          >
            <Icon name="trash" size={17} />
          </button>
        </div>
      </div>
    </article>
  );
}

function ContestForm({ contest, onDone }: { contest: Contest | null; onDone: () => void }) {
  const [form, setForm] = useState(() => ({
    title: contest?.title ?? "",
    platform: contest?.platform ?? "",
    url: contest?.url ?? "",
    startsAt: toDateTimeLocalValue(contest ? new Date(contest.startsAt) : nextHalfHour()),
    notes: contest?.notes ?? "",
  }));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const update = (field: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [field]: event.target.value }));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!form.title.trim()) return setError("Give the contest a name.");
    const startsAt = new Date(form.startsAt);
    if (Number.isNaN(startsAt.getTime())) return setError("Pick a valid start time.");

    setSaving(true);
    try {
      await saveContest(
        {
          title: form.title.trim(),
          platform: form.platform.trim() || null,
          url: form.url.trim() || null,
          startsAt: startsAt.toISOString(),
          notes: form.notes.trim() || null,
        },
        contest?.id,
      );
      onDone();
    } catch (saveError) {
      setError(errorMessage(saveError, "Couldn't save the contest."));
      setSaving(false);
    }
  };

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <label className="field">
        <span className="field-label">Name</span>
        <input className="input" value={form.title} onChange={update("title")} placeholder="Codeforces Round 1000 (Div. 2)" />
      </label>
      <div className="field-grid">
        <label className="field">
          <span className="field-label">Platform</span>
          <input className="input" list="contest-platforms" value={form.platform} onChange={update("platform")} placeholder="Codeforces" />
          <datalist id="contest-platforms">
            {PLATFORMS.map((platform) => (
              <option key={platform} value={platform} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span className="field-label">Starts</span>
          <input className="input" type="datetime-local" value={form.startsAt} onChange={update("startsAt")} />
        </label>
      </div>
      <label className="field">
        <span className="field-label">
          Link <span className="field-optional">optional</span>
        </span>
        <input className="input" type="url" inputMode="url" value={form.url} onChange={update("url")} placeholder="https://codeforces.com/contest/…" />
      </label>
      <label className="field">
        <span className="field-label">
          Notes <span className="field-optional">optional</span>
        </span>
        <input className="input" value={form.notes} onChange={update("notes")} placeholder="Virtual with friends, register by…" />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
        {saving ? "Saving…" : contest ? "Save changes" : "Add contest"}
      </button>
    </form>
  );
}

function nextHalfHour(): Date {
  const date = new Date();
  date.setMinutes(date.getMinutes() < 30 ? 30 : 60, 0, 0);
  return date;
}
