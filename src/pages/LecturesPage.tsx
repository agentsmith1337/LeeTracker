import { type FormEvent, useState } from "react";
import type { LecturePlaylist, LectureVideo } from "../../shared/types.ts";
import { Icon } from "../components/Icon.tsx";
import { PageHeader } from "../components/Shell.tsx";
import { EmptyState, ErrorState, SkeletonList } from "../components/States.tsx";
import { errorMessage } from "../lib/api.ts";
import { showError } from "../lib/toast.ts";
import { deletePlaylist, importPlaylist, movePlaylist, playlists, setVideoWatched } from "../lib/store.ts";

function thumbnail(videoId: string | null) {
  return videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : null;
}

export function LecturesPage() {
  const { data, status, error, reload } = playlists.use();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="page page-narrow">
      <PageHeader title="Lectures" subtitle="YouTube playlists, tracked video by video" />

      <ImportForm />

      {status === "loading" || status === "idle" ? (
        <SkeletonList count={2} />
      ) : status === "error" ? (
        <ErrorState message={error} onRetry={reload} />
      ) : data.length === 0 ? (
        <EmptyState icon="lectures" title="No playlists yet" body="Paste a public YouTube playlist link above to import every lecture in order." />
      ) : (
        <div className="stack">
          {data.map((playlist, index) => (
            <PlaylistCard
              key={playlist.id}
              playlist={playlist}
              expanded={expanded.has(playlist.id)}
              onToggle={() => toggle(playlist.id)}
              isFirst={index === 0}
              isLast={index === data.length - 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ImportForm() {
  const [url, setUrl] = useState("");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!url.trim()) return setError("Paste a playlist link first.");
    setImporting(true);
    try {
      await importPlaylist(url.trim());
      setUrl("");
    } catch (importError) {
      setError(errorMessage(importError, "Couldn't import that playlist."));
    } finally {
      setImporting(false);
    }
  };

  return (
    <form className="card card-pad import-form" onSubmit={handleSubmit} noValidate>
      <label className="field">
        <span className="field-label">Import a playlist</span>
        <div className="input-group">
          <input
            className="input"
            type="url"
            inputMode="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://www.youtube.com/playlist?list=…"
            disabled={importing}
            autoComplete="off"
          />
          <button type="submit" className="btn btn-primary" disabled={importing}>
            {importing ? <span className="spinner" aria-label="Importing" /> : <Icon name="download" size={18} />}
            <span>{importing ? "Fetching…" : "Import"}</span>
          </button>
        </div>
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function PlaylistCard({
  playlist,
  expanded,
  onToggle,
  isFirst,
  isLast,
}: {
  playlist: LecturePlaylist;
  expanded: boolean;
  onToggle: () => void;
  isFirst: boolean;
  isLast: boolean;
}) {
  const [deleting, setDeleting] = useState(false);
  const total = playlist.videos.length;
  const watched = playlist.videos.filter((video) => video.watched).length;
  const percent = total ? Math.round((watched / total) * 100) : 0;
  const upNext = playlist.videos.find((video) => !video.watched);
  const cover = thumbnail(upNext?.videoId ?? playlist.videos[0]?.videoId ?? null);

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${playlist.title || "this playlist"}" and its progress?`)) return;
    setDeleting(true);
    try {
      await deletePlaylist(playlist.id);
    } catch (error) {
      showError(errorMessage(error, "Couldn't delete the playlist."));
      setDeleting(false);
    }
  };

  return (
    <section className={`card playlist ${percent === 100 ? "is-complete" : ""}`}>
      <div className="playlist-head">
        {cover && <img className="playlist-cover" src={cover} alt="" loading="lazy" />}
        <div className="playlist-info">
          <h2 className="playlist-title">{playlist.title || "Untitled playlist"}</h2>
          <div className="progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Watched">
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
          <p className="playlist-stats">
            {watched} of {total} watched · {percent}%
          </p>
        </div>
      </div>

      {upNext?.url && (
        <a className="up-next" href={upNext.url} target="_blank" rel="noopener noreferrer">
          <Icon name="play" size={16} />
          <span className="up-next-label">Up next</span>
          <span className="up-next-title">
            {upNext.position}. {upNext.title}
          </span>
        </a>
      )}

      <div className="playlist-actions">
        <button type="button" className="disclosure" aria-expanded={expanded} onClick={onToggle}>
          <Icon name="chevronDown" size={18} className="disclosure-icon" />
          {expanded ? "Hide videos" : `Show ${total} videos`}
        </button>
        <div className="playlist-tools">
          <button type="button" className="icon-btn" aria-label="Move up" title="Move up" disabled={isFirst} onClick={() => void movePlaylist(playlist.id, -1)}>
            <Icon name="arrowUp" size={17} />
          </button>
          <button type="button" className="icon-btn" aria-label="Move down" title="Move down" disabled={isLast} onClick={() => void movePlaylist(playlist.id, 1)}>
            <Icon name="arrowDown" size={17} />
          </button>
          <a className="icon-btn" href={playlist.url} target="_blank" rel="noopener noreferrer" aria-label="Open on YouTube" title="Open on YouTube">
            <Icon name="external" size={17} />
          </a>
          <button type="button" className="icon-btn icon-btn-danger" aria-label="Delete playlist" title="Delete" disabled={deleting} onClick={() => void handleDelete()}>
            <Icon name="trash" size={17} />
          </button>
        </div>
      </div>

      {expanded && (
        <ol className="video-list">
          {playlist.videos.map((video) => (
            <VideoRow key={video.id} video={video} isNext={video.id === upNext?.id} />
          ))}
        </ol>
      )}
    </section>
  );
}

function VideoRow({ video, isNext }: { video: LectureVideo; isNext: boolean }) {
  const thumb = thumbnail(video.videoId);
  return (
    <li className={`video ${video.watched ? "is-watched" : ""} ${isNext ? "is-next" : ""}`}>
      <button
        type="button"
        className="check"
        role="checkbox"
        aria-checked={video.watched}
        aria-label={`Mark "${video.title}" as ${video.watched ? "not watched" : "watched"}`}
        onClick={() => void setVideoWatched(video.id, !video.watched)}
      >
        <Icon name="check" size={14} />
      </button>
      <span className="video-pos">{video.position}</span>
      {thumb && <img className="video-thumb" src={thumb} alt="" loading="lazy" />}
      {video.url ? (
        <a className="video-title" href={video.url} target="_blank" rel="noopener noreferrer">
          {video.title}
        </a>
      ) : (
        <span className="video-title">{video.title}</span>
      )}
    </li>
  );
}
