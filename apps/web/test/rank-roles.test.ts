import type { Translator } from "@/lib/i18n";
import assert from "node:assert/strict";
import { test } from "node:test";
import { RankRolesSchema, type RankRoles, type RankRoleStatus } from "@droptracker/api-types";
import {
  CREATE_CHOICE,
  applyRoleChoice,
  buildRows,
  fallbackLabel,
  isRowShown,
  mergeRows,
  moveShownRow,
  nameList,
  roleChoice,
  rowsToSave,
  statusSummary,
  syncResultMessage,
  toConfig,
  type RankRow,
} from "../lib/rank-roles";

const payload: RankRoles = RankRolesSchema.parse({
  group_id: 7,
  guild_linked: true,
  wom_linked: true,
  has_rank_data: true,
  conflict: null,
  config: {
    enabled: true,
    mode: "single",
    create_roles: true,
    exempt_role_id: null,
    ranks: [
      {
        rank: "general",
        role_id: "100000000000000002",
        name: "General",
        create: false,
        created: true,
        delete_when_empty: true,
      },
      {
        rank: "owner",
        role_id: "100000000000000001",
        name: "Owner",
        create: false,
        created: false,
        delete_when_empty: false,
      },
    ],
  },
  ranks: [
    { rank: "general", label: "General", icon_url: null, members: 3, linked_members: 2 },
    { rank: "owner", label: "Owner", icon_url: null, members: 1, linked_members: 1 },
    { rank: "recruit", label: "Recruit", icon_url: null, members: 40, linked_members: 9 },
    { rank: "member", label: "Clan Member", icon_url: null, members: 5, linked_members: 0 },
  ],
  roles: [{ id: "100000000000000001", name: "Owner", position: 5, blocked: null }],
  roles_stale: false,
  roster: { members: 49, linked: 12 },
  preview: { by_rank: { general: 2 }, linked: 12, with_role: 3 },
  status: null,
  limits: { max_ranks: 300, max_role_name: 100, delete_grace_days: 3 },
});

test("rows follow the backend order and merge saved entries", () => {
  const rows = buildRows(payload);
  assert.deepEqual(
    rows.map((r) => r.rank),
    ["general", "owner", "recruit", "member"],
  );
  assert.equal(rows[0]!.created, true);
  assert.equal(rows[2]!.role_id, null);
  assert.equal(rows[2]!.name, "Recruit");
});

test("toConfig keeps order and drops flags that can't apply", () => {
  const rows = buildRows(payload);
  rows[2] = { ...rows[2]!, create: true, delete_when_empty: true };
  rows[1] = { ...rows[1]!, delete_when_empty: true }; // picked role, not created
  const cfg = toConfig(
    { enabled: true, mode: "cumulative", create_roles: true, exempt_role_id: "" },
    rows,
  );
  assert.deepEqual(
    cfg.ranks.map((e) => e.rank),
    ["general", "owner", "recruit", "member"],
  );
  assert.equal(cfg.exempt_role_id, null);
  assert.equal(cfg.ranks[1]!.delete_when_empty, false);
  assert.equal(cfg.ranks[2]!.create, true);
  assert.equal(cfg.ranks[2]!.delete_when_empty, true);
  const off = toConfig(
    { enabled: true, mode: "single", create_roles: false, exempt_role_id: null },
    rows,
  );
  assert.equal(off.ranks[2]!.create, false, "no creating without the switch");
});

test("role choice round-trips and only keeps 'created' for our own role", () => {
  const rows = buildRows(payload);
  const general = rows[0]!;
  assert.equal(roleChoice(general), "100000000000000002");
  const picked = applyRoleChoice(general, "100000000000000001");
  assert.equal(picked.created, false);
  assert.equal(picked.delete_when_empty, false);
  const back = applyRoleChoice(general, "100000000000000002");
  assert.equal(back.created, true);
  const create = applyRoleChoice(rows[2]!, CREATE_CHOICE);
  assert.equal(roleChoice(create), CREATE_CHOICE);
  assert.equal(roleChoice(applyRoleChoice(create, "")), "");
});

test("moving rows and the fallback hint", () => {
  const rows = buildRows(payload);
  assert.deepEqual(
    moveShownRow(rows, rows.map(() => true), 0, 1).map((r) => r.rank),
    ["owner", "general", "recruit", "member"],
  );
  assert.deepEqual(moveShownRow(rows, rows.map(() => true), 0, -1), rows);
  assert.equal(fallbackLabel(rows, 0), "Owner");
  assert.equal(fallbackLabel(rows, 2), null);
});

