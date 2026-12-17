import { useMemo, useState } from "react";
import { daysSoFar, streaks } from "../../shared/activity.ts";
import { formatDisplayDate, todayString } from "../../shared/dates.ts";
import type { Routine } from "../../shared/types.ts";
import { Heatmap, type HeatLevel } from "../components/Heatmap.tsx";
import { Icon } from "../components/Icon.tsx";
import { RoutineForm } from "../components/RoutineForm.tsx";
import { PageHeader } from "../components/Shell.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { EmptyState, ErrorState, SkeletonList } from "../components/States.tsx";
import { deleteRoutine, revisionActivity, routines, setRoutineDone } from "../lib/store.ts";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function monthName(month: number) {
  return new Date(2000, month, 1).toLocaleDateString(undefined, { month: "long" });
}

/** Months of `year` that have started by `today`, 0-based. */
function monthsOf(year: number, today: string): number[] {
  const thisYear = Number(today.slice(0, 4));
  const last = year < thisYear ? 11 : year > thisYear ? -1 : Number(today.slice(5, 7)) - 1;
  return Array.from({ length: last + 1 }, (_, month) => month);
}

/** 1 · 2-3 · 4-6 · 7+ revisions a day. */
function revisionLevel(count: number): HeatLevel {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
}

export function ProgressPage() {
  const routineState = routines.use();
  const activityState = revisionActivity.use();
  const today = todayString();
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [editing, setEditing] = useState<Routine | "new" | null>(null);

  const firstYear = useMemo(() => {
    const starts = [
      ...routineState.data.flatMap((routine) => [routine.createdAt.slice(0, 10), routine.doneDates[0] ?? today]),
      activityState.data[0]?.date ?? today,
    ];
    return Math.min(thisYear, ...starts.map((day) => Number(day.slice(0, 4))));
  }, [routineState.data, activityState.data, today, thisYear]);

  return (
    <div className="page">
      <PageHeader
        title="Progress"
        subtitle="Daily routines and revision streaks"
        action={
          <div className="year-picker" role="group" aria-label="Year">
            <button
              type="button"
              className="icon-btn"
              aria-label="Previous year"
              disabled={year <= firstYear}
              onClick={() => setYear((value) => value - 1)}
            >
              <Icon name="chevronDown" size={18} className="rotate-90" />
            </button>
            <strong>{year}</strong>
            <button
              type="button"
              className="icon-btn"
              aria-label="Next year"
              disabled={year >= thisYear}
              onClick={() => setYear((value) => value + 1)}
            >
              <Icon name="chevronDown" size={18} className="rotate-270" />
            </button>
          </div>
        }
      />

      <div className="stack-lg">
        <section aria-labelledby="routines-list-heading">
          <div className="section-head">
            <h2 id="routines-list-heading">Routines</h2>
            {routineState.data.length > 0 && <span className="count-pill">{routineState.data.length}</span>}
            <button type="button" className="btn btn-secondary btn-sm section-head-action" onClick={() => setEditing("new")}>
              <Icon name="plus" size={16} /> Add routine
            </button>
          </div>
          {routineState.status === "loading" || routineState.status === "idle" ? (
            <SkeletonList count={2} />
          ) : routineState.status === "error" ? (
            <ErrorState message={routineState.error} onRetry={routineState.reload} />
          ) : routineState.data.length === 0 ? (
            <EmptyState
              icon="check"
              title="No routines yet"
              body="Add the things you do every day, like HDLBits, a TryHackMe lab or Kaggle. Tick them off on the Today page."
            >
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing("new")}>
                Add routine
              </button>
            </EmptyState>
          ) : (
            <div className="routine-cards">
              {routineState.data.map((routine) => (
                <RoutineCard key={routine.id} routine={routine} today={today} onEdit={() => setEditing(routine)} />
              ))}
            </div>
          )}
        </section>

        {routineState.status === "ready" && routineState.data.length > 0 && (
          <RoutineActivity routines={routineState.data} year={year} today={today} />
        )}

        <RevisionActivity year={year} today={today} />
      </div>

      <Sheet open={editing !== null} title={editing === "new" ? "Add routine" : "Edit routine"} onClose={() => setEditing(null)}>
        {editing !== null && (
          <RoutineForm routine={editing === "new" ? null : editing} onDone={() => setEditing(null)} />
        )}
      </Sheet>
    </div>
  );
}

