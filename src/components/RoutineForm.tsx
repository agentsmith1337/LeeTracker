import { type FormEvent, useState } from "react";
import type { Routine } from "../../shared/types.ts";
import { errorMessage } from "../lib/api.ts";
import { routines, saveRoutine } from "../lib/store.ts";

const SUGGESTIONS = [
  { name: "HDLBits", url: "https://hdlbits.01xz.net/wiki/Main_Page" },
  { name: "TryHackMe lab", url: "https://tryhackme.com/dashboard" },
  { name: "Kaggle daily", url: "https://www.kaggle.com" },
];

export function RoutineForm({ routine, onDone }: { routine: Routine | null; onDone: () => void }) {
  const [name, setName] = useState(routine?.name ?? "");
  const [url, setUrl] = useState(routine?.url ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const existing = new Set(routines.get().data.map((item) => item.name.toLowerCase()));
  const suggestions = routine ? [] : SUGGESTIONS.filter((item) => !existing.has(item.name.toLowerCase()));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!name.trim()) return setError("Give the routine a name.");
    setSaving(true);
    try {
      await saveRoutine({ name: name.trim(), url: url.trim() || null }, routine?.id);
      onDone();
    } catch (saveError) {
      setError(errorMessage(saveError, "Couldn't save the routine."));
      setSaving(false);
    }
  };

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {suggestions.length > 0 && (
        <div className="field">
          <span className="field-label">Quick pick</span>
          <div className="chip-row">
            {suggestions.map((item) => (
              <button
                key={item.name}
                type="button"
                className="chip"
                aria-pressed={name === item.name}
                onClick={() => {
                  setName(item.name);
                  setUrl(item.url);
                }}
              >
                {item.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="field">
        <span className="field-label">Name</span>
        <input
          className="input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="HDLBits"
          maxLength={80}
          autoFocus={!routine}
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
          placeholder="https://hdlbits.01xz.net"
        />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
        {saving ? "Saving…" : routine ? "Save changes" : "Add routine"}
      </button>
    </form>
  );
}
