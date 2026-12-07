import { type FormEvent, useEffect, useMemo, useState } from "react";
import { CONTEST_LIVE_WINDOW_MS, formatCountdown, formatDateTime, toDateTimeLocalValue } from "../../shared/dates.ts";
import {
  type Contest,
  type ContestKind,
  GATE_PAPERS,
  type GatePaper,
  MOCK_SOURCES,
} from "../../shared/types.ts";
import { Icon } from "../components/Icon.tsx";
import { Fab, PageHeader } from "../components/Shell.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { EmptyState, ErrorState, SkeletonList } from "../components/States.tsx";
import { errorMessage } from "../lib/api.ts";
import { contests, deleteContest, saveContest } from "../lib/store.ts";

const PLATFORMS = ["Codeforces", "LeetCode", "AtCoder", "CodeChef", "GFG", "HackerRank", "Code 360"];

/** Suggestions for the subject box; any text is accepted. */
const GATE_SUBJECTS: Record<GatePaper, string[]> = {
  CSE: [
    "Full syllabus",
    "Engineering Mathematics",
    "Discrete Mathematics",
    "Digital Logic",
    "Computer Organization & Architecture",
    "Programming & Data Structures",
    "Algorithms",
    "Theory of Computation",
    "Compiler Design",
    "Operating Systems",
    "Databases",
    "Computer Networks",
    "General Aptitude",
  ],
  DA: [
    "Full syllabus",
    "Probability & Statistics",
    "Linear Algebra",
    "Calculus & Optimization",
    "Programming, Data Structures & Algorithms",
    "Database Management & Warehousing",
    "Machine Learning",
    "Artificial Intelligence",
    "General Aptitude",
  ],
};

type Filter = "all" | ContestKind;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "contest", label: "Contests" },
  { value: "mock", label: "Quizzes & mocks" },
];

