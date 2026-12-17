import { type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { heatmapLayout } from "../../shared/activity.ts";

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

const DAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", ""];
const CELL = 12;
const GAP = 3;

/**
 * GitHub-style calendar heatmap for one year: a column per week, Monday at the
 * top, one hue getting stronger as the value grows.
 */
export function Heatmap({
  year,
  today,
  tone,
  label,
  level,
  describe,
  onDayClick,
  legend = ["Less", "More"],
}: {
  year: number;
  today: string;
  tone: "green" | "amber";
  /** Accessible name for the whole chart. */
  label: string;
  level: (date: string) => HeatLevel;
  /** Tooltip text for a day. */
  describe: (date: string) => string;
  /** If set, past days (and today) can be clicked. */
  onDayClick?: (date: string) => void;
  legend?: [string, string];
}) {
  const { weeks, months } = useMemo(() => heatmapLayout(year), [year]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ date: string; left: number; top: number } | null>(null);

  // On a phone the year doesn't fit: start scrolled to the current week.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const todayWeek = weeks.findIndex((week) => week.includes(today));
    const target = todayWeek === -1 ? 0 : (todayWeek + 3) * (CELL + GAP) + 32 - scroller.clientWidth;
    scroller.scrollLeft = Math.max(0, target);
  }, [weeks, today]);

  const showTip = (event: PointerEvent<HTMLDivElement>) => {
    const cell = (event.target as HTMLElement).closest<HTMLElement>("[data-date]");
    const wrap = wrapRef.current;
    if (!cell || !wrap) return setTip(null);
    const box = cell.getBoundingClientRect();
    const outer = wrap.getBoundingClientRect();
    setTip({ date: cell.dataset.date!, left: box.left + box.width / 2 - outer.left, top: box.top - outer.top });
  };

  return (
    <div className={`heatmap tone-${tone}`} ref={wrapRef}>
      <div className="heatmap-scroll" ref={scrollRef} onScroll={() => setTip(null)}>
        <div
          className="heatmap-grid"
          role="img"
          aria-label={label}
          style={{ gridTemplateColumns: `28px repeat(${weeks.length}, ${CELL}px)` }}
          onPointerOver={showTip}
          onPointerLeave={() => setTip(null)}
          onClick={(event) => {
            const date = (event.target as HTMLElement).closest<HTMLElement>("[data-date]")?.dataset.date;
            if (date && onDayClick && date <= today) onDayClick(date);
          }}
        >
          {months.map((month) => (
            <span key={month.label} className="heatmap-month" style={{ gridColumn: month.week + 2, gridRow: 1 }}>
              {month.label}
            </span>
          ))}
          <span className="heatmap-day-gutter" aria-hidden="true" />
          {DAY_LABELS.map((day, index) =>
            day ? (
              <span key={day} className="heatmap-day" style={{ gridColumn: 1, gridRow: index + 2 }}>
                {day}
              </span>
            ) : null,
          )}
          {weeks.map((week, column) =>
            week.map((date, row) =>
              date ? (
                <span
                  key={date}
                  data-date={date}
                  data-level={date > today ? undefined : level(date)}
                  className={[
                    "heat-cell",
                    date > today && "is-future",
                    date === today && "is-today",
                    onDayClick && date <= today && "is-clickable",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={{ gridColumn: column + 2, gridRow: row + 2 }}
                />
              ) : null,
            ),
          )}
        </div>
      </div>

      {tip && (
        <div className="heatmap-tip" role="status" style={{ left: tip.left, top: tip.top }}>
          {tip.date > today ? "Not yet" : describe(tip.date)}
        </div>
      )}

      <div className="heatmap-legend" aria-hidden="true">
        <span>{legend[0]}</span>
        {([0, 1, 2, 3, 4] as const).map((value) => (
          <span key={value} className="heat-cell" data-level={value} />
        ))}
        <span>{legend[1]}</span>
      </div>
    </div>
  );
}
