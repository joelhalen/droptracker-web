/**
 * Loot Sweep organiser helpers, kept pure for tests
 * (test/loot-sweep-library.test.ts):
 *
 *  - {@link sweepSummary}: read a stored `loot_sweep` config (a library preset
 *    or an event's set) into what the library preview shows.
 *  - {@link mergeSweepConfig}: fold a library set's groups into an existing
 *    set, so "Barrows Brothers" can gain a group from another preset.
 *  - {@link sortSweepTasks}: the board's set order, which organisers change
 *    (`position` in each set's config; mirrors the backend's
 *    `web_api/loot_sweep_order.py`).
 */
import { defaultMaxAwards, itemTotal } from "./loot-sweep";

type Raw = Record<string, unknown>;

/** Parse a task/preset config, string or object. Null when it isn't an object. */
export function parseSweepConfig(raw: unknown): Raw | null {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as Raw;
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Raw) : null;
  } catch {
    return null;
  }
}

const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** A config's groups, with the v1 flat `items` list read as one group (the
 * same back-compat the backend applies). */
function rawGroups(cfg: Raw): Raw[] {
  if (Array.isArray(cfg.groups)) return (cfg.groups as unknown[]).filter((g): g is Raw => !!g && typeof g === "object");
  if (Array.isArray(cfg.items)) {
    return [
      {
        label: str(cfg.label),
        npcs: Array.isArray(cfg.npcs) ? cfg.npcs : [],
        bonus_points: num(cfg.set_bonus_points, 0),
        bonus_max: num(cfg.set_bonus_max, 5),
        items: cfg.items,
      },
    ];
  }
  return [];
}

export type SweepSummaryItem = {
  name: string;
  itemId: number | null;
  points: number;
  /** Receipts needed before the entry counts toward its group. */
  required: number;
  /** A scoring extra: not needed for the group bonus. */
  extra: boolean;
  pet: boolean;
  /** A pooled entry's real pieces ("any ancestral piece"). */
  pieces: string[];
};

export type SweepSummaryGroup = {
  label: string;
  npcs: string[];
  bonusPoints: number;
  bonusMax: number;
  items: SweepSummaryItem[];
};

export type SweepSummary = {
  groups: SweepSummaryGroup[];
  itemCount: number;
  npcs: string[];
  decayPercent: number;
  decayMode: "linear" | "geometric";
  setBonusPoints: number;
  setBonusMax: number;
  /** Points for collecting every gating item once plus each bonus once. */
  clearPoints: number;
  /** Every item maxed and every bonus paid to its repeat cap. */
  maxPoints: number;
};

export function sweepSummary(raw: unknown): SweepSummary | null {
  const cfg = parseSweepConfig(raw);
  if (!cfg) return null;
  const decayPercent = num(cfg.decay_percent, 20);
  const decayMode = cfg.decay_mode === "geometric" ? "geometric" : "linear";
  const groups: SweepSummaryGroup[] = [];
  const npcs: string[] = [];
  let clear = 0;
  let max = 0;
  for (const g of rawGroups(cfg)) {
    const items: SweepSummaryItem[] = [];
    for (const it of Array.isArray(g.items) ? (g.items as unknown[]) : []) {
      const e: Raw = typeof it === "string" ? { item_name: it } : it && typeof it === "object" ? (it as Raw) : {};
      const name = str(e.item_name) || str(e.name);
      if (!name) continue;
      const points = num(e.points, 1);
      const apt = Math.max(num(e.awards_per_tier, 1), 1);
      const cap = num(e.max_awards, defaultMaxAwards(apt));
      const required = Math.max(num(e.required, 1), 1);
      const extra = e.counts_for_group === false;
      items.push({
        name,
        itemId: typeof e.item_id === "number" ? e.item_id : null,
        points,
        required,
        extra,
        pet: e.source === "pet",
        pieces: Array.isArray(e.match_names) ? (e.match_names as unknown[]).map(String) : [],
      });
      if (!extra) clear += itemTotal(points, required, cap, decayPercent, apt, decayMode);
      max += itemTotal(points, cap, cap, decayPercent, apt, decayMode);
    }
    if (!items.length) continue;
    const groupNpcs = (Array.isArray(g.npcs) ? (g.npcs as unknown[]) : []).map((n) => String(n).trim()).filter(Boolean);
    for (const n of groupNpcs) if (!npcs.includes(n)) npcs.push(n);
    const bonusPoints = Math.max(num(g.bonus_points, 0), 0);
    const bonusMax = Math.max(num(g.bonus_max, 5), 1);
    clear += bonusPoints;
    max += itemTotal(bonusPoints, bonusMax, bonusMax, decayPercent, 1, decayMode);
    groups.push({ label: str(g.label), npcs: groupNpcs, bonusPoints, bonusMax, items });
  }
  const multi = groups.length > 1;
  const setBonusPoints = multi ? Math.max(num(cfg.set_bonus_points, 0), 0) : 0;
  const setBonusMax = Math.max(num(cfg.set_bonus_max, 5), 1);
  clear += setBonusPoints;
  max += itemTotal(setBonusPoints, setBonusMax, setBonusMax, decayPercent, 1, decayMode);
  return {
    groups,
    itemCount: groups.reduce((n, g) => n + g.items.length, 0),
    npcs,
    decayPercent,
    decayMode,
    setBonusPoints,
    setBonusMax,
    clearPoints: Math.round(clear * 100) / 100,
    maxPoints: Math.round(max * 100) / 100,
  };
}

