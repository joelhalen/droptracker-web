import assert from "node:assert/strict";
import { test } from "node:test";
import { MIN_CARD_HEIGHT, placeHoverCard } from "../lib/hover-card-placement";

const VIEW = { width: 1600, height: 900 };

test("a card opened mid-screen is capped to the room below, not 80vh (bug #262)", () => {
  const p = placeHoverCard({ top: 400, bottom: 460, left: 100 }, VIEW, 384, 8, 6);
  assert.equal(p.top, 460);
  assert.equal(p.bottom, undefined);
  // 900 - 460 - 6 - 8: the card ends inside the window.
  assert.equal(p.maxHeight, 426);
  assert.ok(p.top! + 6 + p.maxHeight <= VIEW.height);
});

test("near the bottom it opens above, capped to the room above", () => {
  const p = placeHoverCard({ top: 700, bottom: 760, left: 100 }, VIEW, 384, 8, 6);
  assert.equal(p.top, undefined);
  assert.equal(p.bottom, 200);
  assert.equal(p.maxHeight, 686);
});

test("a short room below still wins when the room above is even shorter", () => {
  const p = placeHoverCard({ top: 100, bottom: 700, left: 100 }, VIEW, 384, 8, 6);
  assert.equal(p.top, 700);
  assert.equal(p.maxHeight, 186);
});

test("a tiny window never squeezes the card below the floor", () => {
  const p = placeHoverCard({ top: 40, bottom: 80, left: 0 }, { width: 400, height: 200 }, 288, 8, 6);
  assert.equal(p.maxHeight, MIN_CARD_HEIGHT);
});

test("horizontal clamp keeps the card inside the window", () => {
  const p = placeHoverCard({ top: 10, bottom: 50, left: 1500 }, VIEW, 384, 8, 6);
  assert.equal(p.left, 1600 - 384 - 8);
  assert.equal(placeHoverCard({ top: 10, bottom: 50, left: -20 }, VIEW, 384, 8, 6).left, 8);
});
