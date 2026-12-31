import { test } from "node:test";
import assert from "node:assert/strict";
import type { EventTask, EventTaskDifficulty } from "@droptracker/api-types";
import {
  DEFAULT_FILL,
  batchPicks,
  fillBoard,
  fillNeeds,
  fillableTasks,
  handPinned,
  libraryPicks,
  shareOut,
  type FillOptions,
} from "@/lib/board-fill";

type Tile = { taskId: number | null; difficulty: EventTaskDifficulty | null; jumpTo: number | null };
const tile = (over: Partial<Tile> = {}): Tile => ({ taskId: null, difficulty: "air", jumpTo: null, ...over });
const board = (n: number) => Array.from({ length: n }, () => tile());
const task = (id: number, difficulty: EventTaskDifficulty | null, over: Partial<EventTask> = {}) =>
  ({ id, type: "item_collection", label: `Task ${id}`, points: 0, difficulty, ...over }) as EventTask;
const opts = (over: Partial<FillOptions>): FillOptions => ({ ...DEFAULT_FILL, ...over });
/** Deterministic LCG. */
const rng = (seed = 1) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const tierCount = (tiles: Tile[]) =>
  (["air", "water", "earth", "fire"] as const).map((d) => tiles.filter((t) => t.difficulty === d).length);

test("shareOut always adds up and follows the weights", () => {
  assert.deepEqual(shareOut(10, { air: 4, water: 3, earth: 2, fire: 1 }), { air: 4, water: 3, earth: 2, fire: 1 });
  const s = shareOut(7, { air: 1, water: 1, earth: 1, fire: 0 });
  assert.equal(s.air + s.water + s.earth, 7);
  assert.equal(s.fire, 0);
  assert.deepEqual(shareOut(8, { air: 0, water: 0, earth: 0, fire: 0 }), { air: 2, water: 2, earth: 2, fire: 2 });
});

test("alternating and rising set the tier of every tile", () => {
  const start = Array.from({ length: 8 }, () => tile({ difficulty: "fire" }));
  assert.deepEqual(
    fillBoard(start, [], opts({ pattern: "alternating" })).tiles!.map((t) => t.difficulty),
    ["air", "water", "earth", "fire", "air", "water", "earth", "fire"],
  );
  assert.deepEqual(
    fillBoard(start, [], opts({ pattern: "rising" })).tiles!.map((t) => t.difficulty),
    ["air", "air", "water", "water", "earth", "earth", "fire", "fire"],
  );
});

test("random and mix deal exact tier counts in shuffled order", () => {
  const even = fillBoard(board(40), [], opts({ pattern: "random" }), undefined, rng()).tiles!;
  assert.deepEqual(tierCount(even), [10, 10, 10, 10]);
  assert.notDeepEqual(even.slice(0, 10).map((t) => t.difficulty), Array(10).fill("air"));
  const mix = fillBoard(board(10), [], opts({ pattern: "mix" }), undefined, rng()).tiles!;
  assert.deepEqual(tierCount(mix), [4, 3, 2, 1]);
});

test("hand-pinned and rest tiles are kept by default, and links always are", () => {
  const tiles = [tile({ taskId: 9, difficulty: null }), tile({ difficulty: null }), tile({ jumpTo: 1 })];
  const next = fillBoard(tiles, [task(9, "air")], opts({ pattern: "alternating" })).tiles!;
  assert.deepEqual(next, [tiles[0], tiles[1], tile({ jumpTo: 1, difficulty: "earth" })]);
  const all = fillBoard(tiles, [], opts({ pattern: "alternating", keepPinned: false, keepRest: false })).tiles!;
  assert.deepEqual(all.map((t) => t.difficulty), ["air", "water", "earth"]);
  assert.equal(all[0]!.taskId, null);
});

test("pinning takes each task from the tile's own tier, once before any repeat", () => {
  const tasks = [task(1, "air"), task(2, "air"), task(3, "water"), task(4, "earth"), task(5, "fire")];
  const byId = new Map(tasks.map((t) => [t.id, t.difficulty]));
  const { tiles, dealt } = fillBoard(board(12), tasks, opts({ content: "random" }), undefined, rng());
  tiles!.forEach((t, i) => {
    assert.equal(t.difficulty, null);
    assert.equal(byId.get(t.taskId!), ["air", "water", "earth", "fire"][i % 4]);
  });
  assert.notEqual(tiles![0]!.taskId, tiles![4]!.taskId);
  assert.notEqual(tiles![4]!.taskId, tiles![8]!.taskId, "no back-to-back repeat across a reshuffle");
  assert.equal(dealt.size, 12);
});

