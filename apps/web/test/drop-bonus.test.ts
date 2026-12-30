import assert from "node:assert/strict";
import { test } from "node:test";
import { bonusRuleSentence } from "../lib/competition";
import {
  draftFromRule,
  dropBonusExample,
  dropBonusProblem,
  emptyDropBonus,
  ruleFromDraft,
  scoreDrops,
  type BonusRuleInput,
  type DropBonusDraft,
} from "../lib/drop-bonus";
import { makeTranslator } from "../lib/i18n/core";

const t = makeTranslator("en", null);
const items = [
  { name: "Jar of swamp", points: 20 },
  { name: "Abyssal cudgel", points: 10 },
];
const draft = (p: Partial<DropBonusDraft>): DropBonusDraft => ({ ...emptyDropBonus(), items, ...p });
const config = (r: BonusRuleInput) => JSON.parse(r.task?.config ?? "null");

test("every drop / different items price each item on its own", () => {
  const every = ruleFromDraft(draft({ mode: "every" }));
  assert.deepEqual(every.drops, { mode: "every" });
  assert.equal(every.unlimited, true);
  assert.deepEqual(config(every).items, [
    { item_name: "Jar of swamp", points: 20 },
    { item_name: "Abyssal cudgel", points: 10 },
  ]);
  const different = ruleFromDraft(draft({ mode: "different", limit: 5 }));
  assert.deepEqual(different.drops, { mode: "distinct" });
  assert.equal(different.max_awards, 5);
  assert.equal(different.unlimited, undefined);
});

test("the worked example matches the race's scoring", () => {
  const run = ["Jar of swamp", "Abyssal cudgel", "Jar of swamp"];
  assert.equal(scoreDrops(draft({ mode: "every" }), run), 50);
  assert.equal(scoreDrops(draft({ mode: "different" }), run), 30);
  assert.equal(scoreDrops(draft({ mode: "every", limit: 2 }), run), 30);
  assert.equal(scoreDrops(draft({ mode: "set", points: 100, itemPoints: true }), run), 130);
  assert.equal(scoreDrops(draft({ mode: "set", points: 100 }), run), 100);
  assert.match(dropBonusExample(draft({ mode: "every" }), t)!, /= 50 points/);
});

test("every choice survives a save and re-open", () => {
  const drafts: DropBonusDraft[] = [
    draft({ mode: "every", limit: 4, name: "Uniques" }),
    draft({ mode: "different" }),
    draft({ mode: "set", points: 100, itemPoints: true }),
    draft({ mode: "set", points: 100 }),
    draft({ mode: "number", need: 2, points: 40, limit: 3 }),
    draft({ mode: "number", need: 2, points: 40, differentOnly: true }),
    draft({ mode: "number", need: 2, points: 40, items: [items[0]!] }),
    draft({ mode: "groups", items: [], groups: [
      { mode: "all_of", need: 1, items: [{ name: "Tanzanite fang" }, { name: "Magic fang" }] },
      { mode: "any_of", need: 1, items: [{ name: "Tanzanite mutagen" }] },
    ] }),
  ];
  for (const d of drafts) {
    assert.equal(dropBonusProblem(d, t), null, d.mode);
    const saved = ruleFromDraft(d);
    const reopened = draftFromRule(saved);
    assert.equal(reopened.mode, d.mode);
    assert.deepEqual(ruleFromDraft(reopened), saved, d.mode);
  }
});

test("bonuses from the old builder open in the matching choice", () => {
  const old = (config: unknown, more: Partial<BonusRuleInput> = {}, target?: string, value = 1) =>
    draftFromRule({
      type: "task",
      points: 25,
      max_awards: 1,
      ...more,
      task: { type: "item_collection", target, target_value: value, config: config ? JSON.stringify(config) : null },
    });
  const single = old({ source_npcs: ["Zulrah"] }, { max_awards: 2 }, "Jar of swamp");
  assert.equal(single.mode, "every");
  assert.deepEqual(single.items, [{ name: "Jar of swamp", points: 25 }]);
  assert.equal(single.limit, 2);
  assert.equal(old({ kind: "all_of", items: ["A", "B"] }, {}, undefined, 2).mode, "set");
  assert.equal(old({ kind: "any_of", items: ["A", "B"] }).mode, "number");
  const pool = { kind: "point_collection", items: [{ item_name: "A", points: 5 }] };
  assert.equal(old(pool, {}, undefined, 50).mode, "points_goal");
  // The workaround clans used for "every drop pays its own points".
  assert.equal(old(pool, { points: 1, unlimited: true }).mode, "every");
});

test("drop bonuses read as a sentence", () => {
  const every = ruleFromDraft(draft({ mode: "every" }));
  assert.equal(bonusRuleSentence(every), "+10 to 20 pts for every listed drop, no limit per player");
  const jar = ruleFromDraft(draft({ mode: "every", items: [items[0]!], limit: 3 }));
  assert.equal(bonusRuleSentence(jar), "+20 pts for every Jar of swamp, up to 3 drops per player");
  const set = ruleFromDraft(draft({ mode: "set", itemPoints: true, points: 100 }));
  assert.equal(
    bonusRuleSentence(set),
    "+10 to 20 pts for each different listed drop, plus 100 for the full set",
  );
  // A flat set, still unsaved, already says what it asks for.
  assert.equal(
    bonusRuleSentence(ruleFromDraft(draft({ mode: "set", points: 100 }))),
    "+100 pts for all 2 listed drops",
  );
});