const KIND_OPTIONS: { value: ContestKind; label: string }[] = [
  { value: "contest", label: "Coding contest" },
  { value: "mock", label: "Quiz / mock" },
];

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
  const [filter, setFilter] = useState<Filter>("all");
  const now = useNow();

  const { upcoming, past } = useMemo(() => {
    const cutoff = now - CONTEST_LIVE_WINDOW_MS;
    const shown = filter === "all" ? data : data.filter((contest) => contest.kind === filter);
    const upcoming = shown.filter((contest) => new Date(contest.startsAt).getTime() >= cutoff);
    const past = shown.filter((contest) => new Date(contest.startsAt).getTime() < cutoff).reverse();
    return { upcoming, past };
  }, [data, now, filter]);

  const newKind: ContestKind = filter === "mock" ? "mock" : "contest";
  const addLabel = newKind === "mock" ? "Add quiz / mock" : "Add contest";
  const emptyCopy =
    filter === "mock"
      ? { title: "No quizzes or mocks lined up", body: "Add a GATE Overflow quiz, Made Easy mock or NPTEL assignment." }
      : filter === "contest"
        ? { title: "No contests lined up", body: "Add a Codeforces round, LeetCode weekly or AtCoder ABC so you don't miss it." }
        : {
            title: "Nothing lined up",
            body: "Add a coding contest, or a GATE quiz or mock test (GATE Overflow, Made Easy, NPTEL).",
          };

  return (
    <div className="page page-narrow">
      <PageHeader
        title="Contests & Mocks"
        subtitle="Coding rounds, GATE quizzes and mock tests"
        action={
          <button type="button" className="btn btn-primary desktop-only" onClick={() => setEditing("new")}>
            <Icon name="plus" size={18} /> {addLabel}
          </button>
        }
      />

      <div className="segmented contest-filter" role="radiogroup" aria-label="Show">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={filter === option.value}
            onClick={() => setFilter(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {status === "loading" || status === "idle" ? (
        <SkeletonList count={2} />
      ) : status === "error" ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="stack-lg">
          {upcoming.length === 0 ? (
            <EmptyState icon="trophy" title={emptyCopy.title} body={emptyCopy.body}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing("new")}>
                {addLabel}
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
                {filter === "mock" ? "Past quizzes & mocks" : filter === "contest" ? "Past contests" : "Past"}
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
        <Fab label={addLabel} onClick={() => setEditing("new")} />
      </div>
      <Sheet
        open={editing !== null}
        title={editing === "new" ? addLabel : editing?.kind === "mock" ? "Edit quiz / mock" : "Edit contest"}
        onClose={() => setEditing(null)}
      >
        {editing !== null && (
          <ContestForm
            contest={editing === "new" ? null : editing}
            initialKind={newKind}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </div>
  );
}

function ContestRow({ contest, now, onEdit }: { contest: Contest; now: number; onEdit: () => void }) {
  const start = new Date(contest.startsAt);
  const countdown = formatCountdown(contest.startsAt, now);
  const state = countdown === "Live now" ? "is-live" : countdown === "Ended" ? "is-past" : "";
  const isMock = contest.kind === "mock";
  const noun = isMock ? "quiz / mock" : "contest";

  return (
    <article className={`contest ${isMock ? "is-mock" : ""} ${state}`}>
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
          {isMock && <span className="tag tag-mock">{contest.paper ? `GATE ${contest.paper}` : "Mock"}</span>}
          {contest.platform && <span className="tag">{contest.platform}</span>}
          {isMock && contest.subject && <span className="contest-subject">{contest.subject}</span>}
          <span>{formatDateTime(contest.startsAt)}</span>
        </p>
        {contest.notes && <p className="contest-notes">{contest.notes}</p>}
      </div>
      <div className="contest-side">
        <span className={`countdown ${state}`}>{countdown}</span>
        <div className="contest-tools">
          <button type="button" className="icon-btn" aria-label={`Edit ${noun}`} title="Edit" onClick={onEdit}>
            <Icon name="pencil" size={17} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-danger"
            aria-label={`Delete ${noun}`}
            title="Delete"
            onClick={() => deleteContest(contest.id, isMock ? "Quiz / mock" : "Contest")}
          >
            <Icon name="trash" size={17} />
          </button>
        </div>
      </div>
    </article>
  );
}

function ContestForm({
  contest,
  initialKind,
  onDone,
}: {
  contest: Contest | null;
  initialKind: ContestKind;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<ContestKind>(contest?.kind ?? initialKind);
  const [source, setSource] = useState<string>(
    contest?.kind === "mock" && contest.platform ? contest.platform : MOCK_SOURCES[0],
  );
  const [paper, setPaper] = useState<GatePaper>(contest?.paper ?? "CSE");
  const [form, setForm] = useState(() => ({
    title: contest?.title ?? "",
    platform: contest?.kind === "mock" ? "" : (contest?.platform ?? ""),
    subject: contest?.subject ?? "",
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
    const isMock = kind === "mock";
    const subject = form.subject.trim();
    // A mock can go without a name: "GATE Overflow · Operating Systems".
    const title = form.title.trim() || (isMock ? [source, subject || "Mock test"].join(" · ") : "");
    if (!title) return setError("Give the contest a name.");
    const startsAt = new Date(form.startsAt);
    if (Number.isNaN(startsAt.getTime())) return setError("Pick a valid start time.");

    setSaving(true);
    try {
      await saveContest(
        {
          kind,
          title,
          platform: isMock ? source : form.platform.trim() || null,
          subject: isMock ? subject || null : null,
          paper: isMock ? paper : null,
          url: form.url.trim() || null,
          startsAt: startsAt.toISOString(),
          notes: form.notes.trim() || null,
        },
        contest?.id,
      );
      onDone();
    } catch (saveError) {
      setError(errorMessage(saveError, `Couldn't save the ${kind === "mock" ? "quiz / mock" : "contest"}.`));
      setSaving(false);
    }
  };

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <div className="segmented" role="radiogroup" aria-label="Type">
        {KIND_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={kind === option.value}
            onClick={() => setKind(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {kind === "mock" ? (
        <>
          <div className="field">
            <span className="field-label" id="mock-source-label">
              Source
            </span>
            <div className="chip-row" role="group" aria-labelledby="mock-source-label">
              {MOCK_SOURCES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="chip"
                  aria-pressed={source === option}
                  onClick={() => setSource(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
          <div className="field-grid">
            <div className="field">
              <span className="field-label" id="mock-paper-label">
                Paper
              </span>
              <div className="segmented" role="radiogroup" aria-labelledby="mock-paper-label">
                {GATE_PAPERS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={paper === option}
                    onClick={() => setPaper(option)}
                  >
                    GATE {option}
                  </button>
                ))}
              </div>
            </div>
            <label className="field">
              <span className="field-label">
                Subject <span className="field-optional">optional</span>
              </span>
              <input
                className="input"
                list="gate-subjects"
                value={form.subject}
                onChange={update("subject")}
                placeholder="Operating Systems"
              />
              <datalist id="gate-subjects">
                {GATE_SUBJECTS[paper].map((subject) => (
                  <option key={subject} value={subject} />
                ))}
              </datalist>
            </label>
          </div>
          <label className="field">
            <span className="field-label">
              Name <span className="field-optional">optional</span>
            </span>
            <input
              className="input"
              value={form.title}
              onChange={update("title")}
              placeholder={`${source} · ${form.subject.trim() || "Mock test"}`}
            />
          </label>
          <label className="field">
            <span className="field-label">Starts</span>
            <input className="input" type="datetime-local" value={form.startsAt} onChange={update("startsAt")} />
          </label>
        </>
      ) : (
        <>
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
        </>
      )}
      <label className="field">
        <span className="field-label">
          Link <span className="field-optional">optional</span>
        </span>
        <input
          className="input"
          type="url"
          inputMode="url"
          value={form.url}
          onChange={update("url")}
          placeholder={kind === "mock" ? "https://gateoverflow.in/…" : "https://codeforces.com/contest/…"}
        />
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
        {saving ? "Saving…" : contest ? "Save changes" : kind === "mock" ? "Add quiz / mock" : "Add contest"}
      </button>
    </form>
  );
}

function nextHalfHour(): Date {
  const date = new Date();
  date.setMinutes(date.getMinutes() < 30 ? 30 : 60, 0, 0);
  return date;
}
