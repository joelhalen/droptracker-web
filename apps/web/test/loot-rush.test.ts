import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EventSummarySchema,
  EventInputSchema,
  onlyKnownEventKinds,
  LootRushBoardSchema,
  LootRushCollectionSchema,
  LootRushRulesSchema,
  LootRushQueueSchema,
  LootRushDecisionSchema,
  LootRushConfigSchema,
} from "@droptracker/api-types";
import {
  DEFAULT_LOOT_RUSH_DRAFT,
  displayGp,
  lootRushDraftFrom,
  lootRushRulesFrom,
  sourceNames,
} from "../lib/loot-rush";
import { mockEvents } from "../lib/mock-data";

const base = {
  version: 1,
  ranking: "total_gp",
  competitors: "individual",
  credit: "full_value",
  sources: { mode: "all" },
};
test("Loot Rush is a known, creatable kind (the registry decides who may)", () => {
  assert.equal(
    EventSummarySchema.parse({ ...mockEvents()[0], kind: "loot_rush" }).kind,
    "loot_rush",
  );
  assert.deepEqual(onlyKnownEventKinds([{ key: "loot_rush" }, { key: "nope" }]), [
    { key: "loot_rush" },
  ]);
  const input = { group_id: 7, name: "Friday race", kind: "loot_rush" };
  assert.ok(EventInputSchema.safeParse(input).success);
});
test("saved rules round-trip through the editor, variants collapsing by name", () => {
  const config = LootRushRulesSchema.parse({
    ...base,
    ranking: "largest_drop",
    competitors: "team",
    credit: "recorded_shares",
    sources: { mode: "selected", npc_ids: [12, 11, 13] },
  });
  const draft = lootRushDraftFrom(config, { "11": "Boss", "12": "Boss", "13": "Other" });
  assert.deepEqual(draft.selected, [
    { name: "Boss", id: 11 },
    { name: "Other", id: 13 },
  ]);
  const rules = lootRushRulesFrom(draft);
  assert.ok(rules.success);
  assert.deepEqual(rules.data, { ...config, sources: { mode: "selected", npc_ids: [11, 13] } });
  assert.deepEqual(lootRushDraftFrom(null), DEFAULT_LOOT_RUSH_DRAFT);
  assert.ok(!lootRushRulesFrom({ ...draft, selected: [{ name: "?", id: null }] }).success);
  assert.deepEqual(
    LootRushConfigSchema.parse({ event_id: 6, config: null }),
    { event_id: 6, config: null, npc_names: {} },
  );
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
  const stack = { item_id: 995, name: "Coins", quantity: gp, gp, best_gp: "1" };
  const collection = { event_id: 6, competitor_id: 1, revision: 2, items: [stack] };
  assert.deepEqual(LootRushCollectionSchema.parse(collection), collection);
  const preview = { ...data.standings[0], items: [stack], item_count: 1 };
  assert.deepEqual(LootRushBoardSchema.parse({ ...data, standings: [preview] }).standings, [preview]);
  assert.equal(LootRushBoardSchema.safeParse({
    ...data, standings: [{ ...preview, items: Array(4).fill(stack) }],
  }).success, false);
  for (const invalid of [{ quantity: "0" }, { gp: Number(gp) }, { best_gp: "-1" }, { item_id: -1 }]) {
    assert.equal(LootRushCollectionSchema.safeParse({
      ...collection, items: [{ ...stack, ...invalid }],
    }).success, false);
  }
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
  const detailed = { ...row, reason: "clan moderation", player_name: "One", npc_id: 7, gp: "1000", received_at: 5 };
  assert.equal(LootRushQueueSchema.parse([detailed])[0]?.gp, "1000");
  for (const decision of ["approve", "exclude", "reset"])
    assert.ok(LootRushDecisionSchema.safeParse({ ...row, decision }).success);
  // "solo" is gone: split credit follows the clan's split ledger, never a ruling.
  assert.ok(!LootRushDecisionSchema.safeParse({ ...row, decision: "solo" }).success);
  for (const change of [{ drop_id: 0 }, { revision: null }, { decision: "award" }, { gp: 1 }])
    assert.ok(!LootRushDecisionSchema.safeParse({ ...row, decision: "approve", ...change }).success);
});

test("rotation slots carry selected bosses and require an explicit edit scope", async () => {
  const { LootRushEditSchema } = await import("@droptracker/api-types");
  const slot = { start: 100, end: 200, sources: { mode: "selected", npc_ids: [11] } };
  const input = { revision: 1, rules: base, slots: [slot], reveal: "slot" };
  assert.ok(!LootRushEditSchema.safeParse(input).success);
  for (const scope of ["draft", "future", "all"]) {
    assert.ok(LootRushEditSchema.safeParse({ ...input, scope }).success);
  }
  assert.ok(!LootRushEditSchema.safeParse({ ...input, scope: "all", slots: [{ ...slot, sources: { mode: "all" } }] }).success);
});
