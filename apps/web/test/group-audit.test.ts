import { test } from "node:test";
import assert from "node:assert/strict";
import { actionLabel, payloadDiff, settingValue, settingVariant } from "../lib/group-audit";

/** Clan Audit log: stored values must read the way the settings page shows them. */

const channels = new Map([["123", "loot"]]);

test("settingValue names channels, switches and numbers", () => {
  assert.deepEqual(settingValue("lootboard_channel_id", "123", channels), { kind: "text", text: "#loot" });
  // A deleted channel keeps its id rather than vanishing.
  assert.deepEqual(settingValue("lootboard_channel_id", "9", channels), { kind: "text", text: "9" });
  assert.deepEqual(settingValue("notify_pets", "true", channels), { kind: "on" });
  assert.deepEqual(settingValue("notify_pets", "0", channels), { kind: "off" });
  assert.deepEqual(settingValue("minimum_value_to_notify", "2500000", channels), {
    kind: "text",
    text: "2,500,000",
  });
});

test("settingValue tells hidden from unset, and keeps unknown keys readable", () => {
  assert.deepEqual(settingValue("export_api_key", "***", channels), { kind: "hidden" });
  assert.deepEqual(settingValue("notify_pets", null, channels), { kind: "unset" });
  assert.deepEqual(settingValue("retired_key", "x", channels), { kind: "text", text: "x" });
});

test("settingVariant marks only mirrored keys", () => {
  assert.equal(settingVariant("seasonal_lootboard_channel_id"), "Seasonal");
  assert.equal(settingVariant("lootboard_channel_id"), null);
});

test("payloadDiff lists only the fields that changed", () => {
  assert.deepEqual(
    payloadDiff({
      before: JSON.stringify({ title: "A", color: "#fff", updated_at: 1 }),
      after: JSON.stringify({ title: "B", color: "#fff", updated_at: 2 }),
    }),
    [{ field: "title", before: "A", after: "B" }],
  );
  assert.deepEqual(payloadDiff({ before: null, after: "Hespori" }), [
    { field: null, before: null, after: "Hespori" },
  ]);
  assert.deepEqual(payloadDiff({ before: null, after: null }), []);
});

test("an unmapped action still reads as words", () => {
  assert.equal(actionLabel("group.admin.add"), "Added an admin");
  assert.equal(actionLabel("site.page_rename"), "site page rename");
});
