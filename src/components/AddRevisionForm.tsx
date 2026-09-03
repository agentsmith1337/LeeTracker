"use client";

import { FormEvent, useState } from "react";
import { CATEGORY_META } from "@/lib/categories";
import { SCHEDULE_PRESETS, todayString } from "@/lib/dates";
import {
  detectPlatform,
  extractProblemName,
} from "@/lib/extractProblemName";
import type { RevisionCategory } from "@/types/revision";

const CATEGORIES: RevisionCategory[] = ["CODING", "RIDDLE", "QUANT"];

const FIELD_CLASS =
  "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none placeholder:text-zinc-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100";

interface AddRevisionFormProps {
  onAdd: (payload: {
    category: RevisionCategory;
    title: string;
    description?: string;
    url?: string;
    platform?: string;
    revisionDate: string;
  }) => Promise<void>;
}

export function AddRevisionForm({ onAdd }: AddRevisionFormProps) {
  const [category, setCategory] = useState<RevisionCategory>("CODING");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [revisionDate, setRevisionDate] = useState("");
  const [showExtras, setShowExtras] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const previewName =
    category === "CODING" && url.trim()
      ? title.trim() || extractProblemName(url.trim())
      : "";

  const resetForm = () => {
    setUrl("");
    setTitle("");
    setDescription("");
    setRevisionDate("");
    setShowExtras(false);
    setError("");
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      if (!revisionDate) {
        throw new Error("Please pick a revision date.");
      }

      if (category === "CODING") {
        const trimmedUrl = url.trim();
        if (!trimmedUrl) throw new Error("Please enter a problem URL.");
        try {
          new URL(trimmedUrl);
        } catch {
          throw new Error("Please enter a valid URL.");
        }

        await onAdd({
          category,
          title: title.trim() || extractProblemName(trimmedUrl),
          description: description.trim() || undefined,
          url: trimmedUrl,
          platform: detectPlatform(trimmedUrl),
          revisionDate,
        });
      } else {
        const trimmedTitle = title.trim();
        if (!trimmedTitle) throw new Error("Please enter a title.");

        const trimmedUrl = url.trim();
        if (trimmedUrl) {
          try {
            new URL(trimmedUrl);
          } catch {
            throw new Error("Please enter a valid URL.");
          }
        }

        await onAdd({
          category,
          title: trimmedTitle,
          description: description.trim() || undefined,
          url: trimmedUrl || undefined,
          revisionDate,
        });
      }

      resetForm();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Failed to add revision.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <h2 className="mb-3 text-base font-semibold text-zinc-900 dark:text-zinc-100">
        Add Revision
      </h2>

      <div className="mb-3 flex gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800">
        {CATEGORIES.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => {
              setCategory(item);
              setError("");
            }}
            className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
              category === item
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-100"
                : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            {CATEGORY_META[item].label}
          </button>
        ))}
      </div>

      <div className="space-y-2.5">
        {category === "CODING" ? (
          <div>
            <label
              htmlFor="url"
              className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              Problem URL
            </label>
            <input
              id="url"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="LeetCode, GFG, Code 360, InterviewBit, AtCoder…"
              className={FIELD_CLASS}
            />
            {previewName && (
              <p className="mt-1 truncate text-xs text-zinc-500">
                Detected:{" "}
                <span className="font-medium text-zinc-700 dark:text-zinc-200">
                  {previewName}
                </span>
              </p>
            )}
          </div>
        ) : (
          <>
            <div>
              <label
                htmlFor="title"
                className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Title
              </label>
              <input
                id="title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={
                  category === "RIDDLE"
                    ? "e.g. River crossing puzzle"
                    : "e.g. Probability — Bayes theorem"
                }
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label
                htmlFor="optional-url"
                className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Link <span className="font-normal">(optional)</span>
              </label>
              <input
                id="optional-url"
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="Reference link, if any"
                className={FIELD_CLASS}
              />
            </div>
          </>
        )}

        <div>
          <p className="mb-1 text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Schedule from today
          </p>
          <div className="mb-2 grid grid-cols-4 gap-1">
            {SCHEDULE_PRESETS.map((preset) => {
              const date = preset.getDate();
              const selected = revisionDate === date;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setRevisionDate(date)}
                  className={`rounded-lg border px-1 py-1.5 text-[11px] font-semibold transition-colors ${
                    selected
                      ? "border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500 dark:bg-amber-950 dark:text-amber-100"
                      : "border-zinc-200 bg-white text-zinc-700 hover:border-amber-300 hover:bg-amber-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <input
            id="revisionDate"
            type="date"
            aria-label="Revision date"
            value={revisionDate}
            min={todayString()}
            onChange={(event) => setRevisionDate(event.target.value)}
            className={FIELD_CLASS}
          />
        </div>

        <button
          type="button"
          onClick={() => setShowExtras((value) => !value)}
          className="text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
        >
          {showExtras ? "Hide extras" : "Name override & note"}
        </button>

        {showExtras && (
          <>
            {category === "CODING" && (
              <input
                id="coding-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Name override (optional)"
                className={FIELD_CLASS}
              />
            )}
            <textarea
              id="description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
              placeholder="What to remember when this comes due…"
              className={`${FIELD_CLASS} resize-y`}
            />
          </>
        )}

        {error && <p className="text-sm text-rose-600">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-600 disabled:opacity-60"
        >
          {submitting ? "Adding..." : "Add to tracker"}
        </button>
      </div>
    </form>
  );
}
