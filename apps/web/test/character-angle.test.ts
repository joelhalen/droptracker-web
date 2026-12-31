/** lib/character-angle.ts: turning the character in the 3D pop-up. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { ANGLED, dragged, frameAnyAngle, FRONT, nudged } from "../lib/character-angle";

test("the character follows the pointer", () => {
  const right = dragged(FRONT, 50, 0);
  assert.ok(right.yaw > 0);
  assert.equal(right.pitch, 0);
  assert.ok(dragged(FRONT, 0, 50).pitch > 0);
  const back = dragged(dragged(ANGLED, 30, 0), -30, 0);
  assert.ok(Math.abs(back.yaw - ANGLED.yaw) < 1e-9);
});

test("they turn all the way round, but never tip over", () => {
  assert.ok(dragged(FRONT, 5000, 0).yaw > Math.PI * 2);
  assert.equal(dragged(FRONT, 0, 5000).pitch, Math.PI / 2);
  assert.equal(dragged(FRONT, 0, -5000).pitch, -Math.PI / 2);
});

test("arrow keys turn like a drag the same way, other keys do nothing", () => {
  assert.ok(nudged(FRONT, "ArrowRight")!.yaw > 0);
  assert.ok(nudged(FRONT, "ArrowLeft")!.yaw < 0);
  assert.ok(nudged(FRONT, "ArrowDown")!.pitch > 0);
  assert.ok(nudged(FRONT, "ArrowUp")!.pitch < 0);
  assert.equal(nudged(FRONT, "Tab"), null);
});

test("a character fits the frame both ways, whatever they hold and its shape", () => {
  for (const reach of [0.85, 1.6, 4, 12]) {
    for (const aspect of [0.6, 1, 1.8]) {
      const { distance, fov } = frameAnyAngle(reach, aspect);
      const half = (fov * Math.PI) / 360;
      const needed = Math.asin(reach / distance);
      assert.ok(half >= needed, `height, reach ${reach}, aspect ${aspect}`);
      assert.ok(Math.atan(Math.tan(half) * aspect) >= needed, `width, reach ${reach}, aspect ${aspect}`);
    }
  }
});
