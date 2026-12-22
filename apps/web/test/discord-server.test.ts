import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DiscordServerSchema,
  type DiscordServerChannel,
  type DiscordServerField,
} from "@droptracker/api-types";
import {
  blankRow,
  changedSettings,
  channelsFor,
  durationUnit,
  friendlyError,
} from "../lib/discord-server";

const FIELDS: DiscordServerField[] = [
  {
    key: "welcome",
    type: "group",
    label: "Welcome message",
    fields: [
      { key: "message", type: "text", label: "Message" },
      { key: "delete_after", type: "duration", label: "Delete after", default: 0 },
    ],
  },
  { key: "cooldown", type: "int", label: "Cooldown", default: 60 },
  {
    key: "rewards",
    type: "list",
    label: "Role rewards",
    fields: [
      { key: "level", type: "int", label: "Level", default: 5 },
      { key: "role_id", type: "role", label: "Role", default: null },
    ],
  },
];
const DATA = { welcome: { message: "hi", delete_after: 0 }, cooldown: 30, rewards: [] };

const ch = (id: string, type: number, position: number, parent_id: string | null = null) =>
  ({ id, name: `c${id}`, type, position, parent_id }) satisfies DiscordServerChannel;

test("a save sends only the settings that changed", () => {
  assert.deepEqual(changedSettings(FIELDS, DATA, structuredClone(DATA)), {});
  assert.deepEqual(changedSettings(FIELDS, DATA, { ...DATA, cooldown: 45 }), { cooldown: 45 });
  // Key order is not a change: the server's JSON and a form edit can differ in it.
  assert.deepEqual(
    changedSettings(FIELDS, DATA, { ...DATA, welcome: { delete_after: 0, message: "hi" } }),
    {},
  );
});

test("an emptied number box means the default, also inside groups and rows", () => {
  assert.deepEqual(
    changedSettings(FIELDS, DATA, {
      welcome: { message: "yo", delete_after: "" },
      cooldown: "",
      rewards: [{ level: "", role_id: "9" }],
    }),
    {
      welcome: { message: "yo", delete_after: 0 },
      cooldown: 60,
      rewards: [{ level: 5, role_id: "9" }],
    },
  );
});

test("only channels that fit are offered, in Discord's order", () => {
  const list = [
    ch("1", 4, 0),
    ch("2", 2, 1, "1"),
    ch("3", 0, 0, "1"),
    ch("4", 5, 9),
    ch("5", 15, 2),
  ];
  assert.deepEqual(
    channelsFor(list, undefined).map((c) => c.id),
    ["4", "3"],
  );
  assert.deepEqual(channelsFor(list, undefined)[1], { id: "3", label: "#c3", category: "c1" });
  assert.deepEqual(
    channelsFor(list, "voice").map((c) => c.id),
    ["2"],
  );
  assert.equal(channelsFor(list, undefined, { any: true }).length, 4);
});

test("durations open in a readable unit", () => {
  assert.deepEqual([0, 90, 600, 7200, 86400].map(durationUnit), [60, 1, 60, 3600, 86400]);
});

test("errors name the setting, not its path", () => {
  assert.equal(
    friendlyError(FIELDS, "welcome.message: too long"),
    "Welcome message, Message: too long",
  );
  assert.equal(friendlyError(FIELDS, "rewards[1].level: bad"), "Role rewards 2, Level: bad");
  assert.equal(friendlyError(FIELDS, "nope: bad"), "nope: bad");
  const role = "Role: Boss is above the bot's highest role.";
  assert.equal(friendlyError(FIELDS, role), role);
});

test("a new row starts from the defaults", () => {
  assert.deepEqual(blankRow(FIELDS[2]!.fields!), { level: 5, role_id: null });
});

test("the hidden answer parses, and an unknown state reads as unavailable", () => {
  assert.deepEqual(DiscordServerSchema.parse({ available: false }).modules, []);
  assert.equal(
    DiscordServerSchema.parse({ available: true, state: "brand_new" }).state,
    "unavailable",
  );
});
