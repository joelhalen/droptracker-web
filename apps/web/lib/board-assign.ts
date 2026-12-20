/**
 * Drag-and-drop task placement for the board-game designer: the pure rules.
 *
 * The designer's task palette lets an admin drop a task (or a difficulty
 * tier) onto a tile, drag one tile's binding onto another tile (a swap), or
 * drag it back to the palette (an unpin). Every one of those is a plain
 * tiles-array transform, kept here so it is unit-tested and the component
 * only routes pointer events.
 *
 * A tile holds exactly one binding: a pinned task (`taskId`), a difficulty
 * tier (`difficulty`: the tile rolls a random pool task of that tier per
 * landing), or nothing. Pinning clears the tier and vice versa, matching the
 * tile editor and buildInput (task_id wins over difficulty on save).
 */
import type { EventTask, EventTaskDifficulty } from "@droptracker/api-types";
import { isBoardInstance } from "@/lib/board-tasks";

export type TileBinding = {
  taskId: number | null;
  difficulty: EventTaskDifficulty | null;
};

/** What is being dragged (or armed by tap-to-place). */
export type AssignPayload =
  | { kind: "task"; taskId: number }
  | { kind: "tier"; difficulty: EventTaskDifficulty }
  | { kind: "tile"; idx: number };

export const payloadId = (p: AssignPayload): string =>
  p.kind === "task"
    ? `task:${p.taskId}`
    : p.kind === "tier"
      ? `tier:${p.difficulty}`
      : `tile:${p.idx}`;

const sameBinding = (a: TileBinding, b: TileBinding): boolean =>
  a.taskId === b.taskId && (a.taskId != null || a.difficulty === b.difficulty);

const withBinding = <T extends TileBinding>(tile: T, b: TileBinding): T => ({
  ...tile,
  taskId: b.taskId,
  difficulty: b.taskId != null ? null : b.difficulty,
});

/**
 * Apply a drop of `payload` onto tile `target`. Returns the new tiles, or
 * null when nothing would change (bad index, same tile, same binding) so the
 * caller can skip the undo entry and the autosave.
 *
 * - task → pin it (the tier is cleared). A task may sit on several tiles.
 * - tier → set the tier (any pin is cleared).
 * - tile → swap the two tiles' bindings. Only bindings move: position,
 *   label, tile kind and chute/ladder links stay with their tile.
 */
export function applyDrop<T extends TileBinding>(
  tiles: readonly T[],
  payload: AssignPayload,
  target: number,
): T[] | null {
  const dest = tiles[target];
  if (!dest) return null;
  if (payload.kind === "tile") {
    const src = tiles[payload.idx];
    if (!src || payload.idx === target || sameBinding(src, dest)) return null;
    return tiles.map((t, i) =>
      i === target ? withBinding(t, src) : i === payload.idx ? withBinding(t, dest) : t,
    );
  }
  const next: TileBinding =
    payload.kind === "task"
      ? { taskId: payload.taskId, difficulty: null }
      : { taskId: null, difficulty: payload.difficulty };
  if (sameBinding(dest, next)) return null;
  return tiles.map((t, i) => (i === target ? withBinding(t, next) : t));
}

/**
 * Take a tile's pinned task off (dragged back to the palette). The tile falls
 * back to `fallback` — the designer passes its easy→elite cycle for that
 * position, so an unpinned tile still rolls something rather than going
 * dead. A tile with no pin is left alone (null = no change).
 */
export function unpinTile<T extends TileBinding>(
  tiles: readonly T[],
  idx: number,
  fallback: EventTaskDifficulty,
): T[] | null {
  const tile = tiles[idx];
  if (!tile || tile.taskId == null) return null;
  return tiles.map((t, i) =>
    i === idx ? withBinding(t, { taskId: null, difficulty: fallback }) : t,
  );
}

/**
 * The tile a pointer is over, in a board laid out at `width` × `height`
 * pixels: the nearest tile centre within `radius` px, or null. Tiles are
 * small circles at fractional positions, so a nearest-within-radius test is
 * far more forgiving than requiring the pointer to be exactly on a marker.
 */
