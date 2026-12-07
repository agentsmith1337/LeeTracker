import { type FormEvent, useState } from "react";
import { SCHEDULE_PRESETS, todayString } from "../../shared/dates.ts";
import { detectPlatform, extractProblemName, platformLabel } from "../../shared/problems.ts";
import { CATEGORIES, type RevisionCategory } from "../../shared/types.ts";
import { errorMessage } from "../lib/api.ts";
import { CATEGORY_META } from "../lib/categories.ts";
import { addRevision } from "../lib/store.ts";

function isValidUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function AddRevisionForm({ onDone }: { onDone?: () => void }) {
  const [category, setCategory] = useState<RevisionCategory>("CODING");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [revisionDate, setRevisionDate] = useState(() => SCHEDULE_PRESETS[1].getDate());
  const [showExtras, setShowExtras] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const coding = category === "CODING";
  const trimmedUrl = url.trim();
  const detected = coding && isValidUrl(trimmedUrl)
    ? { name: extractProblemName(trimmedUrl), platform: platformLabel(detectPlatform(trimmedUrl)) }
    : null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");

    if (coding && !trimmedUrl) return setError("Paste the problem URL.");
    if (trimmedUrl && !isValidUrl(trimmedUrl)) return setError("That URL doesn't look right. It should start with https://");
    if (!coding && !title.trim()) return setError("Give it a title.");
    if (!revisionDate) return setError("Pick when to revise it.");

    setSubmitting(true);
    try {
      await addRevision({
        category,
        title: title.trim() || (coding ? extractProblemName(trimmedUrl) : ""),
        description: description.trim() || null,
        url: trimmedUrl || null,
        revisionDate,
      });
      setUrl("");
      setTitle("");
      setDescription("");
      setShowExtras(false);
      onDone?.();
    } catch (submitError) {
      setError(errorMessage(submitError, "Couldn't add that revision."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <div className="segmented" role="radiogroup" aria-label="Category">
        {CATEGORIES.map((item) => (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={category === item}
            className={CATEGORY_META[item].className}
            onClick={() => {
              setCategory(item);
              setError("");
            }}
          >
            {CATEGORY_META[item].label}
          </button>
        ))}
      </div>

      {coding ? (
        <label className="field">
          <span className="field-label">Problem URL</span>
          <input
            className="input"
            type="url"
            inputMode="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://leetcode.com/problems/two-sum"
            autoComplete="off"
          />
          {detected && (
            <span className="field-hint">
              <strong>{title.trim() || detected.name}</strong>
              {detected.platform && detected.platform !== "Link" ? ` · ${detected.platform}` : ""}
            </span>
          )}
        </label>
      ) : (
        <>
          <label className="field">
            <span className="field-label">Title</span>
            <input
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={CATEGORY_META[category].titlePlaceholder}
            />
          </label>
          <label className="field">
            <span className="field-label">
              Link <span className="field-optional">optional</span>
            </span>
            <input
              className="input"
              type="url"
              inputMode="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="Reference link"
              autoComplete="off"
            />
          </label>
        </>
      )}

      <div className="field">
        <span className="field-label">First review</span>
        <div className="chip-row">
          {SCHEDULE_PRESETS.map((preset) => {
            const date = preset.getDate();
            return (
              <button
                key={preset.label}
                type="button"
                className="chip"
                aria-pressed={revisionDate === date}
                onClick={() => setRevisionDate(date)}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <input
          className="input"
          type="date"
          aria-label="Revision date"
          value={revisionDate}
          min={todayString()}
          onChange={(event) => setRevisionDate(event.target.value)}
        />
      </div>

      {showExtras ? (
        <>
          {coding && (
            <label className="field">
              <span className="field-label">
                Name <span className="field-optional">overrides the detected name</span>
              </span>
              <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
          )}
          <label className="field">
            <span className="field-label">
              Note <span className="field-optional">optional</span>
            </span>
            <textarea
              className="input"
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="The trick, the edge case, what tripped you up…"
            />
          </label>
        </>
      ) : (
        <button type="button" className="link-btn" onClick={() => setShowExtras(true)}>
          + Add a note{coding ? " or rename" : ""}
        </button>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
        {submitting ? "Adding…" : "Add revision"}
      </button>
    </form>
  );
}
