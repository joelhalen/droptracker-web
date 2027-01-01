/**
 * Page model for the group settings page (`/groups/[id]/settings`).
 *
 * The shared registry (`@droptracker/api-types` group-config) says which
 * fields exist and which category each belongs to; that part is mirrored by
 * the backend and rendered by the Discord config panel too. Everything here is
 * web-only presentation layered on top: the order sections appear on the page,
 * the sidebar grouping, the one-line blurb under each section title, the two
 * list editors (blacklist, always-announce) that are sections without being
 * registry fields, the inserts that render inside a registry section (the
 * icon uploader, the custom-timeframe board), how a section's fields split into
 * blocks, and the filter box that narrows all of it.
 *
 * Pure and unit-tested — keep DOM and React out of here.
 */
// i18n-area: groups
import {
  CONFIG_CATEGORIES,
  GROUP_CONFIG_FIELDS,
  type ConfigCategory,
  type ConfigField,
} from "@droptracker/api-types";
import { msg } from "@/lib/i18n";

/* --- Sections ------------------------------------------------------------- */

/** Sidebar headings, in page order. */
export type SettingsNav =
  | "Group"
  | "Notifications"
  | "Boards & reports"
  | "Integrations"
  | "Other worlds";

export type SettingsPanelId = "blacklist" | "always";
export type SettingsSectionId = ConfigCategory | SettingsPanelId | "seasonal";

export interface SettingsSection {
  id: SettingsSectionId;
  /** `category`: registry fields. `panel`: a self-contained editor passed in by
   * the page. `seasonal`: the seasonal mirrors of every `seasonalMirror` field. */
  kind: "category" | "panel" | "seasonal";
  label: string;
  nav: SettingsNav;
  /** One line under the title saying what the section is for. */
  blurb: string;
  /** Extra words the filter box matches for sections that have no fields to
   * match on. Registry sections match on their fields instead. */
  keywords?: string[];
}

const CATEGORY_META: Record<ConfigCategory, { nav: SettingsNav; blurb: string }> = {
  profile: {
    nav: msg("Group"),
    blurb: msg("How your group appears on its public page, in Discord embeds and in search."),
  },
  channels: {
    nav: msg("Notifications"),
    blurb:
      msg("Where each kind of notification is posted. Anything left unset falls back to the drops channel. Features with a channel of their own — deaths, PvP, Hall of Fame, recaps, Clan Log, the lootboard — set it in their own section."),
  },
  style: {
    nav: msg("Notifications"),
    blurb:
      msg("How every notification looks: with or without the embed, and whether members get pinged."),
  },
  clips: {
    nav: msg("Notifications"),
    blurb: msg("Videos of members' clips on your posts: whether they are added, where they go, and the button that opens the 3D viewer."),
  },
  drops: {
    nav: msg("Notifications"),
    blurb: msg("What has to be true for a drop to be announced, and how manual submissions count."),
  },
  achievements: {
    nav: msg("Notifications"),
    blurb: msg("Collection log slots, pets, combat achievements, quests and diaries."),
  },
  deaths: {
    nav: msg("Notifications"),
    blurb:
      msg("Announce members' deaths, with your own randomized messages if you like — or let members write their own."),
  },
  pvp: {
    nav: msg("Notifications"),
    blurb:
      msg("Kills on other players, tracked apart from your drops: where they're posted, what counts, and the PvP lootboard."),
  },
  levels: {
    nav: msg("Notifications"),
    blurb: msg("Level-ups, total-level milestones and post-99 XP milestones."),
  },
  milestones: {
    nav: msg("Notifications"),
    blurb: msg("Boss kill-count milestones and hiscores-rank milestones."),
  },
  pbs: {
    nav: msg("Notifications"),
    blurb: msg("Personal-best notifications, and the Hall of Fame leaderboards the bot keeps updated."),
  },
  board: {
    nav: msg("Boards & reports"),
    blurb:
      msg("The lootboard image the bot keeps updated in Discord, plus one-off boards for any date range."),
  },
  recaps: {
    nav: msg("Boards & reports"),
    blurb: msg("A recap card for the month just ended, posted on the 1st."),
  },
  clan_log: {
    nav: msg("Boards & reports"),
    blurb: msg("A standing Discord message tracking how far through every boss's uniques your clan is."),
  },
  points_board: {
    nav: msg("Boards & reports"),
    blurb: msg("A standing Discord message with your top clan points earners. Points themselves are set up on the Points tab."),
  },
  bank: {
    nav: msg("Group"),
    blurb: msg("What visitors see of your clan bank on your group page and in Discord. Record GP on the Bank tab."),
  },
  clan_chat: {
    nav: msg("Integrations"),
    blurb:
      msg("Your in-game clan chat: track broadcasts for members who don't run the plugin, and bridge chat to a Discord channel."),
  },
  voice: {
    nav: msg("Integrations"),
    blurb: msg("Voice channels the bot renames every 10 minutes to show live totals."),
  },
  guildtracker: {
    nav: msg("Integrations"),
    blurb: msg("Keep members' Discord nicknames matched to their accounts and award clan points for voice time."),
  },
  integration: {
    nav: msg("Integrations"),
    blurb: msg("WiseOldMan syncing and the keys other tools use to read your group's data."),
  },
  hardcore: {
    nav: msg("Other worlds"),
    blurb:
      msg("Hardcore Worlds characters your members have linked with /claim-rsn. Off until you turn it on; then they use your main settings, or settings of their own."),
  },
};

