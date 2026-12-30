/**
 * What the loot tracker can be asked for (one month, all-time or a run of days)
 * and the calendar arithmetic behind its date picker. Days are `YYYY-MM-DD`
 * strings in UTC, the clock drops are filed under, so they compare and sort as
 * plain text and never shift with the viewer's timezone.
 */
import { LOOT_ALL_TIME, type LootPeriod, type LootRange } from "@droptracker/api-types";

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");

export function isLootRange(period: LootPeriod | undefined): period is LootRange {
  return typeof period === "object";
}

/** Query string both the BFF route and the Web API read (no leading `?`). */
export function lootPeriodQuery(period: LootPeriod): string {
  return isLootRange(period) ? `start=${period.start}&end=${period.end}` : `partition=${period}`;
}

/** A real calendar day, not just the right shape (rejects 2026-02-30). */
export function isLootDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value);
}

/** Reads the period off a request; null when it is unusable. */
export function parseLootPeriod(params: URLSearchParams): { period?: LootPeriod } | null {
  const start = params.get("start");
  const end = params.get("end");
  if (start || end) {
    if (!start || !end || !isLootDay(start) || !isLootDay(end) || end < start) return null;
    return { period: { start, end } };
  }
  const raw = params.get("partition");
  if (!raw) return {};
  if (raw === LOOT_ALL_TIME) return { period: LOOT_ALL_TIME };
  return /^\d{6}$/.test(raw) ? { period: Number(raw) } : null;
}

export function lootToday(now: number = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function addDays(day: string, delta: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + delta * DAY_MS).toISOString().slice(0, 10);
}

export function partitionOf(day: string): number {
  return Number(day.slice(0, 4)) * 100 + Number(day.slice(5, 7));
}

export function shiftPartition(partition: number, delta: number): number {
  const months = Math.floor(partition / 100) * 12 + (partition % 100) - 1 + delta;
  return Math.floor(months / 12) * 100 + (months % 12) + 1;
}

/** The month's days in Monday-first weeks, padded with null to line up. */
export function monthGrid(partition: number): (string | null)[] {
  const year = Math.floor(partition / 100);
  const month = partition % 100;
  const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: count }, (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`),
  ];
}

/** A selection in progress: `end` is null until the second day is picked. */
export type LootDraft = { start: string; end: string | null };

/** First click starts a range, second finishes it (either order), third starts over. */
export function pickLootDay(draft: LootDraft | null, day: string): LootDraft {
  if (!draft || draft.end != null) return { start: day, end: null };
  return day < draft.start ? { start: day, end: draft.start } : { start: draft.start, end: day };
}
