import assert from "node:assert/strict";
import { test } from "node:test";
import { AnnouncementInputSchema } from "@droptracker/api-types";
import {
  CARD_COLORS,
  CARD_ICONS,
  DEFAULT_CARD_COLOR,
  MAX_ICON_ITEM_ID,
  cardColor,
} from "../lib/announcement-style";

test("the default is the plugin's own blue", () => {
  assert.equal(DEFAULT_CARD_COLOR, "#3d9be9");
  assert.equal(cardColor(DEFAULT_CARD_COLOR).standard.kind, "STARTED");
  // Half-typed hex previews as the default rather than breaking.
  assert.equal(cardColor("#12").accent, DEFAULT_CARD_COLOR);
});

test("standard colours are drawn as they are", () => {
  for (const c of CARD_COLORS) {
    assert.deepEqual(cardColor(c.hex.toUpperCase()), {
      standard: c,
      accent: c.hex,
      custom: false,
    });
  }
});

// The same examples as tests/unit/test_clan_announcements.py in the backend.
test("custom colours match what the backend sends", () => {
  for (const [chosen, accent, kind] of [
    ["#FF0000", "#ff0000", "BLACKOUT"],
    ["#ff69b4", "#ff69b4", "BLACKOUT"],
    ["#ffffff", "#ffffff", "ENDED"],
    ["#000000", "#808080", "PROGRESS"],
    ["#00008b", "#8080c5", "LEAD"],
    ["#006400", "#4d934d", "COMPLETE"],
  ] as const) {
    const got = cardColor(chosen);
    assert.deepEqual([got.accent, got.standard.kind, got.custom], [accent, kind, true], chosen);
  }
});

test("icons are plain item ids the backend accepts", () => {
  assert.equal(new Set(CARD_ICONS.map((i) => i.id)).size, CARD_ICONS.length);
  for (const i of CARD_ICONS) assert.ok(i.id > 0 && i.id < MAX_ICON_ITEM_ID, i.name);
});

test("the input schema keeps the card style and refuses anything but a hex and an id", () => {
  const base = { scope_type: "group", group_id: 5, title: "T", body_md: "" };
  const parsed = AnnouncementInputSchema.parse({
    ...base,
    in_game_color: "#ff0000",
    in_game_icon_item_id: 1050,
  });
  assert.equal(parsed.in_game_color, "#ff0000");
  assert.equal(parsed.in_game_icon_item_id, 1050);
  for (const bad of [
    { in_game_color: "red" },
    { in_game_icon_item_id: 0 },
    { in_game_icon_item_id: "https://example.com/x.png" },
  ]) {
    assert.equal(AnnouncementInputSchema.safeParse({ ...base, ...bad }).success, false);
  }
});