function category(id: ConfigCategory): SettingsSection {
  const cat = CONFIG_CATEGORIES.find((c) => c.id === id);
  if (!cat) throw new Error(`unknown config category ${id}`);
  return { id, kind: "category", label: cat.label, ...CATEGORY_META[id] };
}

/** Every section on the page, top to bottom. */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  category("profile"),
  category("bank"),
  category("channels"),
  category("style"),
  category("clips"),
  category("drops"),
  {
    id: "blacklist",
    kind: "panel",
    label: msg("Notification blacklist"),
    nav: msg("Notifications"),
    blurb:
      msg("Items, NPCs and places your Discord channels never hear about. Blacklisted submissions are still recorded, scored and counted — on your lootboard, leaderboards, points and events. Only the Discord message is withheld."),
    keywords: ["mute", "ignore", "hide", "silence", "item", "npc", "boss", "region", "place", "area"],
  },
  {
    id: "always",
    kind: "panel",
    label: msg("Always announce"),
    nav: msg("Notifications"),
    blurb:
      msg("Items and NPCs your Discord channels always hear about. A drop of a listed item, or from a listed NPC, is announced even below your minimum notification value. So is a new collection log slot for one, even with collection log posts off, which covers rewards that are handed out rather than dropped, like the fire cape. New personal bests at a listed NPC post even when your PB settings would skip them. A screenshot requirement still applies, and the blacklist wins if a name is on both lists."),
    keywords: ["whitelist", "minimum value", "notable", "kit", "dye", "item", "npc", "boss"],
  },
  category("achievements"),
  category("deaths"),
  category("pvp"),
  category("levels"),
  category("milestones"),
  category("pbs"),
  category("board"),
  category("recaps"),
  category("clan_log"),
  category("points_board"),
  category("clan_chat"),
  category("voice"),
  category("guildtracker"),
  category("integration"),
  category("hardcore"),
  {
    id: "seasonal",
    kind: "seasonal",
    label: msg("Seasonal (Leagues)"),
    nav: msg("Other worlds"),
    blurb:
      msg("Separate settings applied only to submissions from seasonal worlds (Leagues, Deadman). Your main-world settings are unaffected."),
    keywords: ["leagues", "deadman", "dmm", "seasonal"],
  },
];

/** Anchor id of a section's card — the sidebar links to it and scroll-spy reads it back. */
export const sectionAnchor = (id: SettingsSectionId) => `cfg-${id}`;

/* --- Inserts -------------------------------------------------------------- */

/** Editors that are not registry fields but belong inside a registry section. */
export type SettingsInsertId =
  | "groupIcon"
  | "timeframeBoard"
  | "memberDeathMessages"
  | "memberDropMessages"
  | "memberClogMessages"
  | "memberPbMessages"
  | "lootboardRepost"
  | "pvpLootboardRepost"
  | "clanLogRepost"
  | "bankBoardRepost"
  | "pointsBoardRepost"
  | "guildtrackerCard"
  | "submitCards";

export interface SettingsInsert {
  id: SettingsInsertId;
  section: ConfigCategory;
  /** Above the section's fields, or below them. */
  position: "top" | "bottom";
  label: string;
  keywords: string[];
  /** Hidden with the advanced settings (see ConfigField.advanced). */
  advanced?: boolean;
  /** Config keys that make this insert relevant: once the group has changed
   * any of them, the insert shows like a changed setting does (and is what
   * the "changed only" view keeps). */
  revealedBy?: string[];
}