export function nearestTile(
  point: { x: number; y: number },
  tiles: readonly { x: number; y: number }[],
  width: number,
  height: number,
  radius: number,
): number | null {
  if (width <= 0 || height <= 0) return null;
  let best: number | null = null;
  let bestD = radius * radius;
  tiles.forEach((t, i) => {
    const dx = (t.x - point.x) * width;
    const dy = (t.y - point.y) * height;
    const d = dx * dx + dy * dy;
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/**
 * Take a task off every tile it is pinned to (it is being parked in the
 * holding area). Each of those tiles falls back to `fallback(idx)`, like
 * `unpinTile`. null = the task is on no tile.
 */
export function unpinTask<T extends TileBinding>(
  tiles: readonly T[],
  taskId: number,
  fallback: (idx: number) => EventTaskDifficulty,
): T[] | null {
  if (!tiles.some((t) => t.taskId === taskId)) return null;
  return tiles.map((t, i) =>
    t.taskId === taskId ? withBinding(t, { taskId: null, difficulty: fallback(i) }) : t,
  );
}

/** What a drop means for the holding area (suggestion #284), given where it
 * landed. "park" = set the task aside (and take it off the board), "restore"
 * = bring a parked task back into play. null = the holding area is not
 * involved, or there is no task to move (a tier, a tile with no pin). */
export function holdAction(
  payload: AssignPayload,
  target: "hold" | "palette" | "tile",
  tiles: readonly { taskId: number | null }[],
  isSetAside: (taskId: number) => boolean,
): { kind: "park" | "restore"; taskId: number } | null {
  const taskId =
    payload.kind === "task"
      ? payload.taskId
      : payload.kind === "tile"
        ? (tiles[payload.idx]?.taskId ?? null)
        : null;
  if (taskId == null) return null;
  if (target === "hold") return isSetAside(taskId) ? null : { kind: "park", taskId };
  // Back to the list, or pinned onto a tile: it is in play again.
  return payload.kind === "task" && isSetAside(taskId) ? { kind: "restore", taskId } : null;
}

/** The four tiers, easiest first (the stored legacy rune names). */
const TIER_ORDER: readonly EventTaskDifficulty[] = ["air", "water", "earth", "fire"];

/** The tier of track position `idx` of `count` when difficulty climbs from
 * the start to the finish: four even bands, easiest first. Matches the
 * backend generator's "rising" order (services/boardgame_generator.py). */
export const risingTier = (idx: number, count: number): EventTaskDifficulty =>
  TIER_ORDER[Math.min(TIER_ORDER.length - 1, Math.floor((Math.max(0, idx) * TIER_ORDER.length) / Math.max(1, count)))]!;

/**
 * Re-tier the board so difficulty climbs from easy at the start to elite at
 * the finish (suggestion #284). Only tiles that roll a tier change: pinned
 * tasks and rest tiles (no tier) keep what they have. null = already so.
 */
export function rampTiers<T extends TileBinding>(tiles: readonly T[]): T[] | null {
  let changed = false;
  const next = tiles.map((t, i) => {
    if (t.taskId != null || t.difficulty == null) return t;
    const tier = risingTier(i, tiles.length);
    if (tier === t.difficulty) return t;
    changed = true;
    return { ...t, difficulty: tier };
  });
  return changed ? next : null;
}

/** Tasks the palette offers: real tasks only. Per-team board instances are
 * engine clones of a tile's task, and managed (SOTW/BOTW race) tasks are
 * owned by the competition settings — neither belongs on a tile by hand. */
export const paletteTasks = (tasks: readonly EventTask[]): EventTask[] =>
  tasks.filter((t) => !t.managed && !isBoardInstance(t));

/** taskId → the tile (or bingo cell) indexes it is pinned to, ascending. */
export function placements(tiles: readonly { taskId: number | null }[]): Map<number, number[]> {
  const out = new Map<number, number[]>();
  tiles.forEach((t, i) => {
    if (t.taskId == null) return;
    const list = out.get(t.taskId) ?? [];
    list.push(i);
    out.set(t.taskId, list);
  });
  return out;
}

// --- Bingo cells --------------------------------------------------------------
// A bingo cell has no tier and no position to move; its whole content (task
// binding, library pick, inline custom task, label) belongs together. So a
// drag between cells swaps whole cells, and dragging one to the palette
// clears it to a free cell.

export type BingoCellBinding = {
  label: string;
  taskId: number | null;
  library: unknown;
  points: number | null;
  newTask: unknown;
};

const bingoIsFree = (c: BingoCellBinding): boolean =>
  c.taskId == null && !c.library && !c.newTask && !c.label.trim();

/**
 * Apply a drop onto bingo cell `target`; null = nothing changes.
 *
 * - task → bind it (clearing a library pick / custom task, like the cell
 *   editor's task picker does; the cell's own label is kept).
 * - tile (another cell) → swap the two cells whole.
 * - tier → not a bingo concept; ignored.
 */
export function bingoDrop<T extends BingoCellBinding>(
  cells: readonly T[],
  payload: AssignPayload,
  target: number,
): T[] | null {
  const dest = cells[target];
  if (!dest) return null;
  if (payload.kind === "task") {
    if (dest.taskId === payload.taskId && !dest.library && !dest.newTask) return null;
    return cells.map((c, i) =>
      i === target
        ? { ...c, taskId: payload.taskId, library: null, newTask: null, points: null }
        : c,
    );
  }
  if (payload.kind === "tile") {
    const src = cells[payload.idx];
    if (!src || payload.idx === target) return null;
    if (bingoIsFree(src) && bingoIsFree(dest)) return null;
    return cells.map((c, i) => (i === target ? src : i === payload.idx ? dest : c));
  }
  return null;
}

/** Clear a bingo cell (dragged back to the palette) to `free`; null when it
 * already is one. */
export function bingoClear<T extends BingoCellBinding>(
  cells: readonly T[],
  idx: number,
  free: T,
): T[] | null {
  const cell = cells[idx];
  if (!cell || bingoIsFree(cell)) return null;
  return cells.map((c, i) => (i === idx ? { ...free } : c));
}