function RoutineCard({ routine, today, onEdit }: { routine: Routine; today: string; onEdit: () => void }) {
  const done = new Set(routine.doneDates);
  const isDone = done.has(today);
  const { current, longest } = streaks(done, today);
  const [year, month] = today.split("-").map(Number);
  const thisMonth = routine.doneDates.filter((day) => day.startsWith(today.slice(0, 7))).length;

  return (
    <article className={`routine-card ${isDone ? "is-done" : ""}`}>
      <div className="routine-card-top">
        <button
          type="button"
          className="check"
          role="checkbox"
          aria-checked={isDone}
          aria-label={`Mark ${routine.name} as ${isDone ? "not done" : "done"} today`}
          onClick={() => void setRoutineDone(routine.id, today, !isDone)}
        >
          <Icon name="check" size={14} />
        </button>
        <h3 className="routine-card-name">
          {routine.url ? (
            <a href={routine.url} target="_blank" rel="noopener noreferrer">
              {routine.name}
            </a>
          ) : (
            routine.name
          )}
        </h3>
        <div className="routine-card-tools">
          <button type="button" className="icon-btn" aria-label={`Edit ${routine.name}`} title="Edit" onClick={onEdit}>
            <Icon name="pencil" size={17} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-danger"
            aria-label={`Delete ${routine.name}`}
            title="Delete (its history goes too)"
            onClick={() => deleteRoutine(routine.id)}
          >
            <Icon name="trash" size={17} />
          </button>
        </div>
      </div>
      <dl className="routine-stats">
        <div>
          <dt>Streak</dt>
          <dd>{plural(current, "day")}</dd>
        </div>
        <div>
          <dt>Best</dt>
          <dd>{plural(longest, "day")}</dd>
        </div>
        <div>
          <dt>This month</dt>
          <dd>
            {thisMonth}/{daysSoFar(year, month - 1, today)}
          </dd>
        </div>
      </dl>
    </article>
  );
}

