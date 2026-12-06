/**
 * Large-field event helpers: what changes once an event has too many teams to
 * show every one of them.
 *
 * A free-for-all (formation_mode "solo") makes one team per entrant, so a clan
 * event can carry hundreds of "teams" (event 160: 289 players, 27 tasks). The
 * overview used to draw every team everywhere: a chip per team, a card per
 * team, a progress bar per (task, team), which came to ~7,800 bars. Past
 * LARGE_FIELD the surfaces show a short leaderboard with the viewer's own entry
 * pinned, plus search and "show all". Pure and unit-tested; the components only
 * render what these return.
 */

import { msg } from "@/lib/i18n";
// i18n-area: events

/** More teams than this and a surface switches to its compact, top-N form. */
export const LARGE_FIELD = 12;

/** Teams shown in a compact leaderboard (standings strip, sidebar). */
export const TOP_TEAMS = 10;

/** Teams shown per task in the compact task board. */
export const TOP_PER_TASK = 3;

export function isLargeField(count: number): boolean {
  return count > LARGE_FIELD;
}

/** How the page names a competitor. A solo event's "teams" are players. */
export type TeamNoun = { one: string; many: string; One: string; Many: string };

export function teamNoun(solo: boolean | null | undefined): TeamNoun {
  return solo
    ? { one: msg("player"), many: msg("players"), One: msg("Player"), Many: msg("Players") }
    : { one: msg("team"), many: msg("teams"), One: msg("Team"), Many: msg("Teams") };
}

export function isSoloEvent(event: { formation_mode?: string | null }): boolean {
  return event.formation_mode === "solo";
}

export type Ranked<T> = { item: T; rank: number; pinned: boolean };

/**
 * The first `limit` entries of an already-ranked list, plus the viewer's entry
 * when it ranks below the cut. `rank` is the 1-based position in the full list,
 * so a pinned entry still shows its real place ("#147").
 */
export function topWithPinned<T extends { id: number }>(
  ranked: readonly T[],
  limit: number,
  pinId?: number | null,
): Ranked<T>[] {
  const out: Ranked<T>[] = ranked
    .slice(0, Math.max(0, limit))
    .map((item, i) => ({ item, rank: i + 1, pinned: false }));
  if (pinId != null && !out.some((r) => r.item.id === pinId)) {
    const idx = ranked.findIndex((t) => t.id === pinId);
    if (idx >= 0) out.push({ item: ranked[idx]!, rank: idx + 1, pinned: true });
  }
  return out;
}

/** The minimum a rollup cell needs to rank teams on one task. */
export type TaskCellLike = {
  progress?: number;
  completed?: boolean;
  completions?: number;
  target?: number;
};

/**
 * A sortable score for one team on one task: completed first (and more laps
 * ahead of fewer), then the share of the target reached. Unknown targets fall
 * back to the raw progress, which still orders teams correctly within a task.
 */
export function taskStanding(cell: TaskCellLike | undefined, fallbackTarget = 0): number {
  if (!cell) return 0;
  const laps = cell.completions ?? 0;
  if (cell.completed) return 2 + laps;
  const target = cell.target ?? fallbackTarget;
  const progress = cell.progress ?? 0;
  if (progress <= 0 && laps <= 0) return 0;
  const frac = target > 0 ? Math.min(progress / target, 0.999) : Math.min(progress / 1e9, 0.999);
  return laps > 0 ? 1 + laps + frac / 1000 : frac;
}

/**
 * Teams ordered by how far along they are on one task, best first, keeping
 * only those with any progress (a bar at 0 says nothing in a 289-team field).
 * Ties keep the input order (sort is stable), so pass teams in standings order.
 */
export function rankTeamsOnTask<T extends { id: number }>(
  teams: readonly T[],
  cellFor: (teamId: number) => TaskCellLike | undefined,
  fallbackTarget = 0,
): T[] {
  return teams
    .map((t) => ({ t, s: taskStanding(cellFor(t.id), fallbackTarget) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((r) => r.t);
}
