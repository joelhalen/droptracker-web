import { test } from "node:test";
import assert from "node:assert/strict";
import type { GroupWrapped } from "../lib/wrapped";
import {
  addCustomPage,
  applyDesign,
  effectiveOrder,
  emptyDesign,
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
