import { memo, useState } from "react";
import {
  addDays,
  addMonths,
  addWeeks,
  daysUntil,
  formatDisplayDate,
  relativeDayLabel,
  todayString,
} from "../../shared/dates.ts";
import { platformLabel } from "../../shared/problems.ts";
import type { Revision } from "../../shared/types.ts";
import { CATEGORY_META } from "../lib/categories.ts";
import { deleteRevision, rescheduleRevision } from "../lib/store.ts";
import { Icon } from "./Icon.tsx";

const SNOOZE = [
  { label: "1 week", get: () => addWeeks(1) },
  { label: "1 month", get: () => addMonths(1) },
  { label: "3 months", get: () => addMonths(3) },
];

export const RevisionCard = memo(function RevisionCard({
  revision,
  today,
}: {
  revision: Revision;
  today: string;
}) {
  // `picking` moves the date without counting it; `completing` logs a revision first.
  const [picking, setPicking] = useState(false);
  const [pickedDate, setPickedDate] = useState(revision.revisionDate);
  const [completing, setCompleting] = useState(false);
  const [customNext, setCustomNext] = useState(false);
  const [nextDate, setNextDate] = useState(() => addWeeks(1));
  const meta = CATEGORY_META[revision.category];
  const days = daysUntil(revision.revisionDate, today);
  const due = days <= 0;
  const platform = platformLabel(revision.platform);
  const showNext = (due || completing) && !picking;

  const complete = (date: string) => {
    setCompleting(false);
    setCustomNext(false);
    void rescheduleRevision(revision.id, date, { completed: true });
  };

  return (
    <article className={`rev-card ${meta.className} ${days < 0 ? "is-overdue" : ""}`}>
      <div className="rev-top">
        <button
          type="button"
          className="check rev-check"
          role="checkbox"
          aria-checked={completing}
          aria-label={`Mark "${revision.title}" as revised today`}
          title="Revised it"
          onClick={() => {
            setPicking(false);
            setCompleting((value) => !value);
            setCustomNext(false);
          }}
        >
          <Icon name="check" size={14} />
        </button>
        <div className="rev-main">
          <div className="rev-meta">
            <span className="tag tag-cat">{meta.label}</span>
            {platform && revision.platform !== "other" && <span className="tag">{platform}</span>}
            <span className={`rev-when ${days < 0 ? "is-overdue" : ""}`} title={formatDisplayDate(revision.revisionDate)}>
              {due ? relativeDayLabel(revision.revisionDate, today) : formatDisplayDate(revision.revisionDate)}
            </span>
          </div>
          <h3 className="rev-title">
            {revision.url ? (
              <a href={revision.url} target="_blank" rel="noopener noreferrer">
                {revision.title}
                <Icon name="external" size={14} className="rev-title-icon" />
              </a>
            ) : (
              revision.title
            )}
          </h3>
          {revision.description && <p className="rev-note">{revision.description}</p>}
        </div>

        <div className="rev-tools">
          <button
            type="button"
            className="icon-btn"
            aria-label="Pick a new date"
            title="Pick a new date"
            aria-expanded={picking}
            onClick={() => {
              setPickedDate(revision.revisionDate);
              setCompleting(false);
              setPicking((value) => !value);
            }}
          >
            <Icon name="calendar" size={18} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-danger"
            aria-label="Delete revision"
            title="Delete"
            onClick={() => deleteRevision(revision.id)}
          >
            <Icon name="trash" size={18} />
          </button>
        </div>
      </div>

      {showNext && (
        <div className="rev-snooze">
          <span>{completing ? "Revised today. Next review in" : "Revised it? Next review in"}</span>
          <div className="chip-row">
            {SNOOZE.map((option) => (
              <button key={option.label} type="button" className="chip chip-accent" onClick={() => complete(option.get())}>
                {option.label}
              </button>
            ))}
            <button
              type="button"
              className="chip"
              aria-pressed={customNext}
              onClick={() => setCustomNext((value) => !value)}
            >
              Pick date
            </button>
            {completing && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCompleting(false)}>
                Cancel
              </button>
            )}
          </div>
          {customNext && (
            <form
              className="rev-picker rev-next-picker"
              onSubmit={(event) => {
                event.preventDefault();
                if (nextDate) complete(nextDate);
              }}
            >
              <input
                type="date"
                className="input"
                value={nextDate}
                min={addDays(1)}
                onChange={(event) => setNextDate(event.target.value)}
                aria-label="Next review date"
                required
              />
              <button type="submit" className="btn btn-primary btn-sm">
                Save
              </button>
            </form>
          )}
        </div>
      )}

      {picking && (
        <form
          className="rev-picker"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pickedDate) return;
            void rescheduleRevision(revision.id, pickedDate);
            setPicking(false);
          }}
        >
          <input
            type="date"
            className="input"
            value={pickedDate}
            min={todayString()}
            onChange={(event) => setPickedDate(event.target.value)}
            aria-label="New revision date"
            required
          />
          <button type="submit" className="btn btn-primary btn-sm">
            Save
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicking(false)}>
            Cancel
          </button>
        </form>
      )}
    </article>
  );
});
