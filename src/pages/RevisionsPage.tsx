import { useMemo, useState } from "react";
import { formatCountdown, formatLongDate, todayString, upcomingBucket, type UpcomingBucket } from "../../shared/dates.ts";
import { CATEGORIES, type Revision, type RevisionCategory } from "../../shared/types.ts";
import { AddRevisionForm } from "../components/AddRevisionForm.tsx";
import { Icon } from "../components/Icon.tsx";
import { RevisionCard } from "../components/RevisionCard.tsx";
import { RoutinesToday } from "../components/RoutinesToday.tsx";
import { Fab, PageHeader } from "../components/Shell.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { EmptyState, ErrorState, SkeletonList } from "../components/States.tsx";
import { CATEGORY_META } from "../lib/categories.ts";
import { Link } from "../lib/router.tsx";
import { contests, revisions } from "../lib/store.ts";

type Filter = "ALL" | RevisionCategory;
const BUCKETS: UpcomingBucket[] = ["This week", "Next 30 days", "Later"];

export function RevisionsPage() {
  const { data, status, error, reload } = revisions.use();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [adding, setAdding] = useState(false);
  const today = todayString();

  const { due, upcoming, counts } = useMemo(() => {
    const counts: Record<Filter, number> = { ALL: 0, CODING: 0, RIDDLE: 0, QUANT: 0 };
    const due: Revision[] = [];
    const upcoming = new Map<UpcomingBucket, Revision[]>(BUCKETS.map((bucket) => [bucket, []]));

    for (const revision of data) {
      counts.ALL++;
      counts[revision.category]++;
      if (filter !== "ALL" && revision.category !== filter) continue;
      if (revision.revisionDate <= today) due.push(revision);
      else upcoming.get(upcomingBucket(revision.revisionDate, today))!.push(revision);
    }
    return { due, upcoming, counts };
  }, [data, filter, today]);

  const upcomingTotal = BUCKETS.reduce((sum, bucket) => sum + upcoming.get(bucket)!.length, 0);

  return (
    <div className="page">
      <PageHeader title="Today" subtitle={formatLongDate(today)} />

      <NextContestBanner />

      <div className="split">
        <div className="stack-lg">
          <RoutinesToday today={today} />

          {counts.ALL > 0 && (
            <div className="filter-row" role="radiogroup" aria-label="Filter by category">
              {(["ALL", ...CATEGORIES] as Filter[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={filter === item}
                  className={`filter-chip ${item === "ALL" ? "" : CATEGORY_META[item].className}`}
                  onClick={() => setFilter(item)}
                >
                  {item === "ALL" ? "All" : CATEGORY_META[item].label}
                  <span className="filter-count">{counts[item]}</span>
                </button>
              ))}
            </div>
          )}

          {status === "loading" || status === "idle" ? (
            <SkeletonList count={3} />
          ) : status === "error" ? (
            <ErrorState message={error} onRetry={reload} />
          ) : (
            <>
              <section aria-labelledby="due-heading">
                <div className="section-head">
                  <h2 id="due-heading">Due</h2>
                  <span className={`count-pill ${due.length ? "is-hot" : ""}`}>{due.length}</span>
                </div>
                {due.length === 0 ? (
                  <EmptyState
                    icon="check"
                    title="All caught up"
                    body={counts.ALL === 0 ? "Add your first problem and it'll show up here when it's due." : "Nothing due today. Come back tomorrow."}
                  />
                ) : (
                  <div className="stack">
                    {due.map((revision) => (
                      <RevisionCard key={revision.id} revision={revision} today={today} />
                    ))}
                  </div>
                )}
              </section>

              {upcomingTotal > 0 && (
                <section aria-labelledby="upcoming-heading">
                  <div className="section-head">
                    <h2 id="upcoming-heading">Upcoming</h2>
                    <span className="count-pill">{upcomingTotal}</span>
                  </div>
                  <div className="stack-lg">
                    {BUCKETS.map((bucket) => {
                      const items = upcoming.get(bucket)!;
                      if (items.length === 0) return null;
                      return (
                        <div key={bucket}>
                          <h3 className="bucket-label">{bucket}</h3>
                          <div className="stack">
                            {items.map((revision) => (
                              <RevisionCard key={revision.id} revision={revision} today={today} />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        <aside className="split-aside desktop-only" aria-label="Add revision">
          <div className="card card-pad">
            <h2 className="card-title">Add revision</h2>
            <AddRevisionForm />
          </div>
        </aside>
      </div>

      <div className="mobile-only">
        <Fab label="Add revision" onClick={() => setAdding(true)} />
      </div>
      <Sheet open={adding} title="Add revision" onClose={() => setAdding(false)}>
        <AddRevisionForm onDone={() => setAdding(false)} />
      </Sheet>
    </div>
  );
}

function NextContestBanner() {
  const { data } = contests.use();
  const now = Date.now();
  const next = data.find((contest) => {
    const start = new Date(contest.startsAt).getTime();
    return start > now - 2 * 60 * 60 * 1000 && start < now + 7 * 24 * 60 * 60 * 1000;
  });
  if (!next) return null;

  const countdown = formatCountdown(next.startsAt, now);
  return (
    <Link to="/contests" className={`banner ${countdown === "Live now" ? "is-live" : ""}`}>
      <Icon name="trophy" size={18} />
      <span className="banner-text">
        <strong>{next.title}</strong>
        {next.platform && <span> · {next.platform}</span>}
      </span>
      <span className="banner-countdown">{countdown}</span>
    </Link>
  );
}
