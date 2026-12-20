import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applySweepOrder,
  carrySweepPosition,
  mergeSweepConfig,
  sortSweepTasks,
  sweepSummary,
} from "../lib/loot-sweep-library";

const kree = {
  kind: "loot_sweep",
  decay_percent: 20,
  decay_mode: "linear",
  set_bonus_points: 0,
  set_bonus_max: 5,
  groups: [
    {
      npcs: ["Kree'arra"],
      bonus_points: 40,
      bonus_max: 1,
      items: [
        { item_name: "Armadyl helmet", item_id: 11826, points: 9 },
        { item_name: "Armadyl hilt", points: 13 },
        { item_name: "Pet kree'arra", points: 60, counts_for_group: false, source: "pet" },
      ],
    },
  ],
};

test("sweepSummary: groups, items, flags and point totals", () => {
  const s = sweepSummary(JSON.stringify(kree))!;
  assert.equal(s.itemCount, 3);
  assert.deepEqual(s.npcs, ["Kree'arra"]);
  assert.deepEqual(
    s.groups[0]!.items.map((i) => [i.name, i.points, i.extra, i.pet, i.itemId]),
    [
      ["Armadyl helmet", 9, false, false, 11826],
      ["Armadyl hilt", 13, false, false, null],
      ["Pet kree'arra", 60, true, true, null],
    ],
  );
  // Clear once: 9 + 13 + bonus 40 (the pet is an extra).
  assert.equal(s.clearPoints, 62);
  // Max: each item over 5 receipts (×3 of base), pet too, bonus once.
  assert.equal(s.maxPoints, 27 + 39 + 180 + 40);
});

test("sweepSummary: v1 flat item lists read as one group; junk is null", () => {
  const s = sweepSummary({ items: [{ item_name: "Abyssal whip", points: 5 }], npcs: ["Abyssal demon"] })!;
  assert.equal(s.groups.length, 1);
  assert.deepEqual(s.groups[0]!.npcs, ["Abyssal demon"]);
  assert.equal(sweepSummary("nope"), null);
  assert.equal(sweepSummary(null), null);
});

test("mergeSweepConfig: appends groups and names unlabeled ones", () => {
  const dks = {
    kind: "loot_sweep",
    decay_percent: 50,
    position: 3,
    groups: [{ label: "Rex", npcs: ["Dagannoth Rex"], bonus_points: 5, bonus_max: 1, items: [{ item_name: "Berserker ring", points: 4 }] }],
  };
  const merged = mergeSweepConfig(JSON.stringify(dks), JSON.stringify(kree), { target: "DKs", source: "Kree'arra" })!;
  const groups = merged.groups as { label: string; npcs: string[] }[];
  assert.deepEqual(groups.map((g) => g.label), ["Rex", "Kree'arra"]);
  // The target keeps its own rules and place on the board.
  assert.equal(merged.decay_percent, 50);
  assert.equal(merged.position, 3);
});

test("mergeSweepConfig: a v1 target moves its bonus onto its group", () => {
  const v1 = { items: [{ item_name: "Abyssal whip", points: 5 }], set_bonus_points: 10, npcs: ["Abyssal demon"] };
  const merged = mergeSweepConfig(v1, kree, { target: "Demons", source: "Kree" })!;
  assert.equal(merged.items, undefined);
  assert.equal(merged.set_bonus_points, 0);
  const groups = merged.groups as { label: string; bonus_points: number }[];
  assert.deepEqual(groups.map((g) => [g.label, g.bonus_points]), [["Demons", 10], ["Kree", 40]]);
  assert.equal(mergeSweepConfig(kree, { groups: [] }, { target: "a", source: "b" }), null);
});

test("sortSweepTasks / applySweepOrder: positions first, then id", () => {
  const tasks = [
    { id: 5, config: null },
    { id: 2, config: JSON.stringify({ position: 1 }) },
    { id: 9, config: JSON.stringify({ position: 0 }) },
    { id: 3, config: "{}" },
  ];
  assert.deepEqual(sortSweepTasks(tasks).map((t) => t.id), [9, 2, 3, 5]);
  const moved = applySweepOrder(tasks, [5, 3, 9, 2]);
  assert.deepEqual(sortSweepTasks(moved).map((t) => t.id), [5, 3, 9, 2]);
});

test("carrySweepPosition: an edit keeps the set's place", () => {
  const before = { config: JSON.stringify({ kind: "loot_sweep", position: 4 }) };
  const after = { config: JSON.stringify({ kind: "loot_sweep", groups: [] }) };
  assert.equal(JSON.parse(carrySweepPosition(before, after).config!).position, 4);
  assert.equal(carrySweepPosition<{ config?: string | null }>({ config: null }, after), after);
});
