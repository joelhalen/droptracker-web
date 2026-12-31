"use client";

/**
 * Month calendar for an event's first and last day, shown with the date and
 * time inputs it fills in. With a mouse, press on the first day and drag to
 * the last; holding the pointer over a month arrow turns the page mid-drag.
 * A click, a tap or Enter picks the first day and the next one picks the last.
 * Touch only ever taps, so dragging a finger still scrolls the page.
 *
 * It reads and writes the inputs' own local values and only replaces the day
 * part (lib/date-range), so clock times and the timezone stay the form's.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  dayForKey,
  dayOf,
  daySpan,
  isBackToFront,
  localToday,
  pickDays,
  pickFirstDay,
  pickLastDay,
  type DateTimeRange,
  type DaySpan,
} from "@/lib/date-range";
import { addDays, monthGrid, partitionOf, shiftPartition } from "@/lib/loot-period";
import { intlLocale } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";

/** How long the pointer rests on a month arrow, mid-drag, per page. */
const PAGE_MS = 600;
const WIDE = "(min-width: 768px)";
const NAV_CLASS =
  "hover:bg-osrs-bronze/30 focus-visible:outline-osrs-gold rounded px-3 py-1 text-base focus-visible:outline-2";

type Drag = { anchor: string; over: string; moved: boolean };
/** A first day was picked and the last is still to come. */
type Pending = { anchor: string; before: DateTimeRange };

