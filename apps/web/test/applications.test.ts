import assert from "node:assert/strict";
import { test } from "node:test";
import { ApplicationsSchema, TicketPanelSchema } from "@droptracker/api-types";
import {
  blankType,
  copySettings,
  duplicateType,
  fromTemplate,
  moved,
  problemsOf,
  setReviewChannel,
  sharedReviewChannel,
  TEMPLATES,
} from "../lib/applications";
import { channelsFor } from "../lib/discord-server";

test("every example only needs its channels picked", () => {
  for (const { key } of TEMPLATES)
    for (const account of [true, false]) {
      const panel = fromTemplate(key, account);
      assert.equal(sharedReviewChannel(panel), null, key);
      const ready = setReviewChannel({ ...panel, channel_id: "1" }, "2");
      assert.deepEqual(problemsOf(ready), [], key);
      assert.equal(sharedReviewChannel(ready), "2");
      assert.deepEqual(TicketPanelSchema.parse(ready), ready);
    }
});

test("without account questions the examples just ask", () => {
  const stats = (on: boolean) =>
    fromTemplate("rank", on).types.flatMap((t) => t.questions.filter((q) => q.stat));
  assert.equal(stats(true).length, 6);
  assert.equal(stats(false).length, 0);
  assert.equal(
    fromTemplate("rank", false).types[0]!.questions.length,
    fromTemplate("rank", true).types[0]!.questions.length,
  );
});

test("problems name the button they are in", () => {
  const panel = {
    ...fromTemplate("blank", true),
    channel_id: "1",
    types: [
      blankType({ destination: "ticket" }),
      blankType({
        destination: "ticket",
        questions: [{ label: "x".repeat(46), style: "short" as const, required: true, stat: "ehb" }],
      }),
    ],
  };
  const found = problemsOf(panel);
  assert.deepEqual(
    found.map((p) => p.type),
    [1, 1],
  );
  panel.types[1]!.ask_in = "dm";
  assert.deepEqual(problemsOf(panel), []);
});

test("types with different staff channels are not lumped together", () => {
  const panel = fromTemplate("mentoring", true);
  panel.types[0]!.review_channel_id = "5";
  assert.equal(sharedReviewChannel(panel), undefined);
  panel.types.forEach((t) => (t.destination = "ticket"));
  assert.equal(sharedReviewChannel(panel), undefined);
});

test("copying keeps a type's own name and never its id", () => {
  const from = blankType({ id: "1", label: "A", emoji: "🅰️", staff_role_ids: ["9"] });
  const to = blankType({ id: "2", label: "B", emoji: null });
  const got = copySettings(from, to);
  assert.deepEqual([got.id, got.label, got.emoji, got.staff_role_ids], ["2", "B", null, ["9"]]);
  got.staff_role_ids.push("10");
  assert.deepEqual(from.staff_role_ids, ["9"]);
  assert.equal("id" in duplicateType(from), false);
});

test("moving stops at the ends", () => {
  assert.deepEqual(moved([1, 2, 3], 0, 1), [2, 1, 3]);
  assert.deepEqual(moved([1, 2, 3], 0, -1), [1, 2, 3]);
  assert.deepEqual(moved([1, 2, 3], 2, 1), [1, 2, 3]);
});

test("fields we don't know yet survive a load and save", () => {
  const panel = { ...fromTemplate("blank", true), id: "3", later: 1 };
  const parsed = ApplicationsSchema.parse({ available: true, state: "ready", panels: [panel] });
  assert.equal((parsed.panels[0] as Record<string, unknown>).later, 1);
});

test("only categories are offered for ticket channels", () => {
  const got = channelsFor(
    [
      { id: "1", name: "Tickets", type: 4, position: 0, parent_id: null },
      { id: "2", name: "general", type: 0, position: 1, parent_id: "1" },
    ],
    "category",
  );
  assert.deepEqual(got.map((c) => c.label), ["Tickets"]);
});
