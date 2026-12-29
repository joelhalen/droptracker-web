import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EventInputSchema,
  LadderAdminSchema,
  LadderBoardSchema,
  LadderChangeSchema,
  onlyKnownEventKinds,
} from "@droptracker/api-types";
import { visibleManagerTabs } from "../lib/event-settings-search";
import { eventTypeLabel } from "../lib/event-timeline";

const boss = { id: 10, target: 12, name: "Clue Scroll (Hard)" };
const config = { ranking: "lowest", quota: "shared", bosses: [boss] };
const stack = { id: 995, name: "Coins", quantity: "100", gp: "100" };
const gp = "9007199254740993";
const base = { id: 1, name: "Red", done: 12, target: 12, gp, items: [stack] };
const standing = {
  ...base,
  qualified: true,
  pending: 0,
  rank: 1,
  score: "100",
  bosses: [{ ...base, ...boss, members: [{ id: 3, name: "Player", done: 12, gp }] }],
  highlight: { source: boss.name, player: "Player", kc: 7, items: [stack] },
};

test("Luck Ladder has its own creation, management and timeline entry", () => {
  const kind = "luck_ladder";
  assert.equal(EventInputSchema.parse({ group_id: 7, name: "Friday race", kind }).kind, kind);
  assert.deepEqual(onlyKnownEventKinds([{ key: kind }]), [{ key: kind }]);
  const tabs = visibleManagerTabs({ kind, groupId: 7 });
  assert.ok(tabs.includes(kind) && !tabs.includes("tasks") && !tabs.includes("board"));
  assert.ok(!tabs.includes("lightning"));
  assert.ok(!visibleManagerTabs({ kind: "loot_rush", groupId: 7 }).includes(kind));
  assert.equal(eventTypeLabel({ kind, has_bingo: false }), "Luck Ladder");
});
test("four scoring modes, two quotas and positive targets", () => {
  for (const ranking of ["richest", "driest", "highest", "lowest"])
    for (const quota of ["player", "shared"]) {
      const result = LadderChangeSchema.parse({
        revision: 1,
        config: { ...config, ranking, quota },
      });
      assert.deepEqual(result, {
        revision: 1,
        config: { ranking, quota, bosses: [{ id: 10, target: 12 }] },
      });
    }
  for (const bosses of [[], [{ id: 1, target: 0 }], [{ id: 1, target: 2.5 }]]) {
    assert.equal(
      LadderChangeSchema.safeParse({ revision: 1, config: { ...config, bosses } }).success,
      false,
    );
  }
});
test("team collection and winning casket are independent, with exact GP", () => {
  const board = LadderBoardSchema.parse({
    config,
    solo: false,
    standings: [standing],
    queue: ["private"],
  });
  assert.equal(board.standings[0]?.gp, gp);
  assert.equal(board.standings[0]?.highlight?.kc, 7);
  assert.equal(board.standings[0]?.score, "100");
  assert.ok(!("queue" in board));
  assert.equal(LadderAdminSchema.parse({ config, revision: 1, queue: [] }).revision, 1);
  assert.equal(
    LadderChangeSchema.safeParse({ revision: 1, token: "a", decision: 0 }).success,
    false,
  );
});
