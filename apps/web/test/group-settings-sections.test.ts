import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CONFIG_CATEGORIES,
  GROUP_CONFIG_FIELDS,
  GroupConfigPatchSchema,
  type ConfigField,
} from "@droptracker/api-types";
import {
  SETTINGS_INSERTS,
  SETTINGS_SECTIONS,
  blockLayout,
  fieldBlocks,
  fieldMatches,
  fieldsForCategory,
  navGroups,
  seasonalFieldsGrouped,
  sectionForKey,
  visibleSections,
} from "@/lib/group-settings-sections";

/**
 * The settings page renders whatever this model says, so the model has to
 * cover the registry completely: a category left out of SETTINGS_SECTIONS is a
 * set of settings nobody can reach from the website.
 */

test("every registry category is exactly one page section, and the page has nothing else registry-shaped", () => {
  const categoryIds = SETTINGS_SECTIONS.filter((s) => s.kind === "category").map((s) => s.id);
  assert.deepEqual([...categoryIds].sort(), CONFIG_CATEGORIES.map((c) => c.id).sort());
  assert.equal(new Set(categoryIds).size, categoryIds.length);
  // Every field lands in a section that exists.
  for (const f of GROUP_CONFIG_FIELDS) {
    assert.ok(categoryIds.includes(f.category), `${f.key} category ${f.category} has no section`);
  }
  // The two list editors and the Seasonal section are the only non-registry sections.
  assert.deepEqual(
    SETTINGS_SECTIONS.filter((s) => s.kind !== "category").map((s) => s.id),
    ["blacklist", "always", "seasonal"],
  );
});

test("section labels come from the shared registry, so the Discord panel says the same thing", () => {
  for (const s of SETTINGS_SECTIONS) {
    if (s.kind !== "category") continue;
    assert.equal(s.label, CONFIG_CATEGORIES.find((c) => c.id === s.id)?.label);
    assert.ok(s.blurb.trim(), `${s.id} has no blurb`);
  }
});

test("sidebar groups are contiguous runs — a heading never appears twice", () => {
  const groups = navGroups(visibleSections(""));
  const navs = groups.map((g) => g.nav);
  assert.equal(new Set(navs).size, navs.length, `nav headings repeat: ${navs.join(", ")}`);
  // Page order: the group's own profile first, seasonal mirrors last.
  assert.equal(navs[0], "Group");
  assert.equal(navs[navs.length - 1], "Other worlds");
  assert.equal(SETTINGS_SECTIONS[0]?.id, "profile");
});

test("inserts point at registry sections and read as part of them", () => {
  const categoryIds = new Set(CONFIG_CATEGORIES.map((c) => c.id));
  for (const insert of SETTINGS_INSERTS) {
    assert.ok(categoryIds.has(insert.section), `${insert.id} targets unknown section ${insert.section}`);
    assert.ok(insert.keywords.length > 0, `${insert.id} needs filter keywords`);
  }
  assert.equal(SETTINGS_INSERTS.find((i) => i.id === "groupIcon")?.section, "profile");
  assert.equal(SETTINGS_INSERTS.find((i) => i.id === "timeframeBoard")?.section, "board");
  assert.equal(SETTINGS_INSERTS.find((i) => i.id === "memberDeathMessages")?.section, "deaths");
});

// The reorganisation the page was rebuilt around: name/description at the top,
// the clan chat bridge and the voice counters out of the old catch-all
// "Integration & info" section, each feature owning its channel.
test("the moved settings live where the page now says they do", () => {
  const cat = (key: string) => GROUP_CONFIG_FIELDS.find((f) => f.key === key)?.category;
  assert.equal(cat("group_name"), "profile");
  assert.equal(cat("group_description"), "profile");
  assert.equal(cat("discord_url"), "profile");
  for (const key of [
    "clan_chat_name",
    "clan_broadcast_tracking",
    "clan_broadcast_min_value",
    "clan_broadcast_notify_without_images",
    "clan_chat_bridge_enabled",
    "channel_id_clan_chat_bridge",
  ]) {
    assert.equal(cat(key), "clan_chat", key);
  }
  for (const key of GROUP_CONFIG_FIELDS.filter((f) => f.key.startsWith("vc_to_display_")).map((f) => f.key)) {
    assert.equal(cat(key), "voice", key);
  }
  assert.equal(cat("lootboard_channel_id"), "board");
  assert.equal(cat("only_include_items_over_minimum"), "board");
  assert.equal(cat("channel_id_to_post_manual_review"), "drops");
  assert.equal(cat("min_ca_tier_to_notify"), "achievements");
  // What is left of the old section is WiseOldMan and API keys only.
  assert.deepEqual(
    fieldsForCategory("integration")
      .map((f) => f.key)
      .sort(),
    ["auto_provision_members", "event_wom_reconciliation", "export_api_key", "wom_verification_code"],
  );
});

