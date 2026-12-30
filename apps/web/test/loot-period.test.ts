import assert from "node:assert/strict";
import { test } from "node:test";
import { PlayerLootTrackerSchema } from "@droptracker/api-types";
import {
  addDays,
  isLootDay,
  lootPeriodQuery,
  lootToday,
  monthGrid,
  parseLootPeriod,
  partitionOf,
  pickLootDay,
  shiftPartition,
} from "../lib/loot-period";
import { mockPlayerLoot } from "../lib/mock-data";

const parse = (qs: string) => parseLootPeriod(new URLSearchParams(qs));

test("every period survives the trip through the query string", () => {
  for (const period of [202612, "all" as const, { start: "2026-12-05", end: "2026-12-18" }]) {
    assert.deepEqual(parse(lootPeriodQuery(period)), { period });
  }
  assert.deepEqual(parse(""), {});
});

test("unusable periods are refused", () => {
  for (const qs of [
    "partition=lifetime",
    "partition=2026",
    "start=2026-12-05",
    "end=2026-12-05",
    "start=2026-12-18&end=2026-12-05",
    "start=2026-02-30&end=2026-03-01",
    "start=2026-12-05&end=x%26partition=all",
  ]) {
    assert.equal(parse(qs), null, qs);
  }
});

test("a day must exist", () => {
  assert.ok(isLootDay("2024-02-29"));
  assert.ok(!isLootDay("2026-02-29"));
  assert.ok(!isLootDay("2026-13-01"));
});

test("month and day steps roll over years", () => {
  assert.equal(shiftPartition(202612, 1), 202701);
  assert.equal(shiftPartition(202601, -1), 202512);
  assert.equal(shiftPartition(202606, 1), 202607);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(partitionOf("2026-12-05"), 202612);
});

test("today is the UTC day", () => {
  assert.equal(lootToday(Date.UTC(2026, 11, 31, 23, 59)), "2026-12-31");
});

test("the month grid is Monday-first and holds every day once", () => {
  // 1 December 2026 is a Tuesday; 1 February 2027 is a Monday.
  const december = monthGrid(202612);
  assert.deepEqual(december.slice(0, 2), [null, "2026-12-01"]);
  assert.equal(december.at(-1), "2026-12-31");
  assert.equal(monthGrid(202702)[0], "2027-02-01");
  assert.equal(monthGrid(202402).filter(Boolean).length, 29);
});

test("two clicks make a range in either order, a third starts over", () => {
  const first = pickLootDay(null, "2026-12-10");
  assert.deepEqual(first, { start: "2026-12-10", end: null });
  assert.deepEqual(pickLootDay(first, "2026-12-18"), { start: "2026-12-10", end: "2026-12-18" });
  assert.deepEqual(pickLootDay(first, "2026-12-02"), { start: "2026-12-02", end: "2026-12-10" });
  const oneDay = pickLootDay(first, "2026-12-10");
  assert.deepEqual(oneDay, { start: "2026-12-10", end: "2026-12-10" });
  assert.deepEqual(pickLootDay(oneDay, "2026-12-20"), { start: "2026-12-20", end: null });
});

test("a range payload keeps its dates through the schema", () => {
  const range = { start: "2026-11-20", end: "2026-12-03" };
  const parsed = PlayerLootTrackerSchema.parse(mockPlayerLoot(42, range));
  assert.equal(parsed.start, range.start);
  assert.equal(parsed.end, range.end);
  assert.equal(parsed.partition, 202612);
});