/**
 * Add a library set's groups to an existing set. The target keeps its own
 * scoring rules (decay, whole-set bonus, position); the library's groups are
 * appended after its own. Because the result has several groups, any group
 * without a label is named after the set it came from, so the board can tell
 * them apart. Returns the new config object, or null if either side has no
 * groups.
 */
export function mergeSweepConfig(
  target: unknown,
  source: unknown,
  names: { target: string; source: string },
): Raw | null {
  const t = parseSweepConfig(target);
  const s = parseSweepConfig(source);
  if (!t || !s) return null;
  const tGroups = rawGroups(t);
  const sGroups = rawGroups(s);
  if (!tGroups.length || !sGroups.length) return null;
  const named = (g: Raw, fallback: string, i: number, n: number) =>
    str(g.label) ? g : { ...g, label: n > 1 ? `${fallback} ${i + 1}` : fallback };
  const out: Raw = { ...t, kind: "loot_sweep" };
  // A v1 flat set carried its bonus on the set; it now lives on the group.
  if (!Array.isArray(t.groups)) {
    delete out.items;
    delete out.npcs;
    delete out.label;
    out.set_bonus_points = 0;
  }
  out.groups = [
    ...tGroups.map((g, i) => named(g, names.target, i, tGroups.length)),
    ...sGroups.map((g, i) => named(g, names.source, i, sGroups.length)),
  ];
  return out;
}

/** Stored display position, or null. Mirrors `loot_sweep_order.position_of`. */
export function sweepPosition(config: unknown): number | null {
  const cfg = parseSweepConfig(config);
  const pos = cfg?.position;
  return typeof pos === "number" && Number.isInteger(pos) ? pos : null;
}

/** Sets in board order: positioned first (by position), then by id. */
export function sortSweepTasks<T extends { id: number; config?: unknown }>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => {
    const pa = sweepPosition(a.config);
    const pb = sweepPosition(b.config);
    if (pa != null && pb != null && pa !== pb) return pa - pb;
    if ((pa == null) !== (pb == null)) return pa == null ? 1 : -1;
    return a.id - b.id;
  });
}

/** Write a new order onto task configs (what the server just stored), so the
 * client's copies sort the same way without a reload. */
export function applySweepOrder<T extends { id: number; config?: string | null }>(tasks: T[], order: number[]): T[] {
  const pos = new Map(order.map((id, i) => [id, i]));
  return tasks.map((task) => {
    const p = pos.get(task.id);
    if (p == null) return task;
    const cfg = parseSweepConfig(task.config) ?? {};
    return { ...task, config: JSON.stringify({ ...cfg, position: p }) };
  });
}

/** After an edit: the saved task with the old task's position carried over
 * (the task form never sends it; the server keeps it). */
export function carrySweepPosition<T extends { config?: string | null }>(before: T, after: T): T {
  const pos = sweepPosition(before.config);
  if (pos == null || sweepPosition(after.config) != null) return after;
  const cfg = parseSweepConfig(after.config);
  if (!cfg) return after;
  return { ...after, config: JSON.stringify({ ...cfg, position: pos }) };
}
