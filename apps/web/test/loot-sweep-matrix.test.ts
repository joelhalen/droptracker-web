import assert from "node:assert/strict";
import { test } from "node:test";
import type { LootSweepSet } from "@droptracker/api-types";
import {
  buildMatrixRows,
  buildTeamColumns,
  filterMatrixRows,
  gatingCounts,
  iconIdsOf,
  isMetricItem,
  itemCellTitle,
  maxAwardsOf,
  metricProgressLabel,
  metricStepLabel,
  sectionClearPoints,
  sweepCategories,
  sweepCategoryOf,
  timeAgo,
} from "../lib/loot-sweep-matrix";

// Minimal set fixtures: one plain boss (with a non-gating pet) and one
// two-group meta-set. Teams are irrelevant to row shaping, so they stay empty.
const kree: LootSweepSet = {
  task_id: 1,
  label: "Kree'arra",
  decay_percent: 20,
  decay_mode: "linear",
  set_bonus_points: 0,
  set_bonus_max: 1,
  groups: [
    {
      npcs: ["Kree'arra"],
      bonus_points: 40,
      bonus_max: 1,
      items: [
        { item_name: "Armadyl helmet", points: 9 },
        { item_name: "Pet kree'arra", points: 60, counts_for_group: false, source: "pet" },
        { item_name: "Armadyl hilt", points: 13 },
      ],
    },
  ],
  teams: [],
};

const barrows: LootSweepSet = {
  task_id: 2,
  label: "Barrows",
  decay_percent: 20,
  decay_mode: "linear",
  set_bonus_points: 40,
  set_bonus_max: 1,
  groups: [
    {
      label: "Ahrim",
      npcs: ["Ahrim the Blighted"],
      bonus_points: 4,
      bonus_max: 1,
      items: [{ item_name: "Ahrim's hood", points: 2 }],
    },
    {
      label: "Dharok",
      npcs: ["Dharok the Wretched"],
      bonus_points: 4,
      bonus_max: 1,
      items: [{ item_name: "Dharok's helm", points: 2 }],
    },
  ],
  teams: [],
};

test("buildMatrixRows: single-group sets skip group rows; bonus items sort last", () => {
  const rows = buildMatrixRows([kree]);
  assert.deepEqual(
    rows.map((r) => r.kind),
    ["set", "item", "item", "item"],
  );
  // Config order was helmet, pet, hilt — the non-gating pet moves to the end
  // but keeps its ORIGINAL itemIdx (1), which is what indexes team progress.
  const items = rows.filter((r) => r.kind === "item");
  assert.deepEqual(
    items.map((r) => r.item.item_name),
    ["Armadyl helmet", "Armadyl hilt", "Pet kree'arra"],
  );
  assert.deepEqual(
    items.map((r) => r.itemIdx),
    [0, 2, 1],
  );
  assert.deepEqual(
    items.map((r) => r.gates),
    [true, true, false],
  );
});

test("buildMatrixRows: meta-sets interleave group header rows", () => {
  const rows = buildMatrixRows([barrows]);
  assert.deepEqual(
    rows.map((r) => r.kind),
    ["set", "group", "item", "group", "item"],
  );
  const setRow = rows[0]!;
  assert.ok(setRow.kind === "set" && setRow.multiGroup && setRow.gatingGroups === 2);
});

test("buildTeamColumns: ranks by score, pins the viewer with rank intact", () => {
  const teams = [
    { id: 10, name: "Alpha", color: null, score: 100 },
    { id: 11, name: "Bravo", color: "#123456", score: 300 },
    { id: 12, name: "Charlie", color: null, score: 200 },
  ];
  const colors = new Map([
    [10, "#a"],
    [11, "#123456"],
    [12, "#c"],
  ]);
  const cols = buildTeamColumns(teams, 10, colors);
  assert.deepEqual(
    cols.map((c) => [c.id, c.rank, c.isViewer]),
    [
      [10, 3, true],
      [11, 1, false],
      [12, 2, false],
    ],
  );
  // No viewer → pure rank order.
  const anon = buildTeamColumns(teams, null, colors);
  assert.deepEqual(
    anon.map((c) => c.id),
    [11, 12, 10],
  );
});

test("gatingCounts counts only gating items received at least once", () => {
  const group = kree.groups[0]!;
  const teamGroup = {
    completions: 0,
    awarded: 0,
    bonus_total: 0,
    item_total: 0,
    // helmet ×2, pet ×1 (non-gating), hilt ×0
    items: [
      { count: 2, scored: 2, points: 16 },
      { count: 1, scored: 1, points: 60 },
      { count: 0, scored: 0, points: 0 },
    ],
  };
  assert.deepEqual(gatingCounts(group, teamGroup), { got: 1, of: 2 });
  assert.deepEqual(gatingCounts(group, undefined), { got: 0, of: 2 });
});

