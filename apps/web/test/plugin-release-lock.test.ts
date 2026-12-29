import assert from "node:assert/strict";
import { test } from "node:test";
import { GROUP_CONFIG_FIELDS, pluginIsOut } from "@droptracker/api-types";

test("a setting that waits for a plugin version opens from that version on", () => {
  assert.equal(pluginIsOut("6.1.50", "6.1.34"), false);
  assert.equal(pluginIsOut("6.1.50", "6.1.50"), true);
  assert.equal(pluginIsOut("6.1.50", "6.2.0"), true);
  assert.equal(pluginIsOut("6.1.50", "7.0"), true);
  assert.equal(pluginIsOut("6.1.9", "6.1.10"), true);
});

test("an unknown release keeps it locked", () => {
  assert.equal(pluginIsOut("6.1.50", null), false);
  assert.equal(pluginIsOut("6.1.50", ""), false);
});

test("clip videos wait for the recorder's release", () => {
  assert.equal(GROUP_CONFIG_FIELDS.find((f) => f.key === "post_clip_videos")?.minPlugin, "6.1.50");
});
