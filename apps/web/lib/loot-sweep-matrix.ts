/**
 * Loot Sweep matrix board — pure row/column shaping for the collection-log
 * view (item rows grouped under boss header rows, one column per team).
 * Kept out of the component so the flattening, ordering, and tooltip rules
 * are unit-testable (test/loot-sweep-matrix.test.ts).
 */
import type {
  LootSweepBoard,
  LootSweepConfigItem,
  LootSweepGroup,
  LootSweepSet,
} from "@droptracker/api-types";
import type { Translator } from "@/lib/i18n";
import { makeTranslator, msg } from "@/lib/i18n/core";
import { defaultMaxAwards, itemTotal, receiptPoints } from "./loot-sweep";
// i18n-area: events

/** English fallback for timeAgo's optional translator. */
const EN = makeTranslator("en", null);

export type LootSweepTeamEntry = LootSweepSet["teams"][number];
export type LootSweepTeamGroupEntry = LootSweepTeamEntry["groups"][number];

/** One rendered row of the matrix. `group` rows appear only in meta-sets
 * (Barrows, DKs) — a single-boss set goes straight from its header to items. */
export type MatrixRow =
  | { kind: "set"; set: LootSweepSet; multiGroup: boolean; gatingGroups: number }
  | { kind: "group"; set: LootSweepSet; group: LootSweepGroup; groupIdx: number }
  | {
      kind: "item";
      set: LootSweepSet;
      group: LootSweepGroup;
      groupIdx: number;
      item: LootSweepConfigItem;
      /** Index into group.items — SAME index into a team's `groups[gi].items`. */
      itemIdx: number;
      /** false = scoring extra (pet / mega-rare) that doesn't gate the group. */
      gates: boolean;
    };

/** A team column, ranked by overall event score (viewer pinned first). */
export type TeamColumn = {
  id: number;
  name: string;
  color: string;
  score: number;
  rank: number;
  isViewer: boolean;
};

/** Total scoring receipts for an item (the number of squares its cells get). */
export function maxAwardsOf(item: LootSweepConfigItem): number {
  return item.max_awards ?? defaultMaxAwards(item.awards_per_tier ?? 1);
}

/** True for an XP / kill-count entry (every `per` XP or kills = a receipt). */
export function isMetricItem(item: Pick<LootSweepConfigItem, "source">): boolean {
  return item.source === "xp" || item.source === "kc";
}