test("gatingCounts: an entry with required N only counts at N receipts", () => {
  const group = {
    npcs: ["Great Olm"],
    bonus_points: 25,
    bonus_max: 1,
    items: [
      {
        item_name: "Ancestral piece",
        points: 3,
        required: 3,
        match_names: ["Ancestral robe top", "Ancestral robe bottom"],
      },
    ],
  };
  const tg = (count: number) => ({
    completions: 0,
    awarded: 0,
    bonus_total: 0,
    item_total: 0,
    items: [{ count, scored: count, points: 0 }],
  });
  assert.deepEqual(gatingCounts(group, tg(2)), { got: 0, of: 1 });
  assert.deepEqual(gatingCounts(group, tg(3)), { got: 1, of: 1 });
});

test("itemCellTitle: decimal points render trimmed (1 pt → next worth 0.8)", () => {
  const title = itemCellTitle({
    teamName: "Alpha",
    item: { item_name: "Eclipse atlatl", points: 1 },
    prog: { count: 1, scored: 1, points: 1 },
    decayPercent: 20,
    decayMode: "linear",
  });
  assert.match(title, /next worth 0\.8/);
  const need = itemCellTitle({
    teamName: "Alpha",
    item: { item_name: "Ancestral piece", points: 3, required: 3 },
    prog: undefined,
    decayPercent: 20,
    decayMode: "linear",
  });
  assert.match(need, /needs 3 for the set/);
});

test("iconIdsOf: uses resolved icon_ids, else the single primary icon", () => {
  assert.deepEqual(iconIdsOf({ item_name: "x", points: 1, item_id: 42 }), [42]);
  assert.deepEqual(
    iconIdsOf({ item_name: "x", points: 1, item_id: null, icon_ids: [1, 2, 3] }),
    [1, 2, 3],
  );
  assert.deepEqual(iconIdsOf({ item_name: "x", points: 1 }), []);
});

test("sectionClearPoints: gating items once (required-aware) + bonuses", () => {
  const set: LootSweepSet = {
    task_id: 1,
    label: "CoX",
    decay_percent: 20,
    decay_mode: "linear",
    set_bonus_points: 30,
    set_bonus_max: 1,
    groups: [
      {
        npcs: ["Great Olm"],
        bonus_points: 25,
        bonus_max: 3,
        items: [
          // required 3 → first 3 receipts of a 3-pointer: 3 + 2.4 + 1.8 = 7.2
          { item_name: "Any ancestral piece", points: 3, required: 3, virtual: true, match_names: ["a", "b", "c"] },
          // a bonus/pet item does NOT count toward "clearing"
          { item_name: "Olmlet", points: 45, counts_for_group: false, source: "pet" },
        ],
      },
    ],
    teams: [],
  };
  // 7.2 (ancestral) + 25 (group bonus) + 30 (set bonus) = 62.2
  assert.equal(sectionClearPoints(set), 62.2);
});

test("maxAwardsOf: explicit cap wins, else 5 tiers × awards_per_tier", () => {
  assert.equal(maxAwardsOf({ item_name: "x", points: 1 }), 5);
  assert.equal(maxAwardsOf({ item_name: "x", points: 1, awards_per_tier: 3 }), 15);
  assert.equal(maxAwardsOf({ item_name: "x", points: 1, awards_per_tier: 3, max_awards: 7 }), 7);
});

test("timeAgo: compact buckets, hours run to 48 before days", () => {
  const now = 1_800_000_000_000;
  const at = (secsAgo: number) => Math.floor(now / 1000) - secsAgo;
  assert.equal(timeAgo(at(30), now), "just now");
  assert.equal(timeAgo(at(5 * 60), now), "5m ago");
  assert.equal(timeAgo(at(40 * 3600), now), "40h ago");
  assert.equal(timeAgo(at(3 * 86400), now), "3d ago");
  assert.equal(timeAgo(at(30 * 86400), now), "4w ago");
  assert.equal(timeAgo(null, now), "");
});

test("itemCellTitle: shows decayed next-receipt value, then the cap", () => {
  const item = { item_name: "Armadyl hilt", points: 10 };
  const untouched = itemCellTitle({
    teamName: "Alpha",
    item,
    prog: undefined,
    decayPercent: 20,
    decayMode: "linear",
  });
  assert.match(untouched, /worth 10 each, up to 5/);
  const partial = itemCellTitle({
    teamName: "Alpha",
    item,
    prog: { count: 1, scored: 1, points: 10 },
    decayPercent: 20,
    decayMode: "linear",
  });
  // Second receipt of a 10-pointer at 20% linear decay = 8.
  assert.match(partial, /next worth 8/);
  const capped = itemCellTitle({
    teamName: "Alpha",
    item,
    prog: { count: 6, scored: 5, points: 30 },
    decayPercent: 20,
    decayMode: "linear",
  });
  assert.match(capped, /capped \(5\/5 scored\)/);
});

