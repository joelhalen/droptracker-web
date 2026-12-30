import assert from "node:assert/strict";
import { test } from "node:test";
import { BossBonusesSchema } from "@droptracker/api-types";
import { defaultTime, hasSuggestions, suggestedRules, timeOptions, withSuggestions } from "../lib/boss-bonuses";
import { bossDisplayName, bossRecordName } from "../lib/competition";
import { LEAD_UNITS, leadUnit, toLeadMinutes } from "../lib/discord-lead";
import { makeTranslator } from "../lib/i18n/core";
import { addWeek } from "../lib/local-datetime";

const t = makeTranslator("en", null);
const time = (npc: string, tier: string, ms: number, team: string | null = null) => ({ npc, tier, ms, team });
const facts = BossBonusesSchema.parse({
  timed: ["Zulrah"],
  times: [time("Zulrah", "Elite", 80_000), time("Zulrah", "Grandmaster", 54_000)],
  solo_only: true,
  items: [{ name: "Magic fang", points: 25 }, { name: "Magma mutagen", points: 75 }],
  pets: [{ name: "Pet snakeling", points: 60 }],
});

test("the game's times are offered for the boss, also under its saved lower-case name", () => {
  assert.deepEqual(timeOptions(facts, "zulrah", t).map((o) => o.label), ["Elite 1:20", "Grandmaster 0:54"]);
  assert.deepEqual(timeOptions(facts, "Vorkath", t), []);
  assert.deepEqual(timeOptions(null, "Zulrah", t), []);
  const raid = BossBonusesSchema.parse({ times: [time("Chambers of Xeric", "Master", 990_000, "Trio")] });
  assert.equal(timeOptions(raid, "Chambers of Xeric", t)[0]!.label, "Trio, Master 16:30");
  // A raid time belongs to one team size, so none is picked for you.
  assert.equal(defaultTime(raid, "Chambers of Xeric"), 60_000);
  assert.equal(defaultTime(facts, "Zulrah"), 80_000);
});

test("suggested bonuses are ordinary rules: uniques, pet and a time", () => {
  const [drops, pet, kill] = suggestedRules(facts, ["zulrah"], t);
  assert.equal(drops!.label, "Zulrah uniques");
  assert.deepEqual(drops!.drops, { mode: "every" });
  assert.equal(drops!.unlimited, true);
  assert.deepEqual(JSON.parse(drops!.task!.config!).items, [
    { item_name: "Magic fang", points: 25 },
    { item_name: "Magma mutagen", points: 75 },
  ]);
  assert.deepEqual(pet, { type: "pet", points: 60, max_awards: 1, pets: ["Pet snakeling"] });
  assert.equal(kill!.threshold_ms, 80_000);
  // Two bosses: no single kill time fits.
  assert.equal(suggestedRules(facts, ["Zulrah", "Vorkath"], t).length, 2);
});

test("taking them ranks the race by points, and keeps a rate already set", () => {
  assert.deepEqual(withSuggestions({ npcs: ["Zulrah"] }, facts, t).ranking, { mode: "points", gained_per_point: 1 });
  assert.equal(
    "ranking" in withSuggestions({ npcs: ["Zulrah"], ranking: { mode: "points", gained_per_point: 5 } }, facts, t),
    false,
  );
  assert.equal(hasSuggestions(null), false);
  assert.equal(hasSuggestions(BossBonusesSchema.parse({})), false);
});

test("Moons of Peril is shown by name and stored as what records its kills", () => {
  assert.equal(bossRecordName("Moons of Peril"), "Lunar Chest");
  assert.equal(bossRecordName("Zulrah"), "Zulrah");
  assert.equal(bossDisplayName("lunar chest"), "Moons of Peril");
  assert.equal(bossDisplayName("theatre of blood"), "Theatre of Blood");
  assert.equal(bossDisplayName("the nightmare"), "The Nightmare");
  assert.equal(bossDisplayName("TzKal-Zuk"), "TzKal-Zuk");
});

test("+1 week keeps the clock time over month ends and clock changes", () => {
  assert.equal(addWeek("2027-01-28T18:00"), "2027-02-04T18:00");
  assert.equal(addWeek("2027-03-25T22:30"), "2027-04-01T22:30");
  assert.equal(addWeek("2026-12-28T00:00"), "2027-01-04T00:00");
  assert.equal(addWeek(""), "");
});

test("the Discord event's lead reads in the biggest unit that fits", () => {
  assert.deepEqual([10, 90, 60, 300, 1440, 2880].map(leadUnit), ["minutes", "minutes", "hours", "hours", "days", "days"]);
  assert.equal(toLeadMinutes(5, "hours"), 300);
  assert.equal(toLeadMinutes(1, "minutes"), 5);
  assert.equal(toLeadMinutes(99, "days"), 10_080);
  for (const u of Object.values(LEAD_UNITS)) assert.ok(u.max * u.minutes <= 10_080 && u.min * u.minutes >= 5);
});
