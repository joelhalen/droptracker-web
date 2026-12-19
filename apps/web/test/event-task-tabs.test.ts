import assert from "node:assert/strict";
import { test } from "node:test";
import { EventSummarySchema, EventTaskTabsPatchSchema } from "@droptracker/api-types";
import { groupTasksByTab } from "../lib/events";

const tabs = {
  enabled: true,
  tabs: [
    { key: "easy", label: "Easy" },
    { key: "medium", label: "Medium" },
    { key: "hard", label: "Hard" },
  ],
};
const task = (id: number, tab: string | null) => ({ id, tab });

test("tasks split into the organiser's tabs, in their order, with Other last", () => {
  const out = groupTasksByTab([task(1, "hard"), task(2, "easy"), task(3, null), task(4, "easy")], tabs, "Other");
  assert.deepEqual(
    out?.map((s) => [s.key, s.label, s.tasks.map((t) => t.id)]),
    [
      ["easy", "Easy", [2, 4]],
      ["hard", "Hard", [1]],
      [null, "Other", [3]],
    ],
  );
});

test("a task in a removed tab shows under Other; empty tabs are left out", () => {
  const out = groupTasksByTab([task(1, "raids"), task(2, "medium")], tabs, "Other");
  assert.deepEqual(out?.map((s) => s.key), ["medium", null]);
});

test("no tabs when switched off, unset, or when everything is in one tab", () => {
  assert.equal(groupTasksByTab([task(1, "easy"), task(2, null)], { ...tabs, enabled: false }, "Other"), null);
  assert.equal(groupTasksByTab([task(1, "easy")], undefined, "Other"), null);
  assert.equal(groupTasksByTab([task(1, "easy"), task(2, "easy")], tabs, "Other"), null);
});

test("event payloads without task_tabs still parse", () => {
  const base = { id: 1, group_id: 2, name: "E", status: "draft", starts_at: null, ends_at: null };
  assert.equal(EventSummarySchema.parse(base).task_tabs, undefined);
  const junk = EventSummarySchema.parse({ ...base, task_tabs: "nope" });
  assert.deepEqual(junk.task_tabs, { enabled: false, tabs: [] });
});

test("the tabs patch caps names and count like the server", () => {
  assert.ok(EventTaskTabsPatchSchema.safeParse({ tabs: [{ label: "Easy" }] }).success);
  assert.ok(!EventTaskTabsPatchSchema.safeParse({ tabs: [{ label: "x".repeat(41) }] }).success);
  assert.ok(!EventTaskTabsPatchSchema.safeParse({ tabs: Array.from({ length: 13 }, (_, i) => ({ label: `T${i}` })) }).success);
});