export const SETTINGS_INSERTS: readonly SettingsInsert[] = [
  {
    id: "guildtrackerCard",
    section: "guildtracker",
    position: "top",
    label: "GuildTracker",
    keywords: ["guildtracker", "connect", "nickname", "nicknames", "re-sync", "resync", "discord name"],
  },
  {
    id: "groupIcon",
    section: "profile",
    position: "top",
    label: "Group icon",
    keywords: ["icon", "logo", "image", "avatar", "picture", "upload"],
  },
  {
    id: "timeframeBoard",
    section: "board",
    position: "bottom",
    label: "Custom timeframe lootboard",
    keywords: ["timeframe", "date range", "custom board", "generate", "png", "image", "event", "competition"],
  },
  {
    id: "submitCards",
    section: "channels",
    position: "bottom",
    label: "Submit cards",
    keywords: ["submit", "button", "card", "title", "message", "color", "manual", "sotw", "botw", "bingo", "channel"],
  },
  // Re-post board: stands in for the bot-managed message id, which is no
  // longer shown (ConfigField.managed).
  {
    id: "lootboardRepost",
    section: "board",
    position: "bottom",
    label: "Re-post the lootboard",
    keywords: ["repost", "re-post", "message", "message id", "reset", "missing", "not updating", "stuck"],
    revealedBy: ["lootboard_channel_id"],
  },
  {
    id: "pvpLootboardRepost",
    section: "pvp",
    position: "bottom",
    label: "Re-post the PvP lootboard",
    keywords: ["repost", "re-post", "message", "message id", "reset", "missing", "not updating", "stuck"],
    advanced: true,
    revealedBy: ["pvp_lootboard_channel_id"],
  },
  {
    id: "clanLogRepost",
    section: "clan_log",
    position: "bottom",
    label: "Re-post the Clan Log",
    keywords: ["repost", "re-post", "message", "message id", "reset", "missing", "not updating", "stuck"],
    revealedBy: ["clan_log_channel_id"],
  },
  {
    id: "pointsBoardRepost",
    section: "points_board",
    position: "bottom",
    label: "Re-post the points board",
    keywords: ["repost", "re-post", "message", "message id", "reset", "missing", "not updating", "stuck", "discord"],
    advanced: true,
    revealedBy: ["points_board_channel_id"],
  },
  {
    id: "bankBoardRepost",
    section: "bank",
    position: "bottom",
    label: "Re-post the bank board",
    keywords: ["repost", "re-post", "message", "message id", "reset", "missing", "not updating", "stuck", "discord"],
    advanced: true,
    revealedBy: ["bank_board_channel_id"],
  },
  {
    id: "memberDeathMessages",
    section: "deaths",
    position: "bottom",
    label: "Members' death messages",
    keywords: ["member", "own message", "custom message", "block", "moderation", "review"],
    revealedBy: ["allow_member_death_messages"],
  },
  {
    id: "memberDropMessages",
    section: "drops",
    position: "bottom",
    label: "Members' drop messages",
    keywords: ["member", "own message", "custom message", "block", "moderation", "review"],
    advanced: true,
    revealedBy: ["allow_member_drop_messages"],
  },
  {
    id: "memberClogMessages",
    section: "achievements",
    position: "bottom",
    label: "Members' collection log messages",
    keywords: ["member", "own message", "custom message", "block", "moderation", "review", "clog"],
    advanced: true,
    revealedBy: ["allow_member_clog_messages"],
  },
  {
    id: "memberPbMessages",
    section: "pbs",
    position: "bottom",
    label: "Members' personal best messages",
    keywords: ["member", "own message", "custom message", "block", "moderation", "review", "pb"],
    advanced: true,
    revealedBy: ["allow_member_pb_messages"],
  },
];

/* --- Fields --------------------------------------------------------------- */

export const SEASONAL_PREFIX = "seasonal_";
export const seasonalKey = (key: string) => `${SEASONAL_PREFIX}${key}`;

/** Fields with a `seasonal_`-prefixed mirror, edited in the Seasonal section. */
export const SEASONAL_FIELDS: readonly ConfigField[] = GROUP_CONFIG_FIELDS.filter(
  (f) => f.seasonalMirror,
);

/** A category's editable fields. Bot-managed ones (message ids) are never shown. */
export function fieldsForCategory(id: ConfigCategory): ConfigField[] {
  return GROUP_CONFIG_FIELDS.filter((f) => f.category === id && !f.managed);
}

