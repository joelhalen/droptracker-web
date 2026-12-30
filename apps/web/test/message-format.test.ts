import assert from "node:assert/strict";
import { test } from "node:test";
import { EMBED_TYPES, EMBED_TYPE_LABELS } from "@droptracker/api-types";
import { deliveryFor, editorTypeGroups, isEmbedType } from "../lib/message-format";
import { mockNotificationLayoutMeta } from "../lib/mock-data";

const on = (...types: string[]) => (type: string) => types.includes(type);

test("a type is sent as its embed until its layout is live", () => {
  assert.deepEqual(deliveryFor("level_up", on(), on()), { format: "embed", via: null });
  assert.deepEqual(deliveryFor("level_up", on("level_up"), on("level_up")), {
    format: "components",
    via: null,
  });
});

// Mirrors the sender: own layout, then own embed, then the Pets layout.
test("a duplicate pet follows the Pets layout unless it has a design of its own", () => {
  assert.deepEqual(deliveryFor("pet_dupe", on("pet"), on()), { format: "components", via: "pet" });
  assert.deepEqual(deliveryFor("pet_dupe", on("pet"), on("pet_dupe")), {
    format: "embed",
    via: null,
  });
  assert.deepEqual(deliveryFor("pet_dupe", on("pet", "pet_dupe"), on("pet_dupe")), {
    format: "components",
    via: null,
  });
  assert.deepEqual(deliveryFor("pet_dupe", on(), on()), { format: "embed", via: null });
  assert.deepEqual(deliveryFor("pet", on("pet"), on("pet_dupe")).format, "components");
});

test("the picker offers every embed and layout type exactly once", () => {
  const base = mockNotificationLayoutMeta();
  const sample = base.types[0]!;
  const meta = {
    ...base,
    types: [
      { ...sample, key: "drop", label: "Drop", group: "Loot" },
      { ...sample, key: "kc_milestone", label: "KC milestone", group: "Achievements" },
      { ...sample, key: "pvp_kill", label: "PvP kill", group: "PvP" },
      { ...sample, key: "not_offered", label: "x", group: "PvP" },
    ],
  };
  const groups = editorTypeGroups(
    meta,
    ["drop", "kc_milestone", "pvp_kill"],
    (type) => EMBED_TYPE_LABELS[type],
  );
  const keys = groups.flatMap((g) => g.types.map((type) => type.key));
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual([...keys].sort(), [...EMBED_TYPES, "kc_milestone"].sort());
  assert.deepEqual(groups.map((g) => g.group), ["Loot", "Achievements", "PvP"]);
  assert.equal(groups[1]!.types[0]!.label, "KC milestone");
  assert.ok(isEmbedType("lb") && !isEmbedType("kc_milestone"));
});
