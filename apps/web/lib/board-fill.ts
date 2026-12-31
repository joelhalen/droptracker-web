/**
 * "Fill board" for the board-game designer: give every tile a difficulty
 * tier by a preset pattern, then either leave it rolling that tier or pin one
 * of the event's tasks from it. Pure rules; the panel
 * (components/event-board-fill-panel) only collects options.
 */
import { EVENT_TASK_DIFFICULTIES, type EventTask, type EventTaskDifficulty } from "@droptracker/api-types";
import { cycleTier, paletteTasks, risingTier, type TileBinding } from "@/lib/board-assign";

/**
 * How tiers run along the track.
 * - random: an even mix, shuffled. When pinning tasks it ignores tiers
 *   altogether: any task can land on any tile.
 * - alternating: easy, medium, hard, elite, repeating.
 * - rising: four bands, easy at the start to elite at the finish.
 * - mix: shuffled, in the proportions of `weights`.
 * - keep: every tile keeps the tier it has (a pinned tile: its task's tier).
 */
export const FILL_PATTERNS = ["random", "alternating", "rising", "mix", "keep"] as const;
export type FillPattern = (typeof FILL_PATTERNS)[number];

/** What a filled tile holds: its tier (a task is drawn on each landing), or
 * one task pinned now, dealt at random or in task-list order. */
export const FILL_CONTENTS = ["roll", "random", "list"] as const;
export type FillContent = (typeof FILL_CONTENTS)[number];

export type TierWeights = Record<EventTaskDifficulty, number>;

export type FillOptions = {
  pattern: FillPattern;
  content: FillContent;
  weights: TierWeights;
  /** Leave tiles that already have a pinned task as they are. */
  keepPinned: boolean;
  /** Leave rest tiles (no task, no tier) empty. */
  keepRest: boolean;
};

export const DEFAULT_FILL: FillOptions = {
  pattern: "alternating",
  content: "roll",
  weights: { air: 4, water: 3, earth: 2, fire: 1 },
  keepPinned: true,
  keepRest: true,
};

/** tile idx → task id pinned by an earlier fill this session. Those pins may
 * be dealt again; only the ones placed by hand are protected. */
export type DealtPins = ReadonlyMap<number, number>;

type Rng = () => number;
type Bucket = EventTaskDifficulty | "any";

const EVEN: TierWeights = { air: 1, water: 1, earth: 1, fire: 1 };

/** Mirrors `_ROLLABLE_TYPES` in the backend's services/boardgame_engine.py:
 * the types a tile can draw because progress on them is tracked for the team. */
const DRAWABLE_TYPES: ReadonlySet<EventTask["type"]> = new Set<EventTask["type"]>([
  "item_collection",
  "kc_target",
  "xp_target",
  "ehp_target",
  "ehb_target",
  "pb_target",
  "skill_target",
  "loot_value",
]);

/** The event tasks a fill may use: in play, and of a type tiles can draw. */
export const fillableTasks = (tasks: readonly EventTask[]): EventTask[] =>
  paletteTasks(tasks).filter((t) => !t.set_aside && DRAWABLE_TYPES.has(t.type));

