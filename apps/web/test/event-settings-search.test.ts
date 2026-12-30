import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  EVENT_SETTINGS,
  MANAGER_TABS,
  buildEventSettingsIndex,
  managerTabLabel,
  normalizeSearchText,
  searchEventSettings,
  settingIdFromHash,
  visibleManagerTabs,
  type EventSearchContext,
} from "../lib/event-settings-search";

const ctx = (over: Partial<EventSearchContext> = {}): EventSearchContext => ({
  kind: "bingo",
  status: "draft",
  groupId: 7,
  solo: false,
  individualRace: false,
  siteHref: null,
  ...over,
});
const ids = (entries: { id: string }[]) => entries.map((e) => e.id);
const search = (q: string, c = ctx()) => ids(searchEventSettings(buildEventSettingsIndex(1, c), q));

// Every component the manager renders lives directly under components/.
const COMPONENTS = new URL("../components/", import.meta.url).pathname;
const source = readdirSync(COMPONENTS)
  .filter((f) => f.endsWith(".tsx"))
  .map((f) => readFileSync(join(COMPONENTS, f), "utf8"))
  .join("\n");

test("every entry id is unique", () => {
  const seen = new Set<string>();
  for (const d of EVENT_SETTINGS) {
    assert.ok(!seen.has(d.id), `duplicate id ${d.id}`);
    seen.add(d.id);
  }
});

test("every entry points at an anchor the components render", () => {
  for (const d of EVENT_SETTINGS) {
    if (d.kind === "tab" || d.kind === "page") continue;
    assert.ok(
      source.includes(`data-setting="${d.id}"`) ||
        source.includes(`setting="${d.id}"`) ||
        // A collapsible section is its own anchor.
        source.includes(`revealKey="${d.id}"`),
      `no data-setting="${d.id}" in components/ (renamed or removed?)`,
    );
  }
});

test("every collapsible an entry opens exists", () => {
  for (const d of EVENT_SETTINGS) {
    if (!d.reveal) continue;
    assert.ok(source.includes(`revealKey="${d.reveal}"`), `no revealKey="${d.reveal}" in components/`);
  }
});

test("a tab entry exists for every manager tab", () => {
  for (const t of MANAGER_TABS) assert.ok(EVENT_SETTINGS.some((d) => d.id === `tab-${t.key}`));
});

test("visible tabs follow the event kind and the group", () => {
  assert.deepEqual(visibleManagerTabs({ kind: "sotw", groupId: 1 }), [
    "general", "competition", "teams", "lightning", "prizes", "points", "discord", "review", "audit",
  ]);
  assert.ok(!visibleManagerTabs({ kind: "loot_sweep", groupId: 1 }).includes("board"));
  assert.ok(visibleManagerTabs({ kind: "bingo", groupId: 1 }).includes("tasks"));
  assert.ok(!visibleManagerTabs({ kind: "bingo", groupId: 1 }).includes("competition"));
  // Staff shell: a global event has no clan to pay points to.
  assert.ok(!visibleManagerTabs({ kind: "bingo", groupId: null }).includes("points"));
});

test("tab labels follow the event kind", () => {
  assert.equal(managerTabLabel("board", ctx({ kind: "board_game" })), "Game board");
  assert.equal(managerTabLabel("board", ctx({ kind: "conquest" })), "Map");
  assert.equal(managerTabLabel("teams", ctx({ solo: true })), "Participants");
  assert.equal(managerTabLabel("teams", ctx()), "Teams");
});

test("the index drops what this event doesn't have", () => {
  const sotw = ids(buildEventSettingsIndex(1, ctx({ kind: "sotw" })));
  assert.ok(sotw.includes("competition-metric"));
  assert.ok(!sotw.includes("tasks-new"), "no Tasks tab on a competition");
  assert.ok(!sotw.includes("msg-lines"), "bingo-only toggle");

  const staff = ids(buildEventSettingsIndex(1, ctx({ groupId: null })));
  assert.ok(!staff.includes("points-when"));
  assert.ok(!staff.includes("save-template"));
  assert.ok(staff.includes("discord-pings"), "the staff view still searches Discord settings");

  const live = ids(buildEventSettingsIndex(1, ctx({ status: "active" })));
  assert.ok(!live.includes("hide-until-start"), "only offered on drafts");
  assert.ok(live.includes("end-event"));
  assert.ok(!live.includes("activate-event"));
});

test("page entries resolve their links, or drop out", () => {
  const draft = buildEventSettingsIndex(42, ctx());
  assert.equal(draft.find((e) => e.id === "page-guided-setup")?.url, "/groups/7/events/new?event=42");
  assert.equal(draft.find((e) => e.id === "page-public")?.url, "/events/42");
  assert.ok(!draft.some((e) => e.id === "page-site"), "no site page without siteHref");
  assert.ok(!draft.some((e) => e.id === "page-effort"), "effort report only after the start");

  const staff = buildEventSettingsIndex(42, ctx({ groupId: null }));
  assert.equal(staff.find((e) => e.id === "page-guided-setup")?.url, "/admin/events/new?event=42");
  const live = buildEventSettingsIndex(42, ctx({ status: "active", siteHref: "/groups/7/events/42/site" }));
  assert.equal(live.find((e) => e.id === "page-effort")?.url, "/groups/7/events/42/effort");
  assert.equal(live.find((e) => e.id === "page-site")?.url, "/groups/7/events/42/site");
});