function RoutineActivity({ routines: list, year, today }: { routines: Routine[]; year: number; today: string }) {
  const [selected, setSelected] = useState<string>("all");
  const routine = list.find((item) => item.id === selected) ?? null;

  const perDay = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of list) for (const day of item.doneDates) counts.set(day, (counts.get(day) ?? 0) + 1);
    return counts;
  }, [list]);

  const doneSet = useMemo(() => new Set(routine?.doneDates ?? []), [routine]);
  const prefix = String(year);
  const summary = routine
    ? (() => {
        const { current, longest } = streaks(doneSet, today);
        const days = routine.doneDates.filter((day) => day.startsWith(prefix)).length;
        return `${plural(days, "day")} in ${year} · current streak ${current} · best ${longest}`;
      })()
    : (() => {
        let checkIns = 0;
        let perfect = 0;
        for (const [day, count] of perDay) {
          if (!day.startsWith(prefix)) continue;
          checkIns += count;
          if (count >= list.length) perfect++;
        }
        return `${plural(checkIns, "check-in")} in ${year} · ${plural(perfect, "day")} with everything done`;
      })();

  return (
    <section className="card card-pad" aria-labelledby="routine-activity-heading">
      <div className="activity-head">
        <h2 id="routine-activity-heading" className="card-title">
          Routine activity
        </h2>
        <p className="muted">{summary}</p>
      </div>

      <div className="filter-row activity-filter" role="radiogroup" aria-label="Show routine">
        {[{ id: "all", name: "All routines" }, ...list].map((item) => (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={selected === item.id}
            className="filter-chip"
            onClick={() => setSelected(item.id)}
          >
            {item.name}
          </button>
        ))}
      </div>

      <Heatmap
        year={year}
        today={today}
        tone="green"
        label={`${routine ? routine.name : "All routines"} in ${year}: ${summary}`}
        legend={routine ? ["Missed", "Done"] : ["None", "All done"]}
        level={(date) => {
          if (routine) return doneSet.has(date) ? 4 : 0;
          const count = perDay.get(date) ?? 0;
          return count === 0 ? 0 : (Math.min(4, Math.ceil((count / list.length) * 4)) as HeatLevel);
        }}
        describe={(date) => {
          if (routine) return `${doneSet.has(date) ? "Done" : "Not done"} · ${formatDisplayDate(date)}`;
          return `${perDay.get(date) ?? 0} of ${list.length} done · ${formatDisplayDate(date)}`;
        }}
        onDayClick={routine ? (date) => void setRoutineDone(routine.id, date, !doneSet.has(date)) : undefined}
      />
      {routine && <p className="heatmap-hint">Missed a tick? Tap a past day to mark it done or undo it.</p>}

      <h3 className="bucket-label month-table-title">By month</h3>
      <div className="table-scroll">
        <table className="month-table">
          <thead>
            <tr>
              <th scope="col">Month</th>
              {list.map((item) => (
                <th key={item.id} scope="col">
                  {item.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthsOf(year, today).map((month) => {
              const key = `${year}-${String(month + 1).padStart(2, "0")}`;
              const total = daysSoFar(year, month, today);
              return (
                <tr key={key}>
                  <th scope="row">{monthName(month)}</th>
                  {list.map((item) => {
                    const count = item.doneDates.filter((day) => day.startsWith(key)).length;
                    // Before the routine existed (or was first ticked) there's nothing to count.
                    const started = [item.createdAt.slice(0, 7), item.doneDates[0]?.slice(0, 7) ?? key].sort()[0];
                    if (key < started) {
                      return (
                        <td key={item.id} className="month-of" aria-label="Not started">
                          —
                        </td>
                      );
                    }
                    return (
                      <td key={item.id} className={count === total && total > 0 ? "is-full" : ""}>
                        {count}
                        <span className="month-of">/{total}</span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RevisionActivity({ year, today }: { year: number; today: string }) {
  const { data, status, error, reload } = revisionActivity.use();
  const [showTable, setShowTable] = useState(false);

  const counts = useMemo(() => new Map(data.map((day) => [day.date, day.count])), [data]);
  const prefix = String(year);
  const inYear = data.filter((day) => day.date.startsWith(prefix));
  const total = inYear.reduce((sum, day) => sum + day.count, 0);
  const { current, longest } = streaks(new Set(data.map((day) => day.date)), today);

  return (
    <section className="card card-pad" aria-labelledby="revision-activity-heading">
      <div className="activity-head">
        <h2 id="revision-activity-heading" className="card-title">
          Revisions done
        </h2>
        {status === "ready" && (
          <p className="muted">
            {plural(total, "revision")} on {plural(inYear.length, "day")} in {year} · current streak {current} · best{" "}
            {longest}
          </p>
        )}
      </div>

      {status === "error" ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          <Heatmap
            year={year}
            today={today}
            tone="amber"
            label={`Revisions done in ${year}: ${plural(total, "revision")} on ${plural(inYear.length, "day")}`}
            level={(date) => revisionLevel(counts.get(date) ?? 0)}
            describe={(date) => {
              const count = counts.get(date) ?? 0;
              return `${count === 0 ? "No revisions" : plural(count, "revision")} · ${formatDisplayDate(date)}`;
            }}
          />
          <p className="heatmap-hint">
            A revision counts when you tick its circle (or use the “Revised it?” buttons on a due card) and choose the
            next review date. Shades: 1 · 2–3 · 4–6 · 7+.
          </p>

          <button
            type="button"
            className="disclosure"
            aria-expanded={showTable}
            onClick={() => setShowTable((value) => !value)}
          >
            <Icon name="chevronDown" size={18} className="disclosure-icon" />
            By month
          </button>
          {showTable && (
            <div className="table-scroll">
              <table className="month-table">
                <thead>
                  <tr>
                    <th scope="col">Month</th>
                    <th scope="col">Revisions</th>
                    <th scope="col">Days active</th>
                  </tr>
                </thead>
                <tbody>
                  {monthsOf(year, today).map((month) => {
                    const key = `${year}-${String(month + 1).padStart(2, "0")}`;
                    const days = inYear.filter((day) => day.date.startsWith(key));
                    return (
                      <tr key={key}>
                        <th scope="row">{monthName(month)}</th>
                        <td>{days.reduce((sum, day) => sum + day.count, 0)}</td>
                        <td>
                          {days.length}
                          <span className="month-of">/{daysSoFar(year, month, today)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
