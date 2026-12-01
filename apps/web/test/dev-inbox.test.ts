import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DevInboxSchema,
  daysSince,
  inboxItemHref,
  inboxWaitingSince,
  type DevInboxItem,
} from "../lib/dev-tracker";

const base: DevInboxItem = {
  id: 1,
  source: "thread",
  ref_id: 250,
  kind: "bug",
  title: "Badges not updating on profile",
  reporter: "someone",
  state: "awaiting_reply",
  resolution: null,
  resolution_note: null,
  resolved_at: null,
  fix_ref: null,
  fixed_at: null,
  acked_at: null,
  opened_at: "2026-11-10T10:00:00",
  last_reporter_at: "2026-11-12T10:00:00",
  last_staff_at: "2026-11-11T10:00:00",
  source_open: true,
  message_count: 3,
  synced_at: null,
  task: null,
};

test("inbox payload parses, including a linked task", () => {
  const parsed = DevInboxSchema.parse({
    items: [
      { ...base, task: { id: 7, title: "Fix badges", status: "in_progress", project_id: 41, project_name: null } },
    ],
    counts: { awaiting_reply: 1 },
    last_sync: null,
  });
  assert.equal(parsed.items[0]!.task?.id, 7);
});

test("reports link to where they live on the site", () => {
  assert.equal(inboxItemHref({ kind: "bug", ref_id: 250 }), "/suggestions/250");
  assert.equal(inboxItemHref({ kind: "suggestion", ref_id: 12 }), "/suggestions/12");
  assert.equal(inboxItemHref({ kind: "ticket", ref_id: 518 }), "/admin/tickets/518");
});

test("waiting-since follows the state", () => {
  assert.equal(inboxWaitingSince(base), "2026-11-12T10:00:00");
  assert.equal(
    inboxWaitingSince({ ...base, state: "fixed_unannounced", fixed_at: "2026-11-20T09:00:00" }),
    "2026-11-20T09:00:00",
  );
  assert.equal(inboxWaitingSince({ ...base, state: "needs_decision" }), "2026-11-11T10:00:00");
  assert.equal(
    inboxWaitingSince({ ...base, last_reporter_at: null }),
    "2026-11-10T10:00:00",
  );
});

test("daysSince counts whole days and never goes negative", () => {
  const now = new Date("2026-12-01T12:00:00");
  assert.equal(daysSince("2026-11-28T11:00:00", now), 3);
  assert.equal(daysSince("2026-12-01T09:00:00", now), 0);
  assert.equal(daysSince("2026-12-05T09:00:00", now), 0);
  assert.equal(daysSince(null, now), null);
  assert.equal(daysSince("not a date", now), null);
});
