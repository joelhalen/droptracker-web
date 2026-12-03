import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isLargeField,
  rankTeamsOnTask,
  taskStanding,
  teamNoun,
  topWithPinned,
} from "../lib/event-scale";

const ranked = Array.from({ length: 30 }, (_, i) => ({ id: 100 + i }));

test("a large field starts past the threshold", () => {
  assert.equal(isLargeField(12), false);
  assert.equal(isLargeField(13), true);
});

test("a solo event names its teams players", () => {
  assert.equal(teamNoun(true).many, "players");
  assert.equal(teamNoun(false).One, "Team");
});

test("top-N keeps real ranks and pins the viewer below the cut", () => {
  const out = topWithPinned(ranked, 3, 120);
  assert.deepEqual(
    out.map((r) => [r.item.id, r.rank, r.pinned]),
    [
      [100, 1, false],
      [101, 2, false],
      [102, 3, false],
      [120, 21, true],
    ],
  );
});

test("a viewer already in the top-N is not repeated", () => {
  assert.equal(topWithPinned(ranked, 3, 101).length, 3);
  assert.equal(topWithPinned(ranked, 3, 999).length, 3);
  assert.equal(topWithPinned(ranked, 3, null).length, 3);
});

test("completed beats partial, more laps beat fewer, zero progress drops out", () => {
  assert.ok(taskStanding({ completed: true }) > taskStanding({ progress: 9, target: 10 }));
  assert.ok(
    taskStanding({ completed: true, completions: 3 }) >
      taskStanding({ completed: true, completions: 1 }),
  );
  assert.ok(
    taskStanding({ progress: 0, completions: 2, target: 5 }) >
      taskStanding({ progress: 4, target: 5 }),
  );
  assert.equal(taskStanding({ progress: 0 }), 0);
  assert.equal(taskStanding(undefined), 0);
});

test("teams rank on a task by share of target, ties keep input order", () => {
  const cells: Record<number, { progress: number; target: number; completed?: boolean }> = {
    1: { progress: 2, target: 10 },
    2: { progress: 0, target: 10 },
    3: { progress: 10, target: 10, completed: true },
    4: { progress: 2, target: 10 },
    5: { progress: 7, target: 10 },
  };
  const teams = [1, 2, 3, 4, 5].map((id) => ({ id }));
  assert.deepEqual(
    rankTeamsOnTask(teams, (id) => cells[id]).map((t) => t.id),
    [3, 5, 1, 4],
  );
});
