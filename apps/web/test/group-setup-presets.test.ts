import assert from "node:assert/strict";
import { test } from "node:test";
import { getConfigField } from "@droptracker/api-types";
import {
  DEFAULT_MINIMUM,
  DROPS_CHANNEL,
  LAYOUTS,
  LOOTBOARD_CHANNEL,
  MINIMUM_VALUES,
  POST_KINDS,
  PRESETS,
  channelsPatch,
  kindsFor,
  postsPatch,
  resumeStep,
} from "../lib/group-setup-presets";

test("every key the wizard writes is a real setting of the right type", () => {
  for (const k of POST_KINDS) {
    assert.equal(getConfigField(k.channelKey)?.type, "channel", k.channelKey);
    for (const key of k.toggles) assert.equal(getConfigField(key)?.type, "boolean", key);
  }
  for (const key of [DROPS_CHANNEL, LOOTBOARD_CHANNEL])
    assert.equal(getConfigField(key)?.type, "channel");
  assert.equal(getConfigField("minimum_value_to_notify")?.type, "int");
});

test("each preset includes the one before it", () => {
  const counts = PRESETS.map((p) => kindsFor(p.key).length);
  assert.deepEqual(counts, [2, 4, 9]);
});

test("a preset writes every switch, so stepping down turns the rest off", () => {
  const p = postsPatch("highlights", 500_000);
  assert.equal(p.minimum_value_to_notify, 500_000);
  assert.equal(p.notify_pets, true);
  assert.equal(p.notify_clogs, false);
  assert.equal(p.notify_deaths, false);
  assert.deepEqual(Object.keys(p).sort(), Object.keys(postsPatch("everything", 1)).sort());
});

test("the default minimum is one of the choices", () => {
  assert.ok(MINIMUM_VALUES.some((m) => m.value === DEFAULT_MINIMUM));
});

test("one channel takes the lootboard too; two keeps them apart", () => {
  const picks = { [DROPS_CHANNEL]: "1", [LOOTBOARD_CHANNEL]: "2", channel_id_to_post_pets: "3" };
  assert.deepEqual(channelsPatch("one", "balanced", picks), {
    [DROPS_CHANNEL]: "1",
    [LOOTBOARD_CHANNEL]: "1",
  });
  assert.deepEqual(channelsPatch("two", "balanced", picks), {
    [DROPS_CHANNEL]: "1",
    [LOOTBOARD_CHANNEL]: "2",
  });
  assert.equal(LAYOUTS.length, 3);
});

test("by type writes only kinds the preset posts", () => {
  const picks = {
    [DROPS_CHANNEL]: "1",
    channel_id_to_post_pets: "3",
    channel_id_to_post_deaths: "4",
  };
  assert.deepEqual(channelsPatch("types", "balanced", picks), {
    [DROPS_CHANNEL]: "1",
    channel_id_to_post_pets: "3",
  });
});

test("only channels this wizard saved are cleared, and nothing is written unasked", () => {
  assert.deepEqual(channelsPatch("two", "balanced", {}), {});
  assert.deepEqual(
    channelsPatch("one", "balanced", { [DROPS_CHANNEL]: "1" }, ["channel_id_to_post_pets"]),
    {
      channel_id_to_post_pets: null,
      [DROPS_CHANNEL]: "1",
      [LOOTBOARD_CHANNEL]: "1",
    },
  );
});

test("saved links resume, old numbered ones included", () => {
  assert.equal(resumeStep("where", true), "where");
  assert.equal(resumeStep("3", true), "posts");
  assert.equal(resumeStep("4", true), "posts");
  assert.equal(resumeStep("5", true), "done");
  assert.equal(resumeStep(undefined, true), "posts");
  assert.equal(resumeStep("done", false), "connect");
});