export function categoryLabel(id: ConfigCategory): string {
  return CONFIG_CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

/** The seasonal mirrors, grouped under their base field's category so the
 * Seasonal section reads like a condensed copy of the main page. */
export function seasonalFieldsGrouped(fields: readonly ConfigField[] = SEASONAL_FIELDS): ConfigField[] {
  return fields.map((f) => ({ ...f, group: categoryLabel(f.category) }));
}

/** One rendered block of a section: an optional sub-heading and its fields. */
export interface FieldBlock {
  group: string | null;
  fields: ConfigField[];
}

/** Split a section's fields into blocks by `group`, in first-appearance order.
 * Ungrouped fields always form the opening block, whatever their position. */
export function fieldBlocks(fields: readonly ConfigField[]): FieldBlock[] {
  const ungrouped: ConfigField[] = [];
  const groups = new Map<string, ConfigField[]>();
  for (const f of fields) {
    if (!f.group) {
      ungrouped.push(f);
      continue;
    }
    const list = groups.get(f.group);
    if (list) list.push(f);
    else groups.set(f.group, [f]);
  }
  const out: FieldBlock[] = [];
  if (ungrouped.length) out.push({ group: null, fields: ungrouped });
  for (const [group, list] of groups) out.push({ group, fields: list });
  return out;
}

/** Field types that take a full row rather than a grid cell. */
export const WIDE_TYPES: ReadonlySet<ConfigField["type"]> = new Set([
  "role",
  "text",
  "csv",
  "bosslist",
  "multiselect",
  "messagelist",
  "petlist",
  "sectionlist",
]);

/**
 * Fields that only mean something under another field's value, and are shown
 * only then. Hidden fields keep their stored value; this is presentation.
 */
const SHOWN_WHEN: Record<string, { key: string; equals: string }> = {
  notify_pet_duplicate_pets: { key: "notify_pet_duplicates", equals: "selected" },
  member_nickname_format: { key: "auto_set_member_nicknames", equals: "true" },
};

/** Whether `field` is shown, given the form's current (unsaved) values.
 * `keyFor` maps a field to its storage key (seasonal mirrors are prefixed). */
export function isFieldShown(
  field: ConfigField,
  keyFor: (field: ConfigField) => string,
  values: Readonly<Record<string, unknown>>,
): boolean {
  const rule = SHOWN_WHEN[field.key];
  if (!rule) return true;
  const parent = GROUP_CONFIG_FIELDS.find((f) => f.key === rule.key);
  if (!parent) return true;
  const current = values[keyFor(parent)] ?? parent.default;
  return String(current ?? "") === rule.equals;
}

export interface BlockLayout {
  /** True when the block's first field is a toggle: its switches (usually a
   * master "Notify X" switch) render above its inputs instead of below. */
  leadWithToggles: boolean;
  toggles: ConfigField[];
  /** Inputs that sit two to a row. */
  compact: ConfigField[];
  /** Inputs that take the full row. */
  wide: ConfigField[];
}

export function blockLayout(fields: readonly ConfigField[]): BlockLayout {
  return {
    leadWithToggles: fields[0]?.type === "boolean",
    toggles: fields.filter((f) => f.type === "boolean"),
    compact: fields.filter((f) => f.type !== "boolean" && !WIDE_TYPES.has(f.type)),
    wide: fields.filter((f) => WIDE_TYPES.has(f.type)),
  };
}

/* --- Filter --------------------------------------------------------------- */

export function normalizeQuery(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, " ");
}

function textMatches(texts: readonly (string | undefined)[], q: string): boolean {
  return texts.some((t) => t != null && t.toLowerCase().includes(q));
}

/** Matches on what an admin can see (label, help, sub-heading) and on the
 * key with its underscores spaced out, so "clog" and "manual review" both hit. */
export function fieldMatches(field: ConfigField, q: string): boolean {
  if (!q) return true;
  return textMatches([field.label, field.help, field.group, field.key.replace(/_/g, " ")], q);
}

export function sectionMatches(section: SettingsSection, q: string): boolean {
  if (!q) return true;
  return textMatches([section.label, section.blurb, section.nav, ...(section.keywords ?? [])], q);
}

export function insertMatches(insert: SettingsInsert, q: string): boolean {
  if (!q) return true;
  return textMatches([insert.label, ...insert.keywords], q);
}

/* --- Changed from the starting value ---------------------------------------- */

