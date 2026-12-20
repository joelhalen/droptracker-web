/**
 * Board-game designer drag-and-drop placement (lib/board-assign): drops,
 * swaps, unpins, the forgiving nearest-tile hit test and the palette filter.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { EventTask } from "@droptracker/api-types";
import {
  applyDrop,
  bingoClear,
  bingoDrop,
  holdAction,
  nearestTile,
  paletteTasks,
  payloadId,
  placements,
  rampTiers,
  risingTier,
  unpinTask,
  unpinTile,
} from "@/lib/board-assign";

type Tile = {
  x: number;
  y: number;
  label: string;
  taskId: number | null;
  difficulty: "air" | "water" | "earth" | "fire" | null;
  jumpTo: number | null;
};

const tile = (over: Partial<Tile> = {}): Tile => ({
  x: 0,
  y: 0,
  label: "",
  taskId: null,
  difficulty: "air",
  jumpTo: null,
  ...over,
});

test("dropping a task pins it and clears the tier", () => {
  const tiles = [tile(), tile({ difficulty: "fire" })];
  const next = applyDrop(tiles, { kind: "task", taskId: 7 }, 1);
  assert.ok(next);
  assert.deepEqual([next[1]!.taskId, next[1]!.difficulty], [7, null]);
  assert.equal(next[0], tiles[0], "other tiles are untouched");
  assert.equal(tiles[1]!.taskId, null, "input is not mutated");
});

test("dropping a tier clears any pin", () => {
  const tiles = [tile({ taskId: 3, difficulty: null })];
  const next = applyDrop(tiles, { kind: "tier", difficulty: "earth" }, 0);
  assert.deepEqual([next![0]!.taskId, next![0]!.difficulty], [null, "earth"]);
});

test("a task may be pinned on several tiles", () => {
  const tiles = [tile({ taskId: 7, difficulty: null }), tile()];
  const next = applyDrop(tiles, { kind: "task", taskId: 7 }, 1);
  assert.deepEqual(
    next!.map((t) => t.taskId),
    [7, 7],
  );
});

test("no-op drops return null", () => {
  const tiles = [tile({ taskId: 7, difficulty: null }), tile({ difficulty: "fire" })];
  assert.equal(applyDrop(tiles, { kind: "task", taskId: 7 }, 0), null, "same task");
  assert.equal(applyDrop(tiles, { kind: "tier", difficulty: "fire" }, 1), null, "same tier");
  assert.equal(applyDrop(tiles, { kind: "task", taskId: 7 }, 5), null, "bad index");
  assert.equal(applyDrop(tiles, { kind: "tile", idx: 0 }, 0), null, "onto itself");
});

test("tile onto tile swaps bindings only", () => {
  const tiles = [
    tile({ x: 0.1, label: "A", taskId: 7, difficulty: null, jumpTo: 5 }),
    tile({ x: 0.9, label: "B", difficulty: "water" }),
  ];
  const next = applyDrop(tiles, { kind: "tile", idx: 0 }, 1)!;
  assert.deepEqual(
    next.map((t) => [t.taskId, t.difficulty]),
    [
      [null, "water"],
      [7, null],
    ],
  );
  assert.deepEqual(
    next.map((t) => [t.x, t.label, t.jumpTo]),
    [
      [0.1, "A", 5],
      [0.9, "B", null],
    ],
    "position, label and links stay with their tile",
  );
});

test("swapping two identical bindings is a no-op", () => {
  const tiles = [tile({ difficulty: "fire" }), tile({ difficulty: "fire" })];
  assert.equal(applyDrop(tiles, { kind: "tile", idx: 0 }, 1), null);
});

test("unpin falls back to the given tier; unpinned tiles are left alone", () => {
  const tiles = [tile({ taskId: 7, difficulty: null }), tile({ difficulty: "air" })];
  const next = unpinTile(tiles, 0, "water")!;
  assert.deepEqual([next[0]!.taskId, next[0]!.difficulty], [null, "water"]);
  assert.equal(unpinTile(tiles, 1, "water"), null);
  assert.equal(unpinTile(tiles, 9, "water"), null);
});

test("unpinTask takes a task off every tile it sits on", () => {
  const tiles = [
    tile({ taskId: 7, difficulty: null }),
    tile({ difficulty: "air" }),
    tile({ taskId: 7, difficulty: null, label: "keep" }),
  ];
  const next = unpinTask(tiles, 7, (i) => (i === 0 ? "water" : "fire"))!;
  assert.deepEqual(
    next.map((t) => [t.taskId, t.difficulty]),
    [[null, "water"], [null, "air"], [null, "fire"]],
  );
  assert.equal(next[2]!.label, "keep");
  assert.equal(unpinTask(tiles, 8, () => "air"), null);
});

test("holdAction: parking from the list or a tile, restoring a parked task", () => {
  const tiles = [tile({ taskId: 7, difficulty: null }), tile({ difficulty: "air" })];
  const parked = (id: number) => id === 9;
  assert.deepEqual(holdAction({ kind: "task", taskId: 7 }, "hold", tiles, parked), {
    kind: "park",
    taskId: 7,
  });
  assert.deepEqual(holdAction({ kind: "tile", idx: 0 }, "hold", tiles, parked), {
    kind: "park",
    taskId: 7,
  });
  // A tier, a tile with no pin, or an already-parked task: nothing to park.
  assert.equal(holdAction({ kind: "tier", difficulty: "air" }, "hold", tiles, parked), null);
  assert.equal(holdAction({ kind: "tile", idx: 1 }, "hold", tiles, parked), null);
  assert.equal(holdAction({ kind: "task", taskId: 9 }, "hold", tiles, parked), null);
  // A parked task dragged back to the list or onto a tile is in play again.
  assert.deepEqual(holdAction({ kind: "task", taskId: 9 }, "palette", tiles, parked), {
    kind: "restore",
    taskId: 9,
  });
  assert.deepEqual(holdAction({ kind: "task", taskId: 9 }, "tile", tiles, parked), {
    kind: "restore",
    taskId: 9,
  });
  assert.equal(holdAction({ kind: "task", taskId: 7 }, "palette", tiles, parked), null);
  assert.equal(holdAction({ kind: "tile", idx: 0 }, "tile", tiles, parked), null);
});

test("nearestTile picks the closest centre within the pixel radius", () => {
  const tiles = [
    { x: 0.1, y: 0.1 },
    { x: 0.5, y: 0.5 },
    { x: 0.52, y: 0.5 },
  ];
  // 1000×500 board: x=0.515 is 15px from tile 1 and 5px from tile 2 — both
  // are in range, the closer one wins.
  assert.equal(nearestTile({ x: 0.515, y: 0.5 }, tiles, 1000, 500, 24), 2);
  assert.equal(nearestTile({ x: 0.11, y: 0.1 }, tiles, 1000, 500, 24), 0);
  assert.equal(nearestTile({ x: 0.3, y: 0.3 }, tiles, 1000, 500, 24), null, "too far");
  // Distance is measured in pixels, so the y axis scales by the height.
  assert.equal(nearestTile({ x: 0.1, y: 0.14 }, tiles, 1000, 500, 24), 0, "20px down");
  assert.equal(nearestTile({ x: 0.1, y: 0.16 }, tiles, 1000, 500, 24), null, "30px down");
  assert.equal(nearestTile({ x: 0.1, y: 0.1 }, tiles, 0, 0, 24), null, "unmeasured board");
});

test("palette excludes board instances and managed tasks", () => {
  const task = (id: number, extra: Partial<EventTask> = {}) =>
    ({ id, type: "custom", label: `T${id}`, points: 0, ...extra }) as EventTask;
  const out = paletteTasks([
    task(1),
    task(2, { managed: true }),
    task(3, { config: JSON.stringify({ board_instance: true, source_task_id: 1 }) }),
  ]);
  assert.deepEqual(
    out.map((t) => t.id),
    [1],
  );
});

test("placements maps tasks to their tiles; payload ids are distinct", () => {
  const map = placements([tile({ taskId: 7 }), tile(), tile({ taskId: 7 }), tile({ taskId: 2 })]);
  assert.deepEqual(
    [...map.entries()],
    [
      [7, [0, 2]],
      [2, [3]],
    ],
  );
  assert.deepEqual(
    [
      payloadId({ kind: "task", taskId: 1 }),
      payloadId({ kind: "tier", difficulty: "air" }),
      payloadId({ kind: "tile", idx: 1 }),
    ],
    ["task:1", "tier:air", "tile:1"],
  );
});

// --- Bingo cells ---------------------------------------------------------------

type Cell = {
  label: string;
  taskId: number | null;
  library: { id: number } | null;
  points: number | null;
  newTask: { label: string } | null;
};
const FREE: Cell = { label: "", taskId: null, library: null, points: null, newTask: null };
const cell = (over: Partial<Cell> = {}): Cell => ({ ...FREE, ...over });

test("bingo: dropping a task binds it, clearing library/custom picks but keeping the label", () => {
  const cells = [cell({ label: "Big one", library: { id: 4 }, points: 9 })];
  const next = bingoDrop(cells, { kind: "task", taskId: 7 }, 0)!;
  assert.deepEqual(next[0], {
    label: "Big one",
    taskId: 7,
    library: null,
    points: null,
    newTask: null,
  });
  assert.equal(bingoDrop(next, { kind: "task", taskId: 7 }, 0), null, "same task again");
});

test("bingo: cell onto cell swaps whole cells; tiers are ignored", () => {
  const a = cell({ label: "A", taskId: 1 });
  const b = cell({ newTask: { label: "custom" } });
  const next = bingoDrop([a, b, cell()], { kind: "tile", idx: 0 }, 1)!;
  assert.deepEqual(next, [b, a, cell()]);
  assert.equal(bingoDrop([a, b], { kind: "tile", idx: 0 }, 0), null, "onto itself");
  assert.equal(bingoDrop([cell(), cell()], { kind: "tile", idx: 0 }, 1), null, "two free cells");
  assert.equal(bingoDrop([a], { kind: "tier", difficulty: "air" }, 0), null);
});

test("bingo: clearing resets to a free cell; free cells are left alone", () => {
  const next = bingoClear([cell({ label: "x", taskId: 3 }), cell()], 0, FREE)!;
  assert.deepEqual(next[0], FREE);
  assert.equal(bingoClear([cell()], 0, FREE), null);
  assert.notEqual(
    bingoClear([cell({ label: "Free space" })], 0, FREE),
    null,
    "a labelled free cell clears",
  );
});

test("rampTiers climbs easy to elite along the track, leaving pins and rest tiles", () => {
  const tiles = Array.from({ length: 8 }, (_, i) =>
    i === 2 ? tile({ taskId: 5, difficulty: null }) : i === 5 ? tile({ difficulty: null }) : tile({ difficulty: "fire" }),
  );
  const next = rampTiers(tiles)!;
  assert.deepEqual(
    next.map((t) => (t.taskId != null ? `#${t.taskId}` : t.difficulty)),
    ["air", "air", "#5", "water", "earth", null, "fire", "fire"],
  );
  assert.equal(rampTiers(next), null);
});

test("risingTier splits the track into four even bands", () => {
  const tiers = Array.from({ length: 100 }, (_, i) => risingTier(i, 100));
  assert.deepEqual(
    ["air", "water", "earth", "fire"].map((d) => tiers.filter((x) => x === d).length),
    [25, 25, 25, 25],
  );
  assert.equal(risingTier(0, 1), "air");
});
