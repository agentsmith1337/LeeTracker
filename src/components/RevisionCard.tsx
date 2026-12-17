import { memo, useState } from "react";
import {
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
  const [picking, setPicking] = useState(false);
  const [pickedDate, setPickedDate] = useState(revision.revisionDate);
  const meta = CATEGORY_META[revision.category];
  const days = daysUntil(revision.revisionDate, today);
  const due = days <= 0;
  const platform = platformLabel(revision.platform);

  return (
    <article className={`rev-card ${meta.className} ${days < 0 ? "is-overdue" : ""}`}>
      <div className="rev-top">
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

      {due && !picking && (
        <div className="rev-snooze">
          <span>Revised it? Next review in</span>
          <div className="chip-row">
            {SNOOZE.map((option) => (
              <button
                key={option.label}
                type="button"
                className="chip chip-accent"
                onClick={() => void rescheduleRevision(revision.id, option.get(), { completed: true })}
              >
                {option.label}
              </button>
            ))}
          </div>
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
