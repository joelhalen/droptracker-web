import { test } from "node:test";
import assert from "node:assert/strict";
import { captureAllowed, captureSignature } from "../lib/wrapped-capture";
import {
  WrappedSchema,
  countUp,
  dayLabel,
  formatMs,
  hourLabel,
  luckHeadline,
  monthLabel,
  prog,
  sinceLabel,
  slideMs,
  DEFAULT_SLIDE_MS,
} from "../lib/wrapped";

test("prog eases from 0 to 1 over the window and clamps", () => {
  assert.equal(prog(0, 100, 500), 0);
  assert.equal(prog(600, 100, 500), 1);
  assert.equal(prog(10_000, 100, 500), 1);
  const mid = prog(350, 100, 500);
  assert.ok(mid > 0.5 && mid < 1, "ease-out passes the midpoint early");
  assert.equal(prog(99, 100, 0), 0);
  assert.equal(prog(100, 100, 0), 1);
});

test("countUp is whole and bounded", () => {
  assert.equal(countUp(1000, 0), 0);
  assert.equal(countUp(1000, 0.5), 500);
  assert.equal(countUp(1000, 2), 1000);
});

test("labels", () => {
  assert.equal(monthLabel("2026-03"), "Mar");
  assert.equal(monthLabel("2026-03", true), "March");
  assert.equal(monthLabel("bad"), "bad");
  assert.equal(dayLabel("2026-12-25"), "December 25");
  assert.equal(dayLabel(null), "");
  assert.equal(hourLabel(0), "12 AM");
  assert.equal(hourLabel(12), "12 PM");
  assert.equal(hourLabel(20), "8 PM");
  assert.equal(sinceLabel("2026-08"), "Since August");
  assert.equal(sinceLabel(null), null);
});

test("formatMs matches OSRS kill times", () => {
  assert.equal(formatMs(74_300), "1:14.3");
  assert.equal(formatMs(60_000), "1:00");
  assert.equal(formatMs(5_400), "0:05.4");
});

test("luck headline wording follows the basis and direction", () => {
  assert.equal(luckHeadline(82.4, "players"), "Luckier than 82% of DropTracker players");
  assert.equal(luckHeadline(13, "players"), "Drier than 87% of DropTracker players");
  assert.equal(luckHeadline(70, "rates"), "Luckier than 70% of players would have been");
});

test("unknown slide kinds get the default duration", () => {
  assert.equal(slideMs("summary"), 9000);
  assert.equal(slideMs("not_a_kind"), DEFAULT_SLIDE_MS);
});

test("schema accepts a minimal payload and keeps unknown facts", () => {
  const parsed = WrappedSchema.parse({
    scope: "wrapped",
    version: 1,
    year: 2026,
    through: "2026-12-15",
    complete: false,
    subject: { id: 1, name: "Zezima" },
    slides: [{ kind: "intro" }, { kind: "summary" }],
    facts: { loot: { total: 5, drops: 2 }, future_fact: { x: 1 } },
  });
  assert.equal(parsed.subject.name, "Zezima");
  assert.deepEqual((parsed.facts as Record<string, unknown>).future_fact, { x: 1 });
});

test("no visible copy helper produces an em dash", () => {
  for (const s of [
    luckHeadline(10, "players"), luckHeadline(90, "rates"), dayLabel("2026-01-01"),
    sinceLabel("2026-09") ?? "", formatMs(1234),
  ]) {
    assert.ok(!s.includes("—"), s);
  }
});

// The same vector is asserted in disc tests/unit/test_wrapped_media.py: the
// API mints this signature and this page checks it, in two languages.
const VECTOR = "1c8b546784062dcdcfc4fcf97ee76f58b83f275f94553f8496bcda20f6ebba27";

test("capture signature matches the Python minter", () => {
  assert.equal(captureSignature("tok", 6959, 2026, 2_000_000_000), VECTOR);
});

test("capture page: token, signed URL, expiry and scope", () => {
  const now = 1_900_000_000;
  assert.equal(captureAllowed("tok", { k: "tok" }, 6959, 2026, now), true);
  assert.equal(captureAllowed("tok", { k: "nope" }, 6959, 2026, now), false);
  assert.equal(captureAllowed("", { k: "" }, 6959, 2026, now), false);
  const signed = { exp: "2000000000", sig: VECTOR };
  assert.equal(captureAllowed("tok", signed, 6959, 2026, now), true);
  // Another player's or another year's story is not covered.
  assert.equal(captureAllowed("tok", signed, 6960, 2026, now), false);
  assert.equal(captureAllowed("tok", signed, 6959, 2025, now), false);
  // Expired.
  assert.equal(captureAllowed("tok", signed, 6959, 2026, 2_000_000_001), false);
  assert.equal(captureAllowed("tok", { exp: "2000000000" }, 6959, 2026, now), false);
});
