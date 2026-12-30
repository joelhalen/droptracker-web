import assert from "node:assert/strict";
import { test } from "node:test";
import { bannerCrop } from "../lib/event-banner";
import { emojiToText, splitEmoji } from "../lib/emoji-text";

test("a banner is the middle 5:2 of any picture", () => {
  assert.deepEqual(bannerCrop(800, 320), { x: 0, y: 0, width: 800, height: 320 });
  assert.deepEqual(bannerCrop(1000, 1000), { x: 0, y: 300, width: 1000, height: 400 });
  assert.deepEqual(bannerCrop(3000, 320), { x: 1100, y: 0, width: 800, height: 320 });
});

test("server emojis are found in a description, other text is left alone", () => {
  const text = "Win <:zulrah:444444444444444444>! a<b <:x> <a:dance:555555555555555555>";
  assert.deepEqual(splitEmoji(text), [
    "Win ",
    { name: "zulrah", id: "444444444444444444", animated: false },
    "! a<b <:x> ",
    { name: "dance", id: "555555555555555555", animated: true },
  ]);
  assert.equal(emojiToText(text), "Win :zulrah:! a<b <:x> :dance:");
});
