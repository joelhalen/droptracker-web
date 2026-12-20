import { test } from "node:test";
import assert from "node:assert/strict";
import type { GroupWrapped } from "../lib/wrapped";
import {
  addCustomPage,
  applyDesign,
  effectiveOrder,
  emptyDesign,
  entryDetail,
  entryKey,
  movePage,
  removeCustomPage,
  setPageText,
  toggleEntry,
  togglePage,
  WrappedDesignSchema,
} from "../lib/wrapped-design";

const story = ({
  scope: "group_wrapped",
  version: 2,
  year: 2026,
  through: "2026-12-16",
  complete: false,
  subject: { id: 7, name: "Clan" },
  slides: [{ kind: "intro" }, { kind: "moments" }, { kind: "pets" }, { kind: "event", index: 0 }, { kind: "persona" }, { kind: "summary" }],
  available: [{ kind: "intro" }, { kind: "moments" }, { kind: "grind" }, { kind: "pets" }, { kind: "event", index: 0 },
    { kind: "event", index: 1 }, { kind: "persona" }, { kind: "summary" }],
  facts: {
    loot: { total: 1, drops: 1, biggest_drops: [{ item_id: 20997, player: "a", value: 5, item: "Tbow" }, { item_id: 1, player: "b", value: 4 }] },
    moments: [{ player_id: 1, item_id: 10, player: "a", item: "X" }, { player_id: 2, item_id: 11, player: "b", item: "Y" }],
    pets: { total: 3, kinds: 2, list: [{ item_id: 5, pet: "P", count: 2 }, { item_id: 6, pet: "Q", count: 1 }] },
  },
} as unknown) as GroupWrapped;

const ids = (w: ReturnType<typeof applyDesign>) => w.slides.map((s) => (s.kind === "event" ? `event:${s.index}` : s.id ?? s.kind));

test("no design: the story as built", () => {
  assert.equal(applyDesign(story), story);
  assert.deepEqual(ids(applyDesign(story, emptyDesign())), ["intro", "moments", "pets", "event:0", "persona", "summary"]);
});

test("pages the default left out are offered hidden, and can be switched on and moved", () => {
  const { order, hidden } = effectiveOrder(emptyDesign(), story);
  assert.deepEqual(order, ["moments", "pets", "event:0", "persona", "grind", "event:1"]);
  assert.deepEqual([...hidden].sort(), ["event:1", "grind"]);
  let d = togglePage(emptyDesign(), story, "grind");
  d = movePage(d, story, "grind", -1);
  d = togglePage(d, story, "pets");
  assert.deepEqual(ids(applyDesign(story, d)), ["intro", "moments", "event:0", "grind", "persona", "summary"]);
});

test("intro and summary always bracket the story", () => {
  const d = { ...emptyDesign(), order: ["summary", "pets", "intro", "moments"] };
  const out = ids(applyDesign(story, d));
  assert.equal(out[0], "intro");
  assert.equal(out[out.length - 1], "summary");
  assert.equal(out.filter((x) => x === "intro").length, 1);
});

test("custom pages land before the persona and can be removed", () => {
  const { design, id } = addCustomPage(emptyDesign(), story);
  assert.equal(id, "custom:1");
  const out = ids(applyDesign(story, design));
  assert.ok(out.indexOf("custom:1") === out.indexOf("persona") - 1);
  const w = applyDesign(story, design);
  assert.ok((w.facts as { custom_pages?: Record<string, unknown> }).custom_pages?.["custom:1"]);
  assert.ok(!ids(applyDesign(story, removeCustomPage(design, "custom:1"))).includes("custom:1"));
});

test("a clan's words ride on the slide", () => {
  const d = setPageText(emptyDesign(), "moments", "kicker", "Our best moments");
  const s = applyDesign(story, d).slides.find((x) => x.kind === "moments");
  assert.equal(s?.copy?.kicker, "Our best moments");
  assert.deepEqual(setPageText(d, "moments", "kicker", "  ").text, {});
});

test("removed entries make way for the next in line", () => {
  let d = toggleEntry(emptyDesign(), "moments", entryKey("moments", { player_id: 1, item_id: 10 }));
  d = toggleEntry(d, "biggest_drops", "20997");
  d = toggleEntry(d, "pets", "5");
  const w = applyDesign(story, d);
  assert.deepEqual(w.facts.moments?.map((m) => m.player), ["b"]);
  assert.deepEqual(w.facts.loot.biggest_drops?.map((b) => b.item_id), [1]);
  assert.deepEqual(w.facts.pets?.list?.map((p) => p.pet), ["Q"]);
  assert.deepEqual(toggleEntry(d, "pets", "5").exclude.pets, undefined);
});

test("a stored design from the API parses with defaults", () => {
  const d = WrappedDesignSchema.parse({ music: "harmony" });
  assert.deepEqual(d.order, []);
  assert.equal(d.music, "harmony");
});

test("each list entry shows what its card shows", () => {
  const grind = entryDetail("grind", {
    player_id: 5751188, player: "JarSlurpie", item_id: 31043, item: "Fletching knife", source: "Vale offerings",
    kc: 2006, one_in: 333, ratio: 6.0, date: "2026-08-15", account_label: "Group ironman",
  });
  assert.equal(grind.title, "Fletching knife");
  assert.equal(grind.who, "JarSlurpie");
  assert.equal(grind.icon, "/img/itemdb/31043.png");
  assert.ok(grind.facts.includes("from Vale offerings"));
  assert.ok(grind.facts.includes("2,006 kc for a 1 in 333"));
  assert.ok(grind.facts.includes("6x the rate"));
  assert.ok(grind.facts.includes("Group ironman"));

  const moment = entryDetail("moments", { item: "Twisted bow", player: "Baked Kont", item_id: 20997, value: 1_500_000_000, mega: true, first: true, source: "Chambers of Xeric" });
  assert.deepEqual(moment.facts.slice(0, 3), ["from Chambers of Xeric", "1.50B GP", "Mega rare"]);
  assert.ok(moment.facts.includes("first ever"));

  const boss = entryDetail("top_npcs", { npc_id: 900006, name: "Fractured Archive", loot: 28_205_134_273, kills: 1985, drops: 5351, receivers: 2 });
  assert.equal(boss.icon, "/img/npcdb/900006.png");
  assert.deepEqual(boss.facts, ["28.21B GP", "1,985 kills", "5,351 drops", "2 members"]);

  assert.deepEqual(entryDetail("members", { name: "Lazy Turtlez", loot: 8_855_944_129, share: 0.084 }).facts, ["8.86B GP", "8.4% of the clan"]);
  assert.ok(entryDetail("pets", { pet: "Beef", count: 16, first: "Butadine" }).facts.includes("x16 in the clan"));
  assert.deepEqual(entryDetail("clan_log", { item: "Ring of coins", player: "Kodai Callum", one_in: 13616 }).facts, ["1 in 13,616"]);
});