test("ungrouped fields open their section: the registry never declares one after a grouped field", () => {
  for (const c of CONFIG_CATEGORIES) {
    let seenGroup = false;
    for (const f of fieldsForCategory(c.id)) {
      if (f.group) seenGroup = true;
      else assert.ok(!seenGroup, `${f.key} is ungrouped but follows a grouped field in ${c.id}`);
    }
  }
});

test("fieldBlocks keeps registry order and puts ungrouped fields first", () => {
  const f = (key: string, group?: string): ConfigField => ({
    key,
    label: key,
    category: "drops",
    type: "boolean",
    help: "",
    default: false,
    group,
  });
  const blocks = fieldBlocks([f("a", "B"), f("b"), f("c", "A"), f("d", "B")]);
  assert.deepEqual(
    blocks.map((b) => [b.group, b.fields.map((x) => x.key)]),
    [
      [null, ["b"]],
      ["B", ["a", "d"]],
      ["A", ["c"]],
    ],
  );
});

test("a block leads with its toggles only when a toggle is declared first", () => {
  const deaths = fieldBlocks(fieldsForCategory("deaths"));
  const main = blockLayout(deaths[0]!.fields);
  assert.equal(main.leadWithToggles, true, "Notify deaths is the first thing in Deaths");
  assert.deepEqual(
    main.toggles.map((f) => f.key),
    ["notify_deaths", "notify_deaths_hardcore"],
  );
  assert.deepEqual(main.compact.map((f) => f.key), ["channel_id_to_post_deaths", "death_minimum_value"]);

  const safe = deaths.find((b) => b.group === "Safe deaths")!;
  assert.deepEqual(safe.fields.map((f) => f.key), [
    "notify_deaths_raids",
    "notify_deaths_raids_entry",
    "notify_deaths_gauntlet",
    "notify_deaths_minigames",
    "notify_deaths_lms",
    "notify_deaths_pk_tutor",
    "notify_deaths_safe",
  ]);

  const messages = deaths.find((b) => b.group === "Death messages")!;
  const layout = blockLayout(messages.fields);
  assert.equal(layout.leadWithToggles, false, "the message editor comes before its placement toggle");
  assert.deepEqual(layout.wide.map((f) => f.key), ["death_message_variants"]);

  const drops = blockLayout(fieldBlocks(fieldsForCategory("drops"))[0]!.fields);
  assert.equal(drops.leadWithToggles, false, "minimum value opens Drop notifications");
  assert.equal(drops.compact[0]?.key, "minimum_value_to_notify");
});

test("filter matches what an admin can see, including keys with the underscores spaced out", () => {
  const review = GROUP_CONFIG_FIELDS.find((f) => f.key === "channel_id_to_post_manual_review")!;
  assert.ok(fieldMatches(review, "manual review"));
  assert.ok(fieldMatches(review, "approval")); // from its help text
  assert.ok(fieldMatches(review, "manual submissions")); // its group heading
  assert.ok(!fieldMatches(review, "death"));
  assert.ok(fieldMatches(review, ""), "an empty query matches everything");
});

test("visibleSections narrows to matching fields, keeps a whole section when its title matches, and drops the rest", () => {
  const all = visibleSections("");
  assert.equal(all.length, SETTINGS_SECTIONS.length);
  for (const v of all) {
    if (v.section.kind === "category") {
      assert.equal(v.fields.length, fieldsForCategory(v.section.id as never).length);
    }
  }

  // A word from one field's help text: only that field, in only that section
  // (plus any section whose own copy mentions it).
  const bridge = visibleSections("relayed into the game");
  assert.deepEqual(bridge.map((v) => v.section.id), ["clan_chat"]);
  assert.deepEqual(bridge[0]!.fields.map((f) => f.key), ["channel_id_clan_chat_bridge"]);
  assert.deepEqual(bridge[0]!.inserts, []);

  // A section title: every field of it, inserts included.
  const board = visibleSections("Lootboard").find((v) => v.section.id === "board")!;
  assert.equal(board.fields.length, fieldsForCategory("board").length);
  assert.deepEqual(board.inserts.map((i) => i.id), ["timeframeBoard", "lootboardRepost"]);

  // An insert's own keyword shows its section with just the insert.
  const icon = visibleSections("avatar");
  assert.deepEqual(icon.map((v) => v.section.id), ["profile"]);
  assert.deepEqual(icon[0]!.fields, []);
  assert.deepEqual(icon[0]!.inserts.map((i) => i.id), ["groupIcon"]);

  // Panel sections match on their keywords.
  assert.ok(visibleSections("mute").some((v) => v.section.id === "blacklist"));
  assert.ok(!visibleSections("mute").some((v) => v.section.id === "always"));

  // Seasonal mirrors are searchable through their base field.
  const seasonal = visibleSections("Notify pets").find((v) => v.section.id === "seasonal");
  assert.ok(seasonal && seasonal.fields.some((f) => f.key === "notify_pets"));

  assert.deepEqual(visibleSections("zzzz-no-such-setting"), []);
});