export function DateRangeCalendar({
  startsAt,
  endsAt,
  onChange,
  startLocked = false,
  disabled = false,
  compact = false,
  className = "",
}: DateTimeRange & {
  onChange: (next: DateTimeRange) => void;
  /** The event is already running: picking only moves the end. */
  startLocked?: boolean;
  /** Shows the dates without letting them be picked. */
  disabled?: boolean;
  /** One month, also on wide screens. */
  compact?: boolean;
  className?: string;
}) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  // The day it is depends on the reader's clock, so nothing renders before then.
  const [today, setToday] = useState<string | null>(null);
  const [wide, setWide] = useState(false);
  const [view, setView] = useState(0);
  const [focusDay, setFocusDay] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [drag, setDragState] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const skipClick = useRef(false);
  const wantsFocus = useRef(false);
  const pageTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const value: DateTimeRange = { startsAt, endsAt };
  const startDay = dayOf(startsAt);
  const endDay = dayOf(endsAt);
  const months = wide && !compact ? 2 : 1;
  const lastView = view ? shiftPartition(view, months - 1) : 0;

  useEffect(() => {
    setToday(localToday());
    const mq = window.matchMedia(WIDE);
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Follow dates that were typed, loaded or reset, unless one is on screen.
  useEffect(() => {
    if (!today) return;
    const days = (startLocked ? [endDay, startDay] : [startDay, endDay]).filter((d) => d != null);
    setView((shown) => {
      const last = shiftPartition(shown || partitionOf(today), months - 1);
      if (shown && days.some((d) => partitionOf(d) >= shown && partitionOf(d) <= last)) return shown;
      return days[0] ? partitionOf(days[0]) : shown || partitionOf(today);
    });
    // Only when the dates themselves change: turning pages must stick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, startDay, endDay]);

  useLayoutEffect(() => {
    if (!wantsFocus.current || !focusDay) return;
    const cell = root.current?.querySelector<HTMLElement>(`[data-day="${focusDay}"]`);
    if (!cell) return; // its month is not on screen yet
    wantsFocus.current = false;
    cell.focus();
  }, [focusDay, view]);

  const stopPaging = useCallback(() => {
    if (pageTimer.current) clearInterval(pageTimer.current);
    pageTimer.current = null;
  }, []);
  useEffect(() => stopPaging, [stopPaging]);

  const setDrag = (next: Drag | null) => {
    dragRef.current = next;
    setDragState(next);
  };

  const finishDrag = (commit: boolean) => {
    const done = dragRef.current;
    if (!done) return;
    setDrag(null);
    stopPaging();
    // An unmoved press is a click, and the click event handles it.
    if (!done.moved) return;
    skipClick.current = true;
    setTimeout(() => {
      skipClick.current = false;
    }, 0);
    setPending(null);
    if (!commit) return;
    setFocusDay(done.over);
    onChange(startLocked ? pickLastDay(value, done.over) : pickDays(value, done.anchor, done.over));
  };
  const finishDragRef = useRef(finishDrag);
  finishDragRef.current = finishDrag;

  // The button can be let go anywhere, so the end of a drag is the window's.
  const dragging = drag != null;
  useEffect(() => {
    if (!dragging) return;
    const up = () => finishDragRef.current(true);
    const cancel = () => finishDragRef.current(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
    };
  }, [dragging]);

  const canPick = (day: string) => !disabled && !(startLocked && startDay && day < startDay);

  const pick = (day: string) => {
    if (!canPick(day)) return;
    setFocusDay(day);
    setOver(null);
    if (startLocked) {
      onChange(pickLastDay(value, day));
    } else if (pending) {
      setPending(null);
      onChange(pickDays(value, pending.anchor, day));
    } else {
      setPending({ anchor: day, before: value });
      onChange(pickFirstDay(value, day));
    }
  };

  const enterDay = (day: string, e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !canPick(day)) return;
    const current = dragRef.current;
    if (!current) {
      setOver(day);
    } else if (!(e.buttons & 1)) {
      // Let go outside the browser window, where nothing told us.
      finishDrag(true);
    } else if (current.over !== day) {
      setDrag({ ...current, over: day, moved: true });
    }
  };

  const onDayKey = (day: string, e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(day);
      return;
    }
    if (e.key === "Escape" && pending) {
      e.preventDefault();
      e.stopPropagation();
      setPending(null);
      setOver(null);
      // The page turns back to the dates that return, so focus goes with it.
      wantsFocus.current = true;
      setFocusDay(dayOf(pending.before.startsAt) ?? day);
      onChange(pending.before);
      return;
    }
    const next = dayForKey(day, e.key, e.shiftKey);
    if (!next) return;
    e.preventDefault();
    wantsFocus.current = true;
    setFocusDay(next);
    setOver(next);
    const month = partitionOf(next);
    if (month < view) setView(month);
    else if (month > lastView) setView(shiftPartition(month, 1 - months));
  };

  if (!today || !view) return <div className={`h-72 ${className}`} aria-hidden />;

  // What the band covers right now: the gesture in progress, else the dates.
  let span: DaySpan | null = null;
  if (drag?.moved) {
    span = startLocked ? daySpan(startDay ?? drag.over, drag.over) : daySpan(drag.anchor, drag.over);
  } else if (pending) {
    span = daySpan(pending.anchor, over ?? pending.anchor);
  } else if (startDay || endDay) {
    const start = startDay ?? endDay!;
    const end = endDay ?? startDay!;
    span = start <= end ? { start, end } : { start, end: start };
  }

  const locale = t.locale === "nl" ? intlLocale(t.locale) : "en-GB";
  const format = (day: string, options: Intl.DateTimeFormatOptions) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { ...options, timeZone: "UTC" });
  const longLabel = (day: string) =>
    format(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const shortLabel = (day: string) =>
    format(day, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

  const shown = Array.from({ length: months }, (_, i) => shiftPartition(view, i));
  const isShown = (day: string | null): day is string =>
    day != null && partitionOf(day) >= view && partitionOf(day) <= lastView;
  // Exactly one day takes Tab; the arrow keys move from there.
  const tabDay =
    [focusDay, startLocked ? endDay : startDay, endDay, today].find(isShown) ??
    `${Math.floor(view / 100)}-${String(view % 100).padStart(2, "0")}-01`;

  let status: string;
  if (drag?.moved && span) {
    status = t("{start} to {end}", { start: shortLabel(span.start), end: shortLabel(span.end) });
  } else if (pending) {
    status =
      over && over !== pending.anchor && span
        ? t("{start} to {end}", { start: shortLabel(span.start), end: shortLabel(span.end) })
        : t("Starts {start}. Now pick the last day.", { start: shortLabel(pending.anchor) });
  } else if (startDay && endDay) {
    status = t("{start} to {end}", { start: shortLabel(startDay), end: shortLabel(endDay) });
  } else if (startDay) {
    status = t("Starts {start}. No end date yet.", { start: shortLabel(startDay) });
  } else if (endDay) {
    status = t("Ends {end}. No start date yet.", { end: shortLabel(endDay) });
  } else {
    status = t("No dates picked yet.");
  }

  const arrow = (delta: -1 | 1) => {
    const page = () => setView((v) => shiftPartition(v, delta));
    return (
      <button
        type="button"
        className={NAV_CLASS}
        aria-label={delta < 0 ? t("Previous month") : t("Next month")}
        onClick={() => {
          if (!skipClick.current) page();
        }}
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse" || !dragRef.current) return;
          stopPaging();
          pageTimer.current = setInterval(page, PAGE_MS);
        }}
        onPointerLeave={stopPaging}
      >
        {delta < 0 ? "‹" : "›"}
      </button>
    );
  };

  return (
    <div
      ref={root}
      role="group"
      aria-label={t("Choose dates")}
      onPointerLeave={() => setOver(null)}
      onBlur={(e) => {
        // Moving on after the first day keeps what the inputs already show.
        if (!root.current?.contains(e.relatedTarget)) {
          setPending(null);
          setOver(null);
        }
      }}
      className={`border-osrs-bronze/40 bg-osrs-surface-2/70 w-full rounded-lg border p-3 select-none ${
        months === 2 ? "max-w-xl" : "max-w-xs"
      } ${className}`}
    >
      <div className="flex gap-6">
        {shown.map((month, i) => {
          const grid = monthGrid(month);
          const first = grid.find((d) => d != null)!;
          const title = format(first, { month: "long", year: "numeric" });
          return (
            <div key={i} className="min-w-0 flex-1">
              <div className="mb-1 grid grid-cols-[2.5rem_1fr_2.5rem] items-center">
                <span>{i === 0 && arrow(-1)}</span>
                <span className="text-center text-sm font-medium" aria-live="polite">
                  {title}
                </span>
                <span className="text-right">{i === months - 1 && arrow(1)}</span>
              </div>
              <table
                role="grid"
                aria-label={title}
                aria-multiselectable="true"
                aria-disabled={disabled || undefined}
                className="w-full table-fixed border-separate border-spacing-x-0 border-spacing-y-0.5 text-center"
              >
                <thead>
                  <tr>
                    {/* 2024-01-01 was a Monday. */}
                    {Array.from({ length: 7 }, (_, d) => addDays("2024-01-01", d)).map((d) => (
                      <th
                        key={d}
                        scope="col"
                        abbr={format(d, { weekday: "long" })}
                        className="text-osrs-parchment-dark/50 pb-1 text-[10px] font-normal"
                      >
                        {format(d, { weekday: "short" })}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {/* Always six weeks, so turning the page never moves the form. */}
                  {Array.from({ length: 6 }, (_, week) => (
                    <tr key={week}>
                      {Array.from({ length: 7 }, (_, column) => {
                        const day = grid[week * 7 + column];
                        if (!day) return <td key={column} className="h-9 p-0" />;
                        const inside = span != null && day >= span.start && day <= span.end;
                        const edge = inside && (day === span!.start || day === span!.end);
                        const enabled = canPick(day);
                        return (
                          <td
                            key={column}
                            role="gridcell"
                            data-day={day}
                            tabIndex={day === tabDay ? 0 : -1}
                            aria-label={longLabel(day)}
                            aria-selected={inside}
                            aria-disabled={!enabled || undefined}
                            aria-current={day === today ? "date" : undefined}
                            onPointerDown={(e) => {
                              skipClick.current = false;
                              if (e.pointerType !== "mouse" || e.button !== 0 || !enabled) return;
                              setDrag({ anchor: day, over: day, moved: false });
                            }}
                            onPointerEnter={(e) => enterDay(day, e)}
                            onClick={() => {
                              if (!skipClick.current) pick(day);
                            }}
                            onKeyDown={(e) => onDayKey(day, e)}
                            className={`focus-visible:outline-osrs-gold-bright h-9 touch-manipulation p-0 text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-offset-1 ${
                              enabled ? "cursor-pointer" : "cursor-not-allowed"
                            } ${inside ? "bg-osrs-bronze/50" : ""} ${
                              inside && day === span!.start ? "rounded-l-md" : ""
                            } ${inside && day === span!.end ? "rounded-r-md" : ""}`}
                          >
                            <span
                              className={`flex h-full items-center justify-center rounded-md ${
                                edge
                                  ? "bg-osrs-gold text-osrs-brown-dark font-bold"
                                  : enabled
                                    ? "hover:bg-osrs-bronze/40"
                                    : ""
                              } ${!edge && !enabled ? "opacity-30" : ""} ${
                                !edge && enabled && !inside && day < today ? "opacity-60" : ""
                              } ${day === today && !edge ? "text-osrs-gold-bright font-semibold underline underline-offset-4" : ""}`}
                            >
                              {Number(day.slice(8))}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>

      <p role="status" className="text-osrs-parchment mt-2 text-xs">
        {status}
      </p>
      {!drag?.moved && !pending && isBackToFront(value) && (
        <p role="alert" className="text-osrs-red mt-1 text-xs">
          {t("The end is not after the start. Check the dates and times.")}
        </p>
      )}
      {!disabled && (
        <p className="text-osrs-parchment-dark/60 mt-1 text-xs">
          {startLocked
            ? t("This event has already started, so the calendar only moves the end.")
            : t("Drag across the days, or pick the first day and then the last. The times stay as you set them.")}
        </p>
      )}
    </div>
  );
}