export type ConfigScalar = string | number | boolean | null | undefined;

/**
 * One comparable spelling of a setting's value, so "1"/true, "25"/25,
 * ""/null/"[]" and reordered lists all compare equal. Only for deciding
 * whether a group has changed a setting; never written anywhere.
 */
export function canonicalValue(field: ConfigField, value: ConfigScalar): string {
  if (value == null) return "";
  switch (field.type) {
    case "boolean": {
      const on =
        typeof value === "boolean" ? value : ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
      return on ? "1" : "0";
    }
    case "int": {
      const n = Number(value);
      return Number.isFinite(n) ? String(n) : "";
    }
    case "csv":
    case "multiselect":
      return String(value)
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean)
        .sort()
        .join(",");
    default: {
      const text = String(value).trim();
      // An empty JSON list (message lists, pet lists, the HoF boss list) is unset.
      return text === "[]" ? "" : text;
    }
  }
}

/**
 * The value a brand-new group starts with for `storageKey`. New groups copy
 * the template group's rows, which differ from the registry defaults on a
 * handful of keys, so the backend's answer wins; the registry default stands
 * in for anything it didn't send (or when it couldn't be fetched).
 */
export function startingValue(
  field: ConfigField,
  storageKey: string,
  starting: Readonly<Record<string, ConfigScalar>> | null | undefined,
): ConfigScalar {
  if (starting && Object.prototype.hasOwnProperty.call(starting, storageKey)) return starting[storageKey];
  return field.default;
}

/** Whether `value` differs from what a new group starts with. */
export function differsFromStart(
  field: ConfigField,
  storageKey: string,
  value: ConfigScalar,
  starting: Readonly<Record<string, ConfigScalar>> | null | undefined,
): boolean {
  // No value at all is an absent row, which the backend reads as the default:
  // not a change, whatever the start value is.
  if (value == null) return false;
  return canonicalValue(field, value) !== canonicalValue(field, startingValue(field, storageKey, starting));
}

/* --- What the page shows ----------------------------------------------------- */

/** A section as the page should render it under the current view. */
export interface VisibleSection {
  section: SettingsSection;
  /** Registry fields to render (base fields; the Seasonal section prefixes
   * their keys itself). Empty for panel sections. */
  fields: ConfigField[];
  inserts: SettingsInsert[];
  /** Advanced settings in this section that the current view is hiding. */
  hiddenAdvanced: number;
  /** Whether the section has advanced settings at all, shown or not. */
  hasAdvanced: boolean;
}

export interface SettingsViewOptions {
  /** Show every advanced setting on the page. */
  showAdvanced?: boolean;
  /** Sections whose advanced settings the admin opened individually. */
  expanded?: ReadonlySet<SettingsSectionId>;
  /** Only what the group has changed from its starting values. */
  changedOnly?: boolean;
  /** Whether the group has changed this setting (`storageKey` carries the
   * seasonal prefix in the Seasonal section). Changed advanced settings are
   * always shown. */
  isChanged?: (field: ConfigField, storageKey: string) => boolean;
  /** List editors (blacklist, always-announce) that hold entries, which is
   * what "changed" means for them. */
  panelsWithContent?: ReadonlySet<SettingsPanelId>;
  /** Sections this group cannot use yet (a feature still being rolled out):
   * left off the page, the sidebar and the filter entirely. */
  hiddenSections?: ReadonlySet<SettingsSectionId>;
}

export interface SettingsView {
  sections: VisibleSection[];
  /** Advanced settings hidden across the whole page, including sections that
   * are hidden outright because everything in them is advanced. */
  hiddenAdvanced: number;
}

const registryField = (key: string) => GROUP_CONFIG_FIELDS.find((f) => f.key === key);

/**
 * Resolve the whole page against the filter box and the view switches.
 *
 * - A query searches everything, advanced settings included: a section whose
 *   own title/blurb matches renders in full, otherwise only its matches show.
 * - Without one, advanced settings stay hidden unless the admin shows them
 *   (page-wide or per section) or the group has changed them.
 * - "Changed only" narrows whatever is left to what the group has changed.
 * A section left with nothing to show is dropped from the page.
 */