test("normalizeSearchText joins hyphenated words both ways", () => {
  assert.equal(normalizeSearchText("Sign-ups"), "sign ups signups");
  assert.equal(normalizeSearchText("  Server & channels "), "server channels");
  assert.equal(normalizeSearchText("What's missing"), "whats missing");
});

test("search finds settings by title, synonym and spelling", () => {
  assert.equal(search("private")[0], "private-event");
  assert.ok(search("signups").includes("late-signups"));
  assert.ok(search("sign ups").includes("late-signups"));
  assert.ok(search("webhook").includes("discord-channels"));
  assert.ok(search("csv").includes("tasks-import"));
  assert.ok(search("csv").includes("tasks-export"));
  assert.ok(search("captain").includes("team-leaders"));
  // Every word must match somewhere.
  assert.deepEqual(search("ping zzzz"), []);
  assert.deepEqual(search("   "), []);
});

test("search ranks title-prefix hits above keyword-only hits", () => {
  const r = search("end", ctx({ status: "active" }));
  assert.equal(r[0], "event-ends");
  assert.ok(r.slice(0, 3).includes("end-event"));
  // Keyword-only hits ("end" in a toggle's search words) come after every title hit.
  assert.ok(r.indexOf("msg-started") === -1 || r.indexOf("msg-started") > r.indexOf("end-event"));
  const pings = search("role pings");
  assert.equal(pings[0], "discord-pings");
});

test("search matches the translated title as well as the English", () => {
  const nl = (s: string) => (s === "Keep this event private" ? "Dit evenement privé houden" : s);
  const r = searchEventSettings(buildEventSettingsIndex(1, ctx()), "privé", nl);
  assert.equal(r[0]?.id, "private-event");
  const en = searchEventSettings(buildEventSettingsIndex(1, ctx()), "private", nl);
  assert.equal(en[0]?.id, "private-event");
});

test("settingIdFromHash only accepts known ids", () => {
  assert.equal(settingIdFromHash("#setting-join-code"), "join-code");
  assert.equal(settingIdFromHash("#setting-nope"), null);
  assert.equal(settingIdFromHash("#join-code"), null);
  assert.equal(settingIdFromHash(""), null);
});

test("Gold Rush opens tracking without task or board search results", () => {
  for (const status of ["draft", "active", "past"]) {
    const rush = ctx({ kind: "loot_rush", status });
    const tabs = visibleManagerTabs(rush);
    assert.ok(tabs.includes("loot_rush"));
    assert.ok(!tabs.includes("tasks") && !tabs.includes("board"));
    assert.ok(search("gold rush", rush).includes("tab-loot_rush"));
    assert.ok(search("loot rush", rush).includes("tab-loot_rush"));
    assert.ok(search("tracking", rush).includes("tab-loot_rush"));
    assert.ok(!ids(buildEventSettingsIndex(1, rush)).includes("tasks-new"));
  }
  assert.ok(!visibleManagerTabs(ctx()).includes("loot_rush"));
});

test("Save as template is offered for every kind, and the manager always shows it", () => {
  for (const kind of ["bingo", "board_game", "conquest", "sotw", "botw", "loot_sweep", "loot_rush"])
    assert.ok(search("save as template", ctx({ kind, status: "past" })).includes("save-template"), kind);
  const manager = readFileSync(join(COMPONENTS, "event-manager.tsx"), "utf8");
  const before = manager.slice(0, manager.indexOf('data-setting="save-template"'));
  assert.doesNotMatch(before.slice(before.lastIndexOf("*/}")), /&&/);
});

test("a race's settings search leaves out what its General tab hides", () => {
  const solo = new Set(ids(buildEventSettingsIndex(1, ctx({ kind: "botw", individualRace: true }))));
  const teams = new Set(ids(buildEventSettingsIndex(1, ctx({ kind: "sotw" }))));
  const bingo = new Set(ids(buildEventSettingsIndex(1, ctx())));
  for (const id of ["hide-tasks", "ehe-private", "live-edits", "event-recurring"]) {
    assert.ok(!solo.has(id) && !teams.has(id), id);
    assert.ok(bingo.has(id), id);
  }
  for (const id of ["team-formation", "join-code", "team-leaders", "team-chat-tags"]) {
    assert.ok(!solo.has(id) && teams.has(id) && bingo.has(id), id);
  }
  for (const id of ["private-event", "hide-until-start", "event-banner"]) assert.ok(solo.has(id), id);
});

test("a race that enters the whole clan has no Participants tab", () => {
  const has = (over: Partial<EventSearchContext>) => visibleManagerTabs(ctx({ kind: "botw", ...over })).includes("teams");
  assert.equal(has({ individualRace: true, wholeClan: true }), false);
  assert.equal(has({ individualRace: true }), true); // players sign up
  assert.equal(has({}), true); // teams
  const found = ids(buildEventSettingsIndex(1, ctx({ kind: "botw", individualRace: true, wholeClan: true })));
  assert.ok(!found.includes("participants-panel") && !found.includes("signups-panel"));
});
