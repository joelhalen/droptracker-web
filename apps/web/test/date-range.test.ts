import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addMonths,
  dayForKey,
  dayOf,
  isBackToFront,
  localToday,
  pickDays,
  pickFirstDay,
  pickLastDay,
} from "../lib/date-range";

// Clocks go forward in New York on 14 March 2027 and back on 7 November.
process.env.TZ = "America/New_York";

const unset = { startsAt: "", endsAt: "" };
const evening = { startsAt: "2027-02-10T18:30", endsAt: "2027-02-12T21:15" };

test("a drag keeps the times and works in either direction", () => {
  const picked = { startsAt: "2027-02-16T18:30", endsAt: "2027-02-18T21:15" };
  assert.deepEqual(pickDays(evening, "2027-02-16", "2027-02-18"), picked);
  assert.deepEqual(pickDays(evening, "2027-02-18", "2027-02-16"), picked);
});

test("days without times count in full; a time already set is not replaced", () => {
  assert.deepEqual(pickDays(unset, "2027-02-16", "2027-02-18"), {
    startsAt: "2027-02-16T00:00",
    endsAt: "2027-02-18T23:59",
  });
  assert.deepEqual(pickDays({ ...unset, startsAt: "2027-02-10T18:30" }, "2027-02-16", "2027-02-16"), {
    startsAt: "2027-02-16T18:30",
    endsAt: "2027-02-16T23:59",
  });
});

test("clock times hold across both clock changes and a month end", () => {
  const spring = pickDays(evening, "2027-02-28", "2027-03-15");
  assert.deepEqual(spring, { startsAt: "2027-02-28T18:30", endsAt: "2027-03-15T21:15" });
  assert.equal(new Date(spring.startsAt).getTimezoneOffset(), 300);
  assert.equal(new Date(spring.endsAt).getTimezoneOffset(), 240);
  // Four days that hold 97 hours: the end still falls on the fourth.
  assert.deepEqual(pickFirstDay({ startsAt: "2027-10-01T00:00", endsAt: "2027-10-04T00:00" }, "2027-11-05"), {
    startsAt: "2027-11-05T00:00",
    endsAt: "2027-11-08T00:00",
  });
});

test("a first day keeps an end that still follows it, and moves one that does not", () => {
  assert.deepEqual(pickFirstDay(evening, "2027-02-11"), {
    startsAt: "2027-02-11T18:30",
    endsAt: evening.endsAt,
  });
  assert.deepEqual(pickFirstDay(evening, "2027-02-27"), {
    startsAt: "2027-02-27T18:30",
    endsAt: "2027-03-01T21:15",
  });
  assert.deepEqual(pickFirstDay(unset, "2027-02-27"), { startsAt: "2027-02-27T00:00", endsAt: "" });
});

test("a last day never touches the start", () => {
  assert.deepEqual(pickLastDay(evening, "2027-03-01"), {
    startsAt: evening.startsAt,
    endsAt: "2027-03-01T21:15",
  });
});

test("one day with the end time before the start time is flagged, not rewritten", () => {
  const day = pickDays({ startsAt: "2027-02-10T18:00", endsAt: "2027-02-12T12:00" }, "2027-02-16", "2027-02-16");
  assert.deepEqual(day, { startsAt: "2027-02-16T18:00", endsAt: "2027-02-16T12:00" });
  assert.equal(isBackToFront(day), true);
  assert.equal(isBackToFront(evening), false);
  assert.equal(isBackToFront({ ...unset, startsAt: "2027-02-16T18:00" }), false);
});

test("half-typed years are not days", () => {
  assert.equal(dayOf(""), null);
  assert.equal(dayOf("0002-02-16T18:00"), null);
  assert.equal(dayOf("2027-02-16T18:00"), "2027-02-16");
});

test("month steps stop at the end of a shorter month", () => {
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2028-02-29", -12), "2027-02-28");
  assert.equal(addMonths("2026-12-15", 1), "2027-01-15");
});

test("keys move the focused day through a Monday-first week", () => {
  // 18 February 2027 is a Thursday.
  const moves: [string, boolean, string | null][] = [
    ["ArrowLeft", false, "2027-02-17"],
    ["ArrowDown", false, "2027-02-25"],
    ["Home", false, "2027-02-15"],
    ["End", false, "2027-02-21"],
    ["PageDown", false, "2027-03-18"],
    ["PageUp", true, "2026-02-18"],
    ["a", false, null],
  ];
  for (const [key, shift, to] of moves) assert.equal(dayForKey("2027-02-18", key, shift), to, key);
  assert.equal(dayForKey("2027-02-28", "ArrowRight", false), "2027-03-01");
});

test("today is the reader's day, not the UTC one", () => {
  assert.equal(localToday(new Date("2027-02-16T23:30")), "2027-02-16");
});