export function settingsView(query: string, opts: SettingsViewOptions = {}): SettingsView {
  const q = normalizeQuery(query);
  const { showAdvanced = false, expanded, changedOnly = false, isChanged, panelsWithContent, hiddenSections } = opts;
  const changed = (field: ConfigField, key: string) => Boolean(isChanged?.(field, key));
  const out: VisibleSection[] = [];
  let hiddenTotal = 0;

  for (const section of SETTINGS_SECTIONS) {
    if (hiddenSections?.has(section.id)) continue;
    const whole = sectionMatches(section, q);

    if (section.kind === "panel") {
      const show = changedOnly
        ? Boolean(panelsWithContent?.has(section.id as SettingsPanelId)) && (!q || whole)
        : !q || whole;
      if (show) out.push({ section, fields: [], inserts: [], hiddenAdvanced: 0, hasAdvanced: false });
      continue;
    }

    const keyFor = section.kind === "seasonal" ? (f: ConfigField) => seasonalKey(f.key) : (f: ConfigField) => f.key;
    const allFields =
      section.kind === "category" ? fieldsForCategory(section.id as ConfigCategory) : seasonalFieldsGrouped();
    const allInserts =
      section.kind === "category" ? SETTINGS_INSERTS.filter((i) => i.section === section.id) : [];
    const advancedOpen = showAdvanced || Boolean(expanded?.has(section.id)) || q !== "";

    let hidden = 0;
    const fields: ConfigField[] = [];
    for (const f of allFields) {
      if (q && !whole && !fieldMatches(f, q)) continue;
      const isCh = changed(f, keyFor(f));
      if (changedOnly && !isCh) continue;
      if (f.advanced && !advancedOpen && !isCh) {
        hidden++;
        continue;
      }
      fields.push(f);
    }
    const inserts: SettingsInsert[] = [];
    for (const i of allInserts) {
      if (q && !whole && !insertMatches(i, q)) continue;
      const isCh = (i.revealedBy ?? []).some((k) => {
        const f = registryField(k);
        return f ? changed(f, k) : false;
      });
      if (changedOnly && !isCh) continue;
      if (i.advanced && !advancedOpen && !isCh) {
        hidden++;
        continue;
      }
      inserts.push(i);
    }

    hiddenTotal += hidden;
    const hasAdvanced = allFields.some((f) => f.advanced) || allInserts.some((i) => i.advanced);
    if (fields.length > 0 || inserts.length > 0) {
      out.push({ section, fields, inserts, hiddenAdvanced: hidden, hasAdvanced });
    }
  }
  return { sections: out, hiddenAdvanced: hiddenTotal };
}

/**
 * The page with every setting showing, narrowed only by the filter box: what
 * the page rendered before advanced settings existed.
 */
export function visibleSections(query: string): VisibleSection[] {
  return settingsView(query, { showAdvanced: true }).sections;
}

/**
 * Keys in a section that "Restore defaults" puts back to their starting
 * values: every field the group has changed, minus the section's identity and
 * secrets (the group name, description and the API keys are not settings a
 * reset should ever touch). Empty for sections with nothing to restore.
 */
export const NON_RESETTABLE_SECTIONS: ReadonlySet<SettingsSectionId> = new Set(["profile", "integration"]);

export function resettableKeys(
  sectionId: SettingsSectionId,
  isChanged: (field: ConfigField, storageKey: string) => boolean,
): { field: ConfigField; key: string }[] {
  if (NON_RESETTABLE_SECTIONS.has(sectionId)) return [];
  const section = SETTINGS_SECTIONS.find((s) => s.id === sectionId);
  if (!section || section.kind === "panel") return [];
  const pairs =
    section.kind === "seasonal"
      ? SEASONAL_FIELDS.map((f) => ({ field: f, key: seasonalKey(f.key) }))
      : fieldsForCategory(section.id as ConfigCategory).map((f) => ({ field: f, key: f.key }));
  return pairs.filter(({ field, key }) => field.type !== "password" && isChanged(field, key));
}

/** Sidebar groups: consecutive visible sections sharing a `nav` heading. */
export function navGroups(sections: readonly VisibleSection[]): { nav: SettingsNav; sections: VisibleSection[] }[] {
  const out: { nav: SettingsNav; sections: VisibleSection[] }[] = [];
  for (const s of sections) {
    const last = out[out.length - 1];
    if (last && last.nav === s.section.nav) last.sections.push(s);
    else out.push({ nav: s.section.nav, sections: [s] });
  }
  return out;
}

/** The sidebar/section id a changed config key counts toward. */
export function sectionForKey(key: string, field: ConfigField): SettingsSectionId {
  // A key that resolved via prefix-stripping is a seasonal mirror.
  return key !== field.key ? "seasonal" : field.category;
}