// --- Public board filters ---------------------------------------------------

const names = (rows: ReturnType<typeof buildMatrixRows>) =>
  rows.map((r) => (r.kind === "set" ? `set:${r.set.label}` : r.kind === "group" ? `group:${r.group.label}` : r.item.item_name));

test("filterMatrixRows: empty query keeps every row", () => {
  const rows = buildMatrixRows([kree, barrows]);
  assert.equal(filterMatrixRows(rows, "  "), rows);
});

test("filterMatrixRows: a set-name match keeps the whole set, punctuation ignored", () => {
  const rows = buildMatrixRows([kree, barrows]);
  assert.deepEqual(names(filterMatrixRows(rows, "kreearra")), [
    "set:Kree'arra",
    "Armadyl helmet",
    "Armadyl hilt",
    "Pet kree'arra",
  ]);
});

test("filterMatrixRows: an item match keeps only that item under its headers", () => {
  const rows = buildMatrixRows([kree, barrows]);
  assert.deepEqual(names(filterMatrixRows(rows, "hilt")), ["set:Kree'arra", "Armadyl hilt"]);
  assert.deepEqual(names(filterMatrixRows(rows, "dharok's helm")), [
    "set:Barrows",
    "group:Dharok",
    "Dharok's helm",
  ]);
});

test("filterMatrixRows: a group label or source NPC keeps that group only", () => {
  const rows = buildMatrixRows([kree, barrows]);
  assert.deepEqual(names(filterMatrixRows(rows, "ahrim the")), [
    "set:Barrows",
    "group:Ahrim",
    "Ahrim's hood",
  ]);
});

test("filterMatrixRows: pooled entries match on their piece names", () => {
  const pooled: LootSweepSet = {
    ...kree,
    task_id: 3,
    label: "Raids",
    groups: [
      {
        npcs: ["Chambers of Xeric"],
        bonus_points: 0,
        bonus_max: 1,
        items: [{ item_name: "Any 3 ancestral", points: 5, match_names: ["Ancestral hat", "Ancestral robe top"] }],
      },
    ],
  };
  assert.deepEqual(names(filterMatrixRows(buildMatrixRows([pooled]), "robe top")), ["set:Raids", "Any 3 ancestral"]);
  assert.deepEqual(filterMatrixRows(buildMatrixRows([pooled]), "zulrah"), []);
});

test("sweepCategories: tab order, counts, missing category is other", () => {
  const sets = [
    { category: "slayer" },
    { category: "raids" },
    {},
    { category: "raids" },
    { category: "mystery" },
  ];
  assert.equal(sweepCategoryOf({}), "other");
  assert.deepEqual(sweepCategories(sets), [
    { key: "raids", count: 2 },
    { key: "slayer", count: 1 },
    { key: "other", count: 1 },
    { key: "mystery", count: 1 },
  ]);
});

// --- XP / kill-count entries ------------------------------------------------

test("metric entries: step and progress labels", () => {
  const kc = { item_name: "Zulrah kills", points: 5, source: "kc" as const, per: 25 };
  const xp = {
    item_name: "Slayer XP",
    points: 4,
    source: "xp" as const,
    per: 500_000,
    skill: "slayer",
  };
  assert.equal(isMetricItem(kc), true);
  assert.equal(isMetricItem({ source: "drop" }), false);
  assert.equal(metricStepLabel(kc), "every 25 kills");
  assert.equal(metricStepLabel({ ...kc, per: 1 }), "every kill");
  assert.equal(metricStepLabel(xp), "every 500k Slayer XP");
  assert.equal(metricProgressLabel(kc, 37), "37 kills · 13 to the next");
  assert.equal(metricProgressLabel(kc, 1), "1 kill · 24 to the next");
  assert.equal(metricProgressLabel(xp, 1_250_000), "1.25M XP · 250k to the next");
  // Capped (5 receipts × 25): no "to the next".
  assert.equal(metricProgressLabel(kc, 200), "200 kills");
  assert.equal(metricProgressLabel({ item_name: "X", points: 1 }, 5), "");
});

test("metric entries: cell title shows progress", () => {
  const kc = { item_name: "Zulrah kills", points: 5, source: "kc" as const, per: 25 };
  const title = itemCellTitle({
    teamName: "Red",
    item: kc,
    prog: { count: 1, scored: 1, points: 5, progress: 30 },
    decayPercent: 20,
    decayMode: "linear",
  });
  assert.equal(
    title,
    "Zulrah kills (every 25 kills): Red: 30 kills · 20 to the next · 1 receipt · 5 pts banked",
  );
});
