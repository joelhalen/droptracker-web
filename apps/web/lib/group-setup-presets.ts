/**
 * The group-setup wizard's two choices: how much to post, and where.
 *
 * Each choice is a bundle of ordinary group settings, saved through the same
 * config PATCH the settings page uses, so nothing here is a setting of its
 * own: a clan can change any part of it later. Pure and unit-tested.
 */
// i18n-area: groups
import { msg } from "@/lib/i18n";

export type ConfigPatch = Record<string, string | number | boolean | null>;

/* --- What to post ---------------------------------------------------------- */

export type PresetKey = "highlights" | "balanced" | "everything";

export const PRESETS: readonly { key: PresetKey; label: string; blurb: string }[] = [
  {
    key: "highlights",
    label: msg("Highlights only"),
    blurb: msg("Big drops, pets and personal bests."),
  },
  {
    key: "balanced",
    label: msg("Balanced"),
    blurb: msg("Highlights, plus collection log slots and combat achievements."),
  },
  {
    key: "everything",
    label: msg("Everything"),
    blurb: msg("Balanced, plus levels, quests, diaries, deaths and boss kill counts."),
  },
];

export const DEFAULT_PRESET: PresetKey = "balanced";

/** Kinds of post beyond drops, from the preset that first includes them.
 * `channelKey` is where that kind goes when it has a channel of its own. */
export const POST_KINDS: readonly {
  toggles: readonly string[];
  from: PresetKey;
  channelKey: string;
  label: string;
}[] = [
  {
    toggles: ["notify_pets"],
    from: "highlights",
    channelKey: "channel_id_to_post_pets",
    label: msg("Pets"),
  },
  {
    toggles: ["notify_pbs"],
    from: "highlights",
    channelKey: "channel_id_to_post_pb",
    label: msg("Personal bests"),
  },
  {
    toggles: ["notify_clogs"],
    from: "balanced",
    channelKey: "channel_id_to_post_clog",
    label: msg("Collection log"),
  },
  {
    toggles: ["notify_cas"],
    from: "balanced",
    channelKey: "channel_id_to_post_ca",
    label: msg("Combat achievements"),
  },
  {
    toggles: ["notify_levels"],
    from: "everything",
    channelKey: "channel_id_to_post_levels",
    label: msg("Levels"),
  },
  {
    toggles: ["notify_quests", "notify_special_quests"],
    from: "everything",
    channelKey: "channel_id_to_post_quests",
    label: msg("Quests"),
  },
  {
    toggles: ["notify_diaries"],
    from: "everything",
    channelKey: "channel_id_to_post_diaries",
    label: msg("Diaries"),
  },
  {
    toggles: ["notify_deaths"],
    from: "everything",
    channelKey: "channel_id_to_post_deaths",
    label: msg("Deaths"),
  },
  {
    toggles: ["notify_kc_milestones"],
    from: "everything",
    channelKey: "channel_id_to_post_kc",
    label: msg("Boss kill counts"),
  },
];

const rank = (key: PresetKey) => PRESETS.findIndex((p) => p.key === key);

/** The kinds of post (besides drops) a preset turns on. */
export function kindsFor(preset: PresetKey) {
  return POST_KINDS.filter((k) => rank(k.from) <= rank(preset));
}

/** Minimum drop values offered; 1M is also what a new clan starts with
 * (STARTING_VALUES in the backend's db/group_creation.py). */
export const MINIMUM_VALUES: readonly { value: number; label: string }[] = [
  { value: 100_000, label: "100K" },
  { value: 500_000, label: "500K" },
  { value: 1_000_000, label: "1M" },
  { value: 2_500_000, label: "2.5M" },
  { value: 5_000_000, label: "5M" },
];
export const DEFAULT_MINIMUM = 1_000_000;

/** Every switch is written, on or off, so going back and picking a smaller
 * preset really does turn the rest off again. */
export function postsPatch(preset: PresetKey, minimum: number): ConfigPatch {
  const patch: ConfigPatch = { minimum_value_to_notify: minimum };
  const on = new Set(kindsFor(preset));
  for (const kind of POST_KINDS) for (const key of kind.toggles) patch[key] = on.has(kind);
  return patch;
}

/* --- Where ------------------------------------------------------------------ */

export const DROPS_CHANNEL = "channel_id_to_post_loot";
export const LOOTBOARD_CHANNEL = "lootboard_channel_id";

export type LayoutKey = "one" | "two" | "types";

export const LAYOUTS: readonly { key: LayoutKey; label: string; blurb: string }[] = [
  { key: "one", label: msg("One channel"), blurb: msg("Everything together.") },
  { key: "two", label: msg("Two channels"), blurb: msg("One for posts, one for the lootboard.") },
  { key: "types", label: msg("By type"), blurb: msg("Choose a channel for each kind of post.") },
];
export const DEFAULT_LAYOUT: LayoutKey = "two";

/**
 * Channel settings for a layout. Kinds without a channel of their own fall
 * back to the drops channel in the bot, so "one" and "two" only write the
 * drops and lootboard channels. `savedKeys` are per-type channels this wizard
 * already saved: they are cleared when the owner goes back and simplifies.
 * Nothing the wizard didn't write itself is ever cleared.
 */
export function channelsPatch(
  layout: LayoutKey,
  preset: PresetKey,
  picks: Readonly<Record<string, string>>,
  savedKeys: Iterable<string> = [],
): ConfigPatch {
  const drops = picks[DROPS_CHANNEL] ?? "";
  const patch: ConfigPatch = {};
  for (const key of savedKeys) patch[key] = null;
  if (drops) patch[DROPS_CHANNEL] = drops;
  const board = layout === "one" ? drops : (picks[LOOTBOARD_CHANNEL] ?? "");
  if (board) patch[LOOTBOARD_CHANNEL] = board;
  if (layout === "types") {
    for (const { channelKey } of kindsFor(preset)) {
      if (picks[channelKey]) patch[channelKey] = picks[channelKey];
    }
  }
  return patch;
}

/* --- Steps ------------------------------------------------------------------- */

export type SetupStep = "connect" | "posts" | "where" | "done";

/**
 * The step in a saved `?step=` link. Links made before the wizard had named
 * steps carry a number from the old six-step order: 3 and 4 were channels and
 * features, 5 the finish screen. Only a created group has steps after the first.
 */
export function resumeStep(raw: string | null | undefined, hasGroup: boolean): SetupStep {
  if (!hasGroup) return "connect";
  if (raw === "where" || raw === "done") return raw;
  if (raw === "5") return "done";
  return "posts";
}