function shuffle<T>(list: readonly T[], rng: Rng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Split `count` tiles over the tiers in proportion to `weights` (largest
 * remainder, so the parts always add up). All-zero weights = an even split. */
export function shareOut(count: number, weights: TierWeights): TierWeights {
  const w = EVENT_TASK_DIFFICULTIES.some((d) => weights[d] > 0) ? weights : EVEN;
  const total = EVENT_TASK_DIFFICULTIES.reduce((sum, d) => sum + Math.max(0, w[d]), 0);
  const exact = EVENT_TASK_DIFFICULTIES.map((d) => ({ d, v: (count * Math.max(0, w[d])) / total }));
  const out = Object.fromEntries(exact.map(({ d, v }) => [d, Math.floor(v)])) as TierWeights;
  let left = count - EVENT_TASK_DIFFICULTIES.reduce((sum, d) => sum + out[d], 0);
  for (const { d } of [...exact].sort((a, b) => (b.v % 1) - (a.v % 1))) {
    if (left <= 0) break;
    out[d] += 1;
    left -= 1;
  }
  return out;
}

/** The tiles a fill touches, ascending. */
export function fillTargets(
  tiles: readonly TileBinding[],
  opts: Pick<FillOptions, "keepPinned" | "keepRest">,
  dealt?: DealtPins,
): number[] {
  const out: number[] = [];
  tiles.forEach((t, i) => {
    if (t.taskId != null) {
      if (!opts.keepPinned || dealt?.get(i) === t.taskId) out.push(i);
    } else if (t.difficulty != null || !opts.keepRest) out.push(i);
  });
  return out;
}

/** Tiles pinned by hand, i.e. what "keep pinned" protects. */
export const handPinned = (tiles: readonly TileBinding[], dealt?: DealtPins): number =>
  tiles.filter((t, i) => t.taskId != null && dealt?.get(i) !== t.taskId).length;

function assignTiers(
  tiles: readonly TileBinding[],
  targets: readonly number[],
  tierOfTask: (id: number) => EventTaskDifficulty | null,
  opts: FillOptions,
  rng: Rng,
): Map<number, EventTaskDifficulty | null> {
  const out = new Map<number, EventTaskDifficulty | null>();
  if (opts.pattern === "random" || opts.pattern === "mix") {
    const share = shareOut(targets.length, opts.pattern === "mix" ? opts.weights : EVEN);
    const deck = shuffle(
      EVENT_TASK_DIFFICULTIES.flatMap((d) => Array.from({ length: share[d] }, () => d)),
      rng,
    );
    targets.forEach((idx, i) => out.set(idx, deck[i] ?? null));
    return out;
  }
  for (const idx of targets) {
    const tile = tiles[idx]!;
    out.set(
      idx,
      opts.pattern === "alternating"
        ? cycleTier(idx)
        : opts.pattern === "rising"
          ? risingTier(idx, tiles.length)
          : tile.taskId != null
            ? tierOfTask(tile.taskId)
            : tile.difficulty,
    );
  }
  return out;
}

const tierLookup = (tasks: readonly EventTask[]) => {
  const byId = new Map(tasks.map((t) => [t.id, t.difficulty ?? null]));
  return (id: number) => byId.get(id) ?? null;
};

const bucketTasks = (pool: readonly EventTask[], bucket: Bucket): EventTask[] =>
  bucket === "any" ? [...pool] : pool.filter((t) => t.difficulty === bucket);

/** Task ids on tiles the fill leaves alone: used up already. */
function heldTasks(tiles: readonly TileBinding[], targets: readonly number[]): Set<number> {
  const touched = new Set(targets);
  const held = new Set<number>();
  tiles.forEach((t, i) => {
    if (t.taskId != null && !touched.has(i)) held.add(t.taskId);
  });
  return held;
}

export type FillNeed = {
  bucket: Bucket;
  /** Tiles this bucket fills. */
  tiles: number;
  /** Tasks the event has for them. */
  tasks: number;
  /** Tiles that would have to repeat a task. Always 0 when tiles roll. */
  short: number;
};

/** What a fill would do, for the panel's preview. The counts never depend on
 * the shuffle, so the preview is exact. */
export function fillNeeds(
  tiles: readonly TileBinding[],
  tasks: readonly EventTask[],
  opts: FillOptions,
  dealt?: DealtPins,
): FillNeed[] {
  const targets = fillTargets(tiles, opts, dealt);
  const pool = fillableTasks(tasks);
  const held = heldTasks(tiles, targets);
  const need = (bucket: Bucket, count: number): FillNeed => {
    const has = bucketTasks(pool, bucket);
    const fresh = has.filter((t) => !held.has(t.id)).length;
    return {
      bucket,
      tiles: count,
      tasks: has.length,
      short: opts.content === "roll" ? 0 : Math.max(0, count - fresh),
    };
  };
  if (opts.pattern === "random" && opts.content !== "roll") return [need("any", targets.length)];
  const tiers = assignTiers(tiles, targets, tierLookup(tasks), opts, () => 0);
  const counts = { air: 0, water: 0, earth: 0, fire: 0 };
  for (const d of tiers.values()) if (d) counts[d] += 1;
  return EVENT_TASK_DIFFICULTIES.map((d) => need(d, counts[d]));
}

/** Library tasks to ask for so no tile has to repeat one. A tier-blind
 * shortage is spread evenly over the tiers. */
export function libraryPicks(
  needs: readonly FillNeed[],
): { difficulty: EventTaskDifficulty; count: number }[] {
  const want = { air: 0, water: 0, earth: 0, fire: 0 };
  for (const n of needs) {
    if (n.bucket === "any") {
      const share = shareOut(n.short, EVEN);
      for (const d of EVENT_TASK_DIFFICULTIES) want[d] += share[d];
    } else want[n.bucket] += n.short;
  }
  return EVENT_TASK_DIFFICULTIES.map((d) => ({ difficulty: d, count: want[d] })).filter((p) => p.count > 0);
}

/** Split picks into requests of at most `max` tasks (the API's cap). */
export function batchPicks(
  picks: readonly { difficulty: EventTaskDifficulty; count: number }[],
  max: number,
): { difficulty: EventTaskDifficulty; count: number }[][] {
  const out: { difficulty: EventTaskDifficulty; count: number }[][] = [];
  let batch: { difficulty: EventTaskDifficulty; count: number }[] = [];
  let room = max;
  for (const p of picks) {
    let left = p.count;
    while (left > 0) {
      const take = Math.min(left, room);
      batch.push({ difficulty: p.difficulty, count: take });
      left -= take;
      room -= take;
      if (room === 0) {
        out.push(batch);
        batch = [];
        room = max;
      }
    }
  }
  if (batch.length) out.push(batch);
  return out;
}

/** Deals a bucket's tasks: every unused one once, then all of them again and
 * again, never the same task twice in a row unless it is the only one. */
function dealer(all: EventTask[], held: ReadonlySet<number>, content: FillContent, rng: Rng) {
  const order = (list: EventTask[]) => (content === "random" ? shuffle(list, rng) : [...list]);
  let deck = order(all.filter((t) => !held.has(t.id)));
  let last: number | null = null;
  return (): number | null => {
    if (!all.length) return null;
    if (!deck.length) {
      deck = order(all);
      if (deck.length > 1 && deck[0]!.id === last) deck.push(deck.shift()!);
    }
    last = deck.shift()!.id;
    return last;
  };
}

/**
 * Fill the board. Only bindings change: positions, labels, tile kinds and
 * chutes/ladders stay. A tile whose tier has no task to pin is left rolling
 * that tier. `dealt` in the result is every pin this fill placed, to pass
 * back in next time. tiles = null when nothing changed.
 */
export function fillBoard<T extends TileBinding>(
  tiles: readonly T[],
  tasks: readonly EventTask[],
  opts: FillOptions,
  dealt?: DealtPins,
  rng: Rng = Math.random,
): { tiles: T[] | null; dealt: Map<number, number> } {
  const targets = fillTargets(tiles, opts, dealt);
  const tiers = assignTiers(tiles, targets, tierLookup(tasks), opts, rng);
  const pool = fillableTasks(tasks);
  const held = heldTasks(tiles, targets);
  const dealers = new Map<Bucket, () => number | null>();
  const deal = (bucket: Bucket): number | null => {
    let next = dealers.get(bucket);
    if (!next) dealers.set(bucket, (next = dealer(bucketTasks(pool, bucket), held, opts.content, rng)));
    return next();
  };

  const pins = new Map<number, number>();
  let changed = false;
  const out = [...tiles];
  for (const idx of targets) {
    const tile = tiles[idx]!;
    const tier = tiers.get(idx) ?? null;
    const bucket: Bucket | null = opts.pattern === "random" ? "any" : tier;
    const taskId = opts.content !== "roll" && bucket ? deal(bucket) : null;
    if (taskId != null) pins.set(idx, taskId);
    // Nothing to give it (a pinned task without a tier, tiers kept): leave it.
    else if (tier == null) continue;
    const difficulty = taskId != null ? null : tier;
    if (tile.taskId === taskId && tile.difficulty === difficulty) continue;
    out[idx] = { ...tile, taskId, difficulty };
    changed = true;
  }
  return { tiles: changed ? out : null, dealt: pins };
}