test("list order deals tasks as listed", () => {
  const tasks = [task(1, "air"), task(2, "water"), task(3, "air")];
  const next = fillBoard(board(5), tasks, opts({ content: "list" })).tiles!;
  assert.deepEqual(next.map((t) => t.taskId ?? t.difficulty), [1, 2, "earth", "fire", 3]);
});

test("fully random pins ignore tiers, untiered tasks included", () => {
  const tasks = [task(1, "air"), task(2, null), task(3, "fire")];
  const next = fillBoard(board(3), tasks, opts({ pattern: "random", content: "random" }), undefined, rng()).tiles!;
  assert.deepEqual(next.map((t) => t.taskId).sort(), [1, 2, 3]);
});

test("a second fill re-deals its own pins but not hand-placed ones", () => {
  const tasks = Array.from({ length: 30 }, (_, i) => task(i + 1, "air"));
  const tiles = [tile({ taskId: 30, difficulty: null }), ...board(9)];
  const o = opts({ pattern: "random", content: "random" });
  const first = fillBoard(tiles, tasks, o, undefined, rng(1));
  assert.equal(handPinned(first.tiles!, first.dealt), 1);
  assert.equal(fillBoard(first.tiles!, tasks, o).tiles, null, "without the record every pin is protected");
  const second = fillBoard(first.tiles!, tasks, o, first.dealt, rng(99));
  assert.equal(second.tiles![0]!.taskId, 30);
  assert.notDeepEqual(second.tiles, first.tiles);
  assert.ok(second.tiles!.slice(1).every((t) => t.taskId !== 30), "a held task is not dealt while others are unused");
});

test("keep pattern pins from each tile's current tier and leaves untiered pins alone", () => {
  const tasks = [task(1, "fire"), task(2, null), task(3, "water")];
  const tiles = [tile({ difficulty: "water" }), tile({ taskId: 2, difficulty: null }), tile({ taskId: 1, difficulty: null })];
  const next = fillBoard(tiles, tasks, opts({ pattern: "keep", content: "list", keepPinned: false })).tiles!;
  assert.deepEqual(next.map((t) => t.taskId), [3, 2, 1]);
});

test("needs report the shortage per tier and what to fetch for it", () => {
  const tasks = [task(1, "air"), task(2, "air"), task(3, "water")];
  const o = opts({ content: "random" });
  const needs = fillNeeds(board(8), tasks, o);
  assert.deepEqual(needs.map((n) => [n.bucket, n.tiles, n.tasks, n.short]), [
    ["air", 2, 2, 0],
    ["water", 2, 1, 1],
    ["earth", 2, 0, 2],
    ["fire", 2, 0, 2],
  ]);
  assert.deepEqual(libraryPicks(needs), [
    { difficulty: "water", count: 1 },
    { difficulty: "earth", count: 2 },
    { difficulty: "fire", count: 2 },
  ]);
  assert.ok(fillNeeds(board(8), tasks, opts({})).every((n) => n.short === 0), "rolling tiles are never short");
  const any = fillNeeds(board(7), tasks, opts({ pattern: "random", content: "random" }));
  assert.deepEqual(any, [{ bucket: "any", tiles: 7, tasks: 3, short: 4 }]);
  assert.equal(libraryPicks(any).reduce((n, p) => n + p.count, 0), 4);
});

test("batchPicks respects the request cap", () => {
  const batches = batchPicks([{ difficulty: "air", count: 130 }, { difficulty: "fire", count: 80 }], 100);
  assert.deepEqual(batches.map((b) => b.reduce((n, p) => n + p.count, 0)), [100, 100, 10]);
});

test("set-aside, managed, per-team and untracked tasks are never dealt", () => {
  const tasks = [
    task(1, "air"),
    task(2, "air", { set_aside: true }),
    task(3, "air", { type: "custom" }),
    task(4, "air", { config: JSON.stringify({ board_instance: true }) }),
  ];
  assert.deepEqual(fillableTasks(tasks).map((t) => t.id), [1]);
});