function compactNum(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${+(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString("en-US");
}

const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** "every 25 kills" / "every 500k Slayer XP" for an XP / kill-count entry,
 * "" for anything else. */
export function metricStepLabel(item: LootSweepConfigItem, t: Translator = EN): string {
  if (!isMetricItem(item)) return "";
  const per = Math.max(item.per ?? 1, 1);
  if (item.source === "xp") {
    return t("every {n} {skill} XP", {
      n: compactNum(per),
      skill: item.skill ? titleCase(item.skill) : "",
    }).replace(/\s{2,}/g, " ");
  }
  return per === 1 ? t("every kill") : t("every {n} kills", { n: compactNum(per) });
}

/** "37 kills · 13 to the next" for a team's raw progress on an XP / kill-count
 * entry (`progress` from the board), or "" when it isn't one. */
export function metricProgressLabel(
  item: LootSweepConfigItem,
  progress: number | undefined,
  t: Translator = EN,
): string {
  if (!isMetricItem(item)) return "";
  const per = Math.max(item.per ?? 1, 1);
  const raw = Math.max(progress ?? 0, 0);
  const toNext = per - (raw % per);
  const n = compactNum(raw);
  const have =
    item.source === "xp"
      ? t("{n} XP", { n })
      : raw === 1
        ? t("{n} kill", { n })
        : t("{n} kills", { n });
  if (raw >= per * maxAwardsOf(item)) return have;
  return t("{have} · {n} to the next", { have, n: compactNum(toNext) });
}

/** Game ids of the piece icons an entry displays: the resolved `icon_ids` from
 * the board (a pooled/virtual entry shows all its pieces), falling back to the
 * single primary icon. */
export function iconIdsOf(item: LootSweepConfigItem): number[] {
  if (item.icon_ids && item.icon_ids.length) return item.icon_ids;
  return item.item_id != null ? [item.item_id] : [];
}

/** Points a group is worth when cleared once: each gating entry's first
 * `required` receipts (a pooled "any 3" entry counts three receipts), plus its
 * completion bonus. */
export function groupClearPoints(group: LootSweepGroup, decayPercent: number, decayMode: LootSweepSet["decay_mode"]): number {
  let pts = 0;
  for (const it of group.items) {
    if (it.counts_for_group === false) continue;
    pts += itemTotal(it.points, it.required ?? 1, maxAwardsOf(it), decayPercent, it.awards_per_tier ?? 1, decayMode);
  }
  return round2(pts + group.bonus_points);
}

/** Points a whole set is worth when fully cleared once — each group cleared
 * plus the whole-set bonus. This is the "complete the section for N pts"
 * headline shown beside the boss art. */
export function sectionClearPoints(set: LootSweepSet): number {
  let pts = 0;
  for (const g of set.groups) pts += groupClearPoints(g, set.decay_percent, set.decay_mode);
  return round2(pts + set.set_bonus_points);
}

/** Theoretical maximum a set can yield (every item maxed, all bonuses at their
 * repeat cap) — the tooltip's "up to N". Set/section completions decay like an
 * item (full, then 80%, 60% …) across their `bonus_max` completions, so their
 * ceiling is a decayed sum, not `bonus_points × cap`. */
export function sectionMaxPoints(set: LootSweepSet): number {
  let pts = 0;
  for (const g of set.groups) {
    for (const it of g.items) {
      pts += itemTotal(it.points, maxAwardsOf(it), maxAwardsOf(it), set.decay_percent, it.awards_per_tier ?? 1, set.decay_mode);
    }
    const gMax = g.bonus_max ?? 1;
    pts += itemTotal(g.bonus_points, gMax, gMax, set.decay_percent, 1, set.decay_mode);
  }
  const sMax = set.set_bonus_max ?? 1;
  return round2(pts + itemTotal(set.set_bonus_points, sMax, sMax, set.decay_percent, 1, set.decay_mode));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Flatten sets → groups → items into the matrix's row list. Within a group,
 * gating items keep config order and bonus items follow them, so the "bonus"
 * rows always sit at the bottom of their boss block. */
export function buildMatrixRows(sets: LootSweepSet[]): MatrixRow[] {
  const rows: MatrixRow[] = [];
  for (const set of sets) {
    const multiGroup = set.groups.length > 1;
    const gatingGroups = set.groups.filter((g) =>
      g.items.some((it) => it.counts_for_group !== false),
    ).length;
    rows.push({ kind: "set", set, multiGroup, gatingGroups });
    set.groups.forEach((group, groupIdx) => {
      if (multiGroup) rows.push({ kind: "group", set, group, groupIdx });
      const indexed = group.items.map((item, itemIdx) => ({ item, itemIdx }));
      const gating = indexed.filter(({ item }) => item.counts_for_group !== false);
      const bonus = indexed.filter(({ item }) => item.counts_for_group === false);
      for (const { item, itemIdx } of [...gating, ...bonus]) {
        rows.push({
          kind: "item",
          set,
          group,
          groupIdx,
          item,
          itemIdx,
          gates: item.counts_for_group !== false,
        });
      }
    });
  }
  return rows;
}

/** Order teams into columns: overall score descending (rank), viewer's team
 * pulled to the front with its rank kept. `colors` should come from
 * `teamColorMap` over the UNSORTED roster so palette fallbacks stay stable. */
export function buildTeamColumns(
  teams: LootSweepBoard["teams"],
  viewerTeamId: number | null,
  colors: Map<number, string>,
): TeamColumn[] {
  const ranked = [...teams]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .map((t, i) => ({
      id: t.id,
      name: t.name,
      color: colors.get(t.id) ?? "#c8a165",
      score: t.score,
      rank: i + 1,
      isViewer: viewerTeamId != null && t.id === viewerTeamId,
    }));
  const viewerIdx = ranked.findIndex((t) => t.isViewer);
  if (viewerIdx > 0) ranked.unshift(ranked.splice(viewerIdx, 1)[0]!);
  return ranked;
}

/** Gating-item completion within one group: how many of the group's gating
 * entries the team has satisfied — an entry with `required: 3` (an "any 3
 * ancestral pieces" pool) only counts once 3 receipts have landed. */
export function gatingCounts(
  group: LootSweepGroup,
  teamGroup: LootSweepTeamGroupEntry | undefined,
): { got: number; of: number } {
  let got = 0;
  let of = 0;
  group.items.forEach((item, i) => {
    if (item.counts_for_group === false) return;
    of += 1;
    if ((teamGroup?.items[i]?.count ?? 0) >= (item.required ?? 1)) got += 1;
  });
  return { got, of };
}

/** Point formatter: thousands separators, up to 2 decimals, trailing zeros
 * trimmed — 1200 → "1,200", 0.8 → "0.8", 3.0 → "3". */
export function fmtPoints(n: number): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

const fmt = fmtPoints;

/** Compact relative time for receipt rows: "just now", "5m ago", "3h ago",
 * "2d ago", "3w ago". Hours run to 48 before switching to days so "yesterday
 * evening" doesn't collapse into a bare "1d". */
export function timeAgo(
  epochSec: number | null | undefined,
  nowMs = Date.now(),
  t: Translator = EN,
): string {
  if (!epochSec) return "";
  const s = Math.max(0, Math.floor(nowMs / 1000) - epochSec);
  if (s < 60) return t("just now");
  const m = Math.floor(s / 60);
  if (m < 60) return t("{n}m ago", { n: m });
  const h = Math.floor(m / 60);
  if (h < 48) return t("{n}h ago", { n: h });
  const d = Math.floor(h / 24);
  if (d < 14) return t("{n}d ago", { n: d });
  return t("{n}w ago", { n: Math.floor(d / 7) });
}

/** Hover text for one item × team cell — receipts, banked points, and what
 * the NEXT receipt is worth (the decay made tangible). */
export function itemCellTitle(args: {
  teamName: string;
  item: LootSweepConfigItem;
  prog: { count: number; scored: number; points: number; progress?: number } | undefined;
  decayPercent: number;
  decayMode: LootSweepSet["decay_mode"];
}): string {
  const { teamName, item, prog, decayPercent, decayMode } = args;
  if (isMetricItem(item)) {
    const head = `${item.item_name} (${metricStepLabel(item)}): ${teamName}`;
    const so = metricProgressLabel(item, prog?.progress);
    const max = maxAwardsOf(item);
    if (!prog || prog.count === 0)
      return `${head}: ${so} · worth ${fmt(item.points)} each, up to ${max}`;
    return `${head}: ${so} · ${prog.count} ${prog.count === 1 ? "receipt" : "receipts"} · ${fmt(prog.points)} pts banked`;
  }
  const max = maxAwardsOf(item);
  const apt = item.awards_per_tier ?? 1;
  const required = item.required ?? 1;
  const head = `${item.item_name} — ${teamName}`;
  const need = required > 1 ? ` · needs ${required} for the set` : "";
  if (!prog || prog.count === 0) {
    const batch = apt > 1 ? ` (full points ×${apt} at a time)` : "";
    return `${head}: worth ${fmt(item.points)} each, up to ${max}${batch}${need}`;
  }
  const tail =
    prog.scored >= max
      ? `capped (${max}/${max} scored)`
      : `next worth ${fmt(receiptPoints(item.points, prog.scored + 1, decayPercent, apt, decayMode))}`;
  return `${head}: ${prog.count} received · ${fmt(prog.points)} pts banked · ${tail}${need}`;
}

// --- Category tabs + search (public board filters) -------------------------

/** Tab order for a set's content `category` (the backend classifier's keys).
 * Unknown keys sort after these, under their own name. */
export const SWEEP_CATEGORY_ORDER = [
  "raids",
  "gwd",
  "dt2",
  "group",
  "bosses",
  "slayer",
  "wilderness",
  "skilling",
  "other",
] as const;

const SWEEP_CATEGORY_LABELS: Record<string, string> = {
  raids: msg("Raids"),
  gwd: msg("God Wars"),
  dt2: msg("Desert Treasure II"),
  group: msg("Barrows, DKs & Moons"),
  bosses: msg("Bosses"),
  slayer: msg("Slayer"),
  wilderness: msg("Wilderness"),
  skilling: msg("Skilling"),
  other: msg("Other"),
};

/** A set's tab key ("other" when the payload predates categories). */
export function sweepCategoryOf(set: Pick<LootSweepSet, "category">): string {
  return set.category || "other";
}

/** English label for a category key (pass through `t` to translate). */
export function sweepCategoryLabel(key: string): string {
  return SWEEP_CATEGORY_LABELS[key] ?? key.replace(/_/g, " ");
}

/** The tabs a board needs: each category present, in tab order, with how many
 * sets it holds. */
export function sweepCategories(sets: Pick<LootSweepSet, "category">[]): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of sets) {
    const key = sweepCategoryOf(s);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const rank = (k: string) => {
    const i = (SWEEP_CATEGORY_ORDER as readonly string[]).indexOf(k);
    return i < 0 ? SWEEP_CATEGORY_ORDER.length : i;
  };
  return [...counts.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([key, count]) => ({ key, count }));
}

/** Lower-case, accent-free, punctuation-light text for search matching, so
 * "kril" finds K'ril Tsutsaroth and "vetion" finds Vet'ion. */
export function sweepSearchText(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’`.]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Narrow the matrix rows to a search. A set whose name matches keeps all its
 * rows; so does a group whose name or source NPC matches. Otherwise only the
 * items whose name (or a pooled entry's piece names) match are kept, under
 * their set and group headers. Empty query = rows unchanged.
 */
export function filterMatrixRows(rows: MatrixRow[], query: string): MatrixRow[] {
  const q = sweepSearchText(query);
  if (!q) return rows;
  const hit = (s: string | null | undefined) => sweepSearchText(s).includes(q);

  const keepSet = new Set<number>();
  const keepGroup = new Set<string>();
  const keepItem = new Set<string>();
  const gk = (taskId: number, gi: number) => `${taskId}:${gi}`;
  for (const row of rows) {
    if (row.kind === "set") {
      if (hit(row.set.label)) keepSet.add(row.set.task_id);
    } else if (row.kind === "group") {
      if (hit(row.group.label) || row.group.npcs.some(hit)) keepGroup.add(gk(row.set.task_id, row.groupIdx));
    } else {
      const single = row.set.groups.length === 1;
      if (single && (hit(row.group.label) || row.group.npcs.some(hit))) {
        keepGroup.add(gk(row.set.task_id, row.groupIdx));
      }
      if (hit(row.item.item_name) || (row.item.match_names ?? []).some(hit)) {
        keepItem.add(`${gk(row.set.task_id, row.groupIdx)}:${row.itemIdx}`);
      }
    }
  }

  const itemKept = (row: Extract<MatrixRow, { kind: "item" }>) =>
    keepSet.has(row.set.task_id) ||
    keepGroup.has(gk(row.set.task_id, row.groupIdx)) ||
    keepItem.has(`${gk(row.set.task_id, row.groupIdx)}:${row.itemIdx}`);
  const groupKept = new Set<string>();
  const setKept = new Set<number>();
  for (const row of rows) {
    if (row.kind === "item" && itemKept(row)) {
      groupKept.add(gk(row.set.task_id, row.groupIdx));
      setKept.add(row.set.task_id);
    }
  }
  for (const id of keepSet) setKept.add(id);

  return rows.filter((row) => {
    if (row.kind === "set") return setKept.has(row.set.task_id);
    if (row.kind === "group") return keepSet.has(row.set.task_id) || groupKept.has(gk(row.set.task_id, row.groupIdx));
    return itemKept(row);
  });
}