test("seasonal mirrors are grouped under their base category's label", () => {
  const grouped = seasonalFieldsGrouped();
  assert.ok(grouped.length > 0);
  for (const f of grouped) {
    assert.equal(f.group, CONFIG_CATEGORIES.find((c) => c.id === f.category)?.label);
  }
  // Grouping never rewrites the key: the Seasonal section prefixes it itself.
  assert.ok(grouped.every((f) => !f.key.startsWith("seasonal_") || f.key === "seasonal_boards"));
});

test("sectionForKey sends a seasonal mirror to the Seasonal section and a base key to its category", () => {
  const pets = GROUP_CONFIG_FIELDS.find((f) => f.key === "notify_pets")!;
  assert.equal(sectionForKey("seasonal_notify_pets", pets), "seasonal");
  assert.equal(sectionForKey("notify_pets", pets), "achievements");
});

test("bot-managed message ids are never shown, saved, or left without a Re-post", () => {
  const managed = GROUP_CONFIG_FIELDS.filter((f) => f.managed).map((f) => f.key).sort();
  assert.deepEqual(managed, [
    "bank_board_message_id",
    "clan_log_message_id",
    "lootboard_message_id",
    "points_board_message_id",
    "pvp_lootboard_message_id",
  ]);
  for (const f of GROUP_CONFIG_FIELDS.filter((f) => f.managed)) {
    assert.ok(!fieldsForCategory(f.category).some((g) => g.key === f.key), `${f.key} is rendered`);
    // The save schema drops it, so even a hand-crafted patch can't send one.
    assert.deepEqual(GroupConfigPatchSchema.parse({ [f.key]: "123456789012345678" }), {});
    // Its section offers Re-post instead.
    assert.ok(SETTINGS_INSERTS.some((i) => i.section === f.category && i.id.endsWith("Repost")), f.key);
  }
});

/* --- Advanced settings, "changed" and restore (2026-12-01) ----------------- */

import {
  canonicalValue,
  differsFromStart,
  resettableKeys,
  settingsView,
  startingValue,
} from "@/lib/group-settings-sections";

const field = (key: string): ConfigField => {
  const f = GROUP_CONFIG_FIELDS.find((x) => x.key === key);
  assert.ok(f, `no field ${key}`);
  return f;
};
const never = () => false;
const onlyKeys = (...keys: string[]) => (_f: ConfigField, key: string) => keys.includes(key);
const shownKeys = (view: ReturnType<typeof settingsView>) =>
  view.sections.flatMap((s) => s.fields.map((f) => f.key));

test("advanced settings exist, and an all-advanced section still has a way in", () => {
  const advanced = GROUP_CONFIG_FIELDS.filter((f) => f.advanced);
  assert.ok(advanced.length > 30, `only ${advanced.length} advanced fields`);
  // Never hide the settings that make the bot post at all.
  for (const key of ["channel_id_to_post_loot", "minimum_value_to_notify", "lootboard_channel_id", "notify_pbs"]) {
    assert.ok(!field(key).advanced, `${key} must not be advanced`);
  }
  // Every advanced field is reachable by searching for its label.
  for (const f of advanced) {
    assert.ok(shownKeys(settingsView(f.label)).includes(f.key), `search can't find ${f.key}`);
  }
});

