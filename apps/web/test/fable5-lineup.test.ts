import { strict as assert } from "node:assert";
import { test } from "node:test";
import { rankBosses, shortGp, sumForms, type MonthFigures } from "../app/(site)/fable5/lineup";

const fig = (loot: number, drops = 1, players = 1): MonthFigures => ({ loot, drops, players });
const form = (loot: number, drops: number, players: number) => ({
  month: { loot: { value: loot }, drop_count: drops, unique_players: players },
});

test("sumForms adds loot and drops across a boss's forms", () => {
  assert.deepEqual(sumForms([form(100, 3, 10), form(50, 2, 4)]), { loot: 150, drops: 5, players: 10 });
});

test("sumForms does not add players: the same people fight both forms", () => {
  assert.equal(sumForms([form(1, 1, 400), form(1, 1, 460)]).players, 460);
});

test("sumForms skips a form whose read failed", () => {
  assert.deepEqual(sumForms([null, form(70, 7, 2)]), { loot: 70, drops: 7, players: 2 });
  assert.deepEqual(sumForms([null, null]), { loot: 0, drops: 0, players: 0 });
});

test("rankBosses puts the richest first and numbers them from 1", () => {
  const out = rankBosses(["a", "b", "c"], [fig(10), fig(300), fig(20)]);
  assert.deepEqual(out.map((o) => [o.boss, o.rank]), [["b", 1], ["c", 2], ["a", 3]]);
});

test("rankBosses leaves bosses with no loot unranked, in catalogue order, after the ranked", () => {
  const out = rankBosses(["a", "b", "c", "d"], [fig(0), fig(5), fig(0), fig(9)]);
  assert.deepEqual(out.map((o) => [o.boss, o.rank]), [["d", 1], ["b", 2], ["a", null], ["c", null]]);
});

test("rankBosses keeps catalogue order when nothing has loot (an empty month)", () => {
  const out = rankBosses(["a", "b", "c"], [fig(0), fig(0), fig(0)]);
  assert.deepEqual(out.map((o) => o.boss), ["a", "b", "c"]);
  assert.ok(out.every((o) => o.rank === null));
});

test("rankBosses breaks a tie by catalogue order", () => {
  const out = rankBosses(["a", "b"], [fig(7), fig(7)]);
  assert.deepEqual(out.map((o) => o.boss), ["a", "b"]);
});

test("rankBosses treats a missing figure as no loot", () => {
  const out = rankBosses(["a", "b"], [fig(4)]);
  assert.deepEqual(out.map((o) => [o.boss, o.rank]), [["a", 1], ["b", null]]);
});

test("shortGp fits a rail chip", () => {
  assert.equal(shortGp(684_040_000_000), "684B");
  assert.equal(shortGp(19_760_000_000), "19.8B");
  assert.equal(shortGp(431_200_000), "431M");
  assert.equal(shortGp(58_100_000), "58.1M");
  assert.equal(shortGp(9_400), "9.4K");
});