test("status summary wording", () => {
  assert.equal(statusSummary(null).tone, "warn");
  const base: RankRoleStatus = {
    state: "ok",
    at: 1,
    pass: "full",
    linked: 3,
    unlinked: 0,
    checked: 3,
    added: 1,
    removed: 0,
    not_in_server: 1,
    exempt: 0,
    held_back: 0,
    deferred: 0,
    errors: 0,
    created: ["Captain"],
    deleted: [],
    problems: [],
    message: null,
  };
  const ok = statusSummary(base);
  assert.equal(ok.tone, "ok");
  assert.match(ok.text, /Checked 3 members, gave 1 role\./);
  assert.match(ok.text, /1 linked member isn't in your server/);
  assert.match(ok.text, /Created: Captain/);
  assert.equal(statusSummary({ ...base, state: "held_back", message: "held" }).text, "held");
  assert.equal(statusSummary({ ...base, state: "error", message: null }).tone, "error");
});

test("long name lists are cut with a count", () => {
  const t = ((s: string, v: Record<string, unknown> = {}) =>
    s.replace(/\{(\w+)\}/g, (_, k) => String(v[k]))) as unknown as Translator;
  assert.equal(nameList(["A", "B"], t), "A, B");
  assert.equal(nameList(["A", "B", "C", "D"], t, 2), "A, B and 2 more");
});

test("fresh ranks update counts without dropping unsaved edits (bug #330)", () => {
  const rows = moveShownRow(buildRows(payload), [true, true, true, true], 0, 1); // unsaved: owner above general
  rows[2] = { ...rows[2]!, role_id: "100000000000000009" };
  const next = buildRows({
    ...payload,
    ranks: [
      { rank: "owner", label: "Owner", icon_url: null, members: 2, linked_members: 1 },
      { rank: "raider", label: "Raider", icon_url: null, members: 19, linked_members: 8 },
      { rank: "recruit", label: "Recruit", icon_url: null, members: 21, linked_members: 4 },
      { rank: "member", label: "Clan Member", icon_url: null, members: 5, linked_members: 0 },
    ],
  });
  const merged = mergeRows(rows, next);
  assert.deepEqual(
    merged.map((r) => [r.rank, r.members]),
    [["owner", 2], ["general", 0], ["recruit", 21], ["raider", 19], ["member", 5]],
  );
  assert.equal(merged[2]!.role_id, "100000000000000009");
});

test("Sync now says whether WiseOldMan answered and what changed", () => {
  const t = Object.assign((s: string) => s, {
    plural: (n: number, one: string, other: string) =>
      (n === 1 ? one : other).replace("{count}", String(n)),
  }) as unknown as Translator;
  assert.match(syncResultMessage({ refreshed: false, ranks_changed: 0 }, t), /didn't answer/);
  assert.match(syncResultMessage({ refreshed: true, ranks_changed: 0 }, t), /up to date/);
  assert.match(syncResultMessage({ refreshed: true, ranks_changed: 77 }, t), /^77 members' ranks/);
});

test("ranks nobody holds are left out unless their role is still given", () => {
  const row = (rank: string, members: number, role_id: string | null) =>
    ({ rank, members, role_id, create: false }) as RankRow;
  const rows = [row("raider", 19, null), row("diamond", 0, "1"), row("ruby", 0, "2"), row("law", 0, null), row("sapphire", 4, "3")];
  const shown = (mode: "single" | "cumulative" | "exact") =>
    rows.filter((_, i) => isRowShown(rows, i, mode)).map((r) => r.rank);
  assert.deepEqual(shown("exact"), ["raider", "sapphire"]);
  // Raider has no role, so its members get Diamond's.
  assert.deepEqual(shown("single"), ["raider", "diamond", "sapphire"]);
  assert.deepEqual(shown("cumulative"), ["raider", "diamond", "ruby", "sapphire"]);
});

test("hidden ranks keep their role until something else needs it", () => {
  const row = (rank: string, role_id: string | null) => ({ rank, role_id, create: false }) as RankRow;
  const rows = [row("raider", "1"), row("diamond", "1"), row("ruby", "2"), row("opal", "3"), row("onyx", "4"), row("jade", "5")];
  const shown = [true, false, false, false, false, false];
  const roles = ["1", "2", "3", "5"].map((id) => ({ id, name: id, position: 1, blocked: id === "5" ? "admin" : null }));
  const saved = rowsToSave(rows, shown, "3", roles).map((r) => r.role_id);
  assert.deepEqual(saved, ["1", null, "2", null, null, null]);
  // Role list not loaded yet: don't read it as "every role is gone".
  assert.equal(rowsToSave(rows, shown, null, [])[4]!.role_id, "4");
});

test("moving a rank skips hidden ones", () => {
  assert.deepEqual(moveShownRow(["a", "x", "b"], [true, false, true], 0, 1), ["x", "b", "a"]);
  assert.deepEqual(moveShownRow(["x", "a", "b"], [false, true, true], 1, -1), ["x", "a", "b"]);
});
