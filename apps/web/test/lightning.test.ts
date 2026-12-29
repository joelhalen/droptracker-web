import assert from "node:assert/strict";
import { test } from "node:test";
import { getConfigField } from "@droptracker/api-types";
import { isFieldShown } from "../lib/group-settings-sections";
import { effectLines, phaseAt, scopeText } from "../lib/lightning";
import type { Translator } from "../lib/i18n";

const t = ((s: string) => s) as unknown as Translator;
const round = { credit_multiplier: 2, points_multiplier: 3, first_points: 1500 };
const lines = (kind: string, metric?: string) =>
  effectLines(round, { kind, competition: metric ? { metric: { kind: metric } } : null } as never, t);

test("a round's effects are named for the kind of event", () => {
  assert.deepEqual(lines("bingo"), [
    "Kills and items count 2x", "Points are worth 3x", "Points for the first team: +1,500",
  ]);
  assert.equal(lines("sotw", "skill")[0], "XP counts 2x");
  assert.equal(lines("loot_rush")[1], "Loot is worth 3x");
  assert.equal(lines("conquest")[1], "Troops count 3x");
  assert.equal(lines("board_game")[2], "Coins for the first team: +1,500");
});

test("effects a round doesn't have are left out", () => {
  const none = { credit_multiplier: 1, points_multiplier: 2, first_points: 0 };
  assert.deepEqual(effectLines(none, { kind: "bingo", competition: null } as never, t), ["Points are worth 2x"]);
});

test("scope and phase", () => {
  assert.equal(scopeText({ task_labels: [], targets: [] }), null);
  assert.equal(scopeText({ task_labels: ["10 KC"], targets: [{ type: "npc", name: "Callisto" }] }), "10 KC, Callisto");
  const at = (now: number) => phaseAt({ starts_at: 10, ends_at: 20 }, now);
  assert.deepEqual([at(9), at(10), at(19), at(20)], ["upcoming", "active", "active", "ended"]);
});

test("the nickname format only shows while nicknames are set", () => {
  const format = getConfigField("member_nickname_format")!;
  const key = (f: { key: string }) => f.key;
  assert.equal(isFieldShown(format, key, {}), false);
  assert.equal(isFieldShown(format, key, { auto_set_member_nicknames: true }), true);
});
