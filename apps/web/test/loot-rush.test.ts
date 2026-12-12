import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EventSummarySchema,
  EventInputSchema,
  onlyKnownEventKinds,
  LootRushBoardSchema,
  LootRushRulesSchema,
  LootRushQueueSchema,
  LootRushDecisionSchema,
} from "@droptracker/api-types";
import { sourceNames, displayGp } from "../lib/loot-rush";
import { mockEvents } from "../lib/mock-data";

const base = {
  version: 1,
  ranking: "total_gp",
  competitors: "individual",
  credit: "full_value",
  sources: { mode: "all" },
};
test("pilot events are readable but cannot be created or picked", () => {
  assert.equal(
    EventSummarySchema.parse({ ...mockEvents()[0], kind: "loot_rush" }).kind,
    "loot_rush",
  );
  assert.deepEqual(onlyKnownEventKinds([{ key: "loot_rush" }, { key: "botw" }]), [{ key: "botw" }]);
  const input = { group_id: 7, name: "Friday race", kind: "standard" };
  assert.ok(EventInputSchema.safeParse(input).success);
  assert.ok(!EventInputSchema.safeParse({ ...input, kind: "loot_rush" }).success);
});
for (const ranking of ["total_gp", "largest_drop"])
  for (const competitors of ["team", "individual"])
    for (const credit of ["full_value", "recorded_shares"])
      for (const npc_ids of [null, [11], [11, 12]]) {
        test([ranking, competitors, credit, npc_ids?.length ?? "all"].join(" "), () => {
          const sources = npc_ids ? { mode: "selected", npc_ids } : { mode: "all" };
          const config = { version: 1, ranking, competitors, credit, sources };
          assert.deepEqual(LootRushRulesSchema.parse(config), config);
        });
      }
test("invalid selected NPCs never default to all sources", () => {
  for (const npc_ids of [[], [null], [0], [-1], [1, 1]])
    assert.ok(
      !LootRushRulesSchema.safeParse({ ...base, sources: { mode: "selected", npc_ids } }).success,
    );
  assert.deepEqual(
    sourceNames({ mode: "selected", npc_ids: [1, 2, 3] }, [
      { npc_id: 1, name: "Boss" },
      { npc_id: 2, name: "Boss" },
    ]),
    ["Boss", "NPC #3"],
  );
});
test("core owns ties and zero placements and GP remains exact", () => {
  const gp = "9007199254740993";
  const data = {
    event_id: 6,
    rules: base,
    starts_at: 1,
    ends_at: 2,
    status: "final",
    revision: 2,
    pending_count: 0,
    standings: [
      { competitor_id: 1, name: "One", rank: 1, gp },
      { competitor_id: 2, name: "Two", rank: 1, gp },
      { competitor_id: 3, name: "Three", rank: null, gp: "0" },
    ],
  };
  assert.deepEqual(
    LootRushBoardSchema.parse(data).standings.map((r) => r.rank),
    [1, 1, null],
  );
  assert.equal(displayGp(gp), "9,007,199,254,740,993 GP");
  for (const invalid of [Number(gp), "0.1", "-1", "1e3"])
    assert.ok(
      !LootRushBoardSchema.safeParse({
        ...data,
        standings: [{ ...data.standings[0], gp: invalid }],
      }).success,
    );
});
test("review decisions require positive identifiers, an explicit revision and no GP override", () => {
  const row = { drop_id: 10, revision: 1 };
  assert.equal(LootRushQueueSchema.parse([{ ...row, reason: "confirmation" }]).length, 1);
  for (const decision of ["solo", "approve", "exclude", "reset"])
    assert.ok(LootRushDecisionSchema.safeParse({ ...row, decision }).success);
  for (const change of [{ drop_id: 0 }, { revision: null }, { decision: "award" }, { gp: 1 }])
    assert.ok(!LootRushDecisionSchema.safeParse({ ...row, decision: "solo", ...change }).success);
});
