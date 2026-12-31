/**
 * Picking an event's first and last day on a calendar.
 *
 * Values are what `<input type="datetime-local">` holds ("2027-02-16T18:00",
 * "" when empty). Only the day part is ever replaced, as text, so a pick never
 * moves the clock time, whatever the timezone does in between. Turning the
 * value into a moment stays with the form that owns it.
 */
import { addDays, partitionOf, shiftPartition } from "@/lib/loot-period";

export type DateTimeRange = { startsAt: string; endsAt: string };
export type DaySpan = { start: string; end: string };

/** Clock times for a side that has none yet: the picked days count in full. */
export const DEFAULT_START_TIME = "00:00";
export const DEFAULT_END_TIME = "23:59";

const DAY_MS = 86_400_000;

/** The value's day, or null when it has none (also for a half-typed year). */
export function dayOf(value: string): string | null {
  const day = /^(\d{4}-\d{2}-\d{2})T/.exec(value)?.[1];
  return day && day >= "1970" ? day : null;
}

function withDay(value: string, day: string, fallbackTime: string): string {
  return `${day}T${/T(\d{2}:\d{2}.*)$/.exec(value)?.[1] ?? fallbackTime}`;
}

export function daySpan(a: string, b: string): DaySpan {
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}

/** Both days at once, in either order. */
export function pickDays(value: DateTimeRange, a: string, b: string): DateTimeRange {
  const { start, end } = daySpan(a, b);
  return {
    startsAt: withDay(value.startsAt, start, DEFAULT_START_TIME),
    endsAt: withDay(value.endsAt, end, DEFAULT_END_TIME),
  };
}

/** Only the last day; the start is left exactly as it is. */
export function pickLastDay(value: DateTimeRange, day: string): DateTimeRange {
  return { startsAt: value.startsAt, endsAt: withDay(value.endsAt, day, DEFAULT_END_TIME) };
}

/**
 * Only the first day, for a range that is still being picked. An end that
 * still comes after it stays; one that no longer does moves along by the same
 * number of days, so stopping here never leaves the dates back to front.
 */
export function pickFirstDay(value: DateTimeRange, day: string): DateTimeRange {
  const startsAt = withDay(value.startsAt, day, DEFAULT_START_TIME);
  const endDay = dayOf(value.endsAt);
  if (!endDay || value.endsAt > startsAt) return { startsAt, endsAt: value.endsAt };
  const oldStart = dayOf(value.startsAt);
  const length = oldStart && oldStart <= endDay ? daysBetween(oldStart, endDay) : 0;
  return { startsAt, endsAt: withDay(value.endsAt, addDays(day, length), DEFAULT_END_TIME) };
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

/** True when both are set and the end is not after the start. */
export function isBackToFront(value: DateTimeRange): boolean {
  return Boolean(dayOf(value.startsAt) && dayOf(value.endsAt) && value.endsAt <= value.startsAt);
}

/** The same day `delta` months on, or that month's last day if it is shorter. */
export function addMonths(day: string, delta: number): string {
  const month = shiftPartition(partitionOf(day), delta);
  const lastDay = new Date(Date.UTC(Math.floor(month / 100), month % 100, 0));
  const wanted = Number(day.slice(8));
  lastDay.setUTCDate(Math.min(wanted, lastDay.getUTCDate()));
  return lastDay.toISOString().slice(0, 10);
}

/** Where a key moves the focused day in a Monday-first grid; null for other keys. */
export function dayForKey(day: string, key: string, shift: boolean): string | null {
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  switch (key) {
    case "ArrowLeft":
      return addDays(day, -1);
    case "ArrowRight":
      return addDays(day, 1);
    case "ArrowUp":
      return addDays(day, -7);
    case "ArrowDown":
      return addDays(day, 7);
    case "Home":
      return addDays(day, -weekday);
    case "End":
      return addDays(day, 6 - weekday);
    case "PageUp":
      return addMonths(day, shift ? -12 : -1);
    case "PageDown":
      return addMonths(day, shift ? 12 : 1);
    default:
      return null;
  }
}

/** Today on the reader's own calendar, the clock the inputs are in. */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
