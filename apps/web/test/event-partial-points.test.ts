// Projected partial points on standings rows (web169a, suggestion #261).
import { test } from "node:test";
import assert from "node:assert/strict";
import { partialPoints } from "@/lib/events";

test("no projection, nothing to show", () => {
  assert.equal(partialPoints({ score: 20 }), null);
  assert.equal(partialPoints({ score: 20, score_banked: 20, partial_projected: 0 }), null);
});

test("folded: score already includes it, tooltip only", () => {
  const p = partialPoints({ score: 26, score_banked: 20, partial_projected: 6 });
  assert.ok(p);
  assert.equal(p.separate, false);
  assert.equal(p.projected, 6);
  assert.match(p.title, /^Includes 6 partial points/);
});

test("separate: banked score, +N beside it", () => {
  const p = partialPoints({ score: 20, score_banked: 20, partial_projected: 6 });
  assert.ok(p);
  assert.equal(p.separate, true);
  assert.match(p.title, /^\+6 partial points/);
});