test("by default advanced settings are hidden and counted; the switch shows them all", () => {
  const def = settingsView("", { isChanged: never });
  const all = settingsView("", { showAdvanced: true, isChanged: never });
  const defKeys = new Set(shownKeys(def));
  assert.ok(!defKeys.has("pvp_notify_deaths"));
  assert.ok(shownKeys(all).includes("pvp_notify_deaths"));
  assert.ok(def.hiddenAdvanced > 0);
  assert.equal(all.hiddenAdvanced, 0);
  // Hardcore Worlds is entirely advanced, so the section drops out of the page.
  assert.ok(!def.sections.some((s) => s.section.id === "hardcore"));
  assert.ok(all.sections.some((s) => s.section.id === "hardcore"));
  // visibleSections() keeps its old meaning: everything, filter only.
  assert.deepEqual(
    visibleSections("").map((s) => s.section.id),
    all.sections.map((s) => s.section.id),
  );
});

test("a changed advanced setting always shows, and opening one section shows only its own", () => {
  const changed = settingsView("", { isChanged: onlyKeys("track_hardcore_worlds") });
  assert.ok(shownKeys(changed).includes("track_hardcore_worlds"));
  assert.ok(!shownKeys(changed).includes("share_hardcore_settings"));

  const pvpOpen = settingsView("", { expanded: new Set(["pvp"]), isChanged: never });
  assert.ok(shownKeys(pvpOpen).includes("pvp_notify_deaths"));
  assert.ok(!shownKeys(pvpOpen).includes("pb_notify_skip_first"));
  const pvp = settingsView("", { isChanged: never }).sections.find((s) => s.section.id === "pvp");
  assert.ok(pvp && pvp.hiddenAdvanced > 0 && pvp.hasAdvanced);
});

test("changed-only keeps changed fields, revealed inserts and non-empty lists", () => {
  const view = settingsView("", {
    changedOnly: true,
    isChanged: onlyKeys("minimum_value_to_notify", "pvp_lootboard_channel_id", "seasonal_notify_clogs"),
    panelsWithContent: new Set(["blacklist"]),
  });
  const ids = view.sections.map((s) => s.section.id);
  assert.deepEqual(ids.sort(), ["blacklist", "drops", "pvp", "seasonal"].sort());
  const pvp = view.sections.find((s) => s.section.id === "pvp");
  assert.deepEqual(pvp?.inserts.map((i) => i.id), ["pvpLootboardRepost"]);
});

test("canonical values treat storage spellings as equal", () => {
  assert.equal(canonicalValue(field("notify_pbs"), "1"), canonicalValue(field("notify_pbs"), true));
  assert.equal(canonicalValue(field("minimum_value_to_notify"), "1000"), canonicalValue(field("minimum_value_to_notify"), 1000));
  assert.equal(canonicalValue(field("personal_best_embed_boss_list"), "[]"), canonicalValue(field("personal_best_embed_boss_list"), null));
});

test("starting values come from the template, then the registry default", () => {
  const f = field("minimum_value_to_notify");
  assert.equal(startingValue(f, f.key, { minimum_value_to_notify: 1000 }), 1000);
  assert.equal(startingValue(f, f.key, null), f.default);
  assert.equal(differsFromStart(f, f.key, 1000, { minimum_value_to_notify: 1000 }), false);
  assert.equal(differsFromStart(f, f.key, 1000, null), true);
});

test("restore defaults never touches the group's identity or keys", () => {
  const everything = () => true;
  assert.deepEqual(resettableKeys("profile", everything), []);
  assert.deepEqual(resettableKeys("integration", everything), []);
  assert.deepEqual(resettableKeys("blacklist", everything), []);
  const drops = resettableKeys("drops", onlyKeys("minimum_value_to_notify"));
  assert.deepEqual(drops.map((p) => p.key), ["minimum_value_to_notify"]);
  const seasonal = resettableKeys("seasonal", onlyKeys("seasonal_notify_clogs"));
  assert.deepEqual(seasonal.map((p) => p.key), ["seasonal_notify_clogs"]);
});

test("an absent value is not a change, whatever the start value", () => {
  const f = field("minimum_value_to_notify");
  assert.equal(differsFromStart(f, "seasonal_minimum_value_to_notify", null, null), false);
  assert.equal(differsFromStart(f, f.key, undefined, { minimum_value_to_notify: 1000 }), false);
});

test("every clip setting is in the Video clips section, and nothing else is", () => {
  const section = fieldsForCategory("clips").map((f) => f.key);
  assert.deepEqual(section, ["post_clip_videos", "clip_video_layout", "clip_viewer_button"]);
  assert.deepEqual(GROUP_CONFIG_FIELDS.filter((f) => /clip/.test(f.key)).map((f) => f.key), section);
  assert.equal(GROUP_CONFIG_FIELDS.find((f) => f.key === "clip_viewer_button")?.default, true);
});
