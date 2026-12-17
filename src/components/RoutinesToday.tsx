import { useState } from "react";
import { daysSoFar, streaks } from "../../shared/activity.ts";
import type { Routine } from "../../shared/types.ts";
import { Link } from "../lib/router.tsx";
import { routines, setRoutineDone } from "../lib/store.ts";
import { Icon } from "./Icon.tsx";
import { RoutineForm } from "./RoutineForm.tsx";
import { Sheet } from "./Sheet.tsx";

/** Today's checklist of daily routines, shown on the dashboard. */
export function RoutinesToday({ today }: { today: string }) {
  const { data, status } = routines.use();
  const [adding, setAdding] = useState(false);
  if (status !== "ready") return null;

  const done = data.filter((routine) => routine.doneDates.includes(today)).length;

  return (
    <section className="card card-pad routines-today" aria-labelledby="routines-heading">
      <div className="routines-head">
        <h2 id="routines-heading">Daily routines</h2>
        {data.length > 0 && (
          <span className={`count-pill ${done === data.length ? "is-done" : ""}`}>
            {done}/{data.length}
          </span>
        )}
        <Link to="/progress" className="routines-link">
          Progress
        </Link>
      </div>

      {data.length === 0 ? (
        <div className="routines-empty">
          <p className="muted">Tick off daily habits like HDLBits, a TryHackMe lab or Kaggle, and watch the streak grow.</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAdding(true)}>
            <Icon name="plus" size={16} /> Add routine
          </button>
        </div>
      ) : (
        <ul className="routine-list">
          {data.map((routine) => (
            <RoutineCheck key={routine.id} routine={routine} today={today} />
          ))}
        </ul>
      )}

      <Sheet open={adding} title="Add routine" onClose={() => setAdding(false)}>
        {adding && <RoutineForm routine={null} onDone={() => setAdding(false)} />}
      </Sheet>
    </section>
  );
}

function RoutineCheck({ routine, today }: { routine: Routine; today: string }) {
  const done = new Set(routine.doneDates);
  const isDone = done.has(today);
  const { current } = streaks(done, today);
  const month = today.slice(0, 7);
  const thisMonth = routine.doneDates.filter((day) => day.startsWith(month)).length;
  const [year, monthNumber] = today.split("-").map(Number);

  return (
    <li className={`routine-row ${isDone ? "is-done" : ""}`}>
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
      <div className="routine-text">
        {routine.url ? (
          <a className="routine-name" href={routine.url} target="_blank" rel="noopener noreferrer">
            {routine.name}
          </a>
        ) : (
          <span className="routine-name">{routine.name}</span>
        )}
        <span className="routine-stat">
          {current > 0 && <strong>{current}-day streak</strong>}
          <span>
            {thisMonth}/{daysSoFar(year, monthNumber - 1, today)} this month
          </span>
        </span>
      </div>
    </li>
  );
}
