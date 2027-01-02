/**
 * Typed group-configuration registry (FRONTEND_PLAN.md §11.1).
 *
 * Single source of truth for the 55+ `group_configurations` keys that the PHP
 * `Groups::actionConfig()` handler exposed. Both the admin config editor (this
 * repo) and the backend's typed `GET/PATCH /api/v1/groups/{id}/config` endpoint
 * validate against this registry, so the two never drift.
 *
 * Each field declares its category, input type, default, help text, and
 * validation hints. A Zod schema is derived from the registry at the bottom.
 */
import { z } from "zod";

export type ConfigCategory =
  | "profile"
  | "channels"
  | "style"
  | "clips"
  | "drops"
  | "achievements"
  | "deaths"
  | "pvp"
  | "levels"
  | "milestones"
  | "pbs"
  | "board"
  | "recaps"
  | "clan_log"
  | "bank"
  | "points_board"
  | "guildtracker"
  | "clan_chat"
  | "voice"
  | "hardcore"
  | "integration";

export type ConfigFieldType =
  | "channel" // Discord channel id (stored as string)
  | "role" // Discord role id (stored as string), picked from the group's guild roles
  | "boolean"
  | "int"
  | "string"
  | "password" // string stored as-is; rendered as a masked input with a reveal toggle
  | "text" // multi-line
  | "csv" // comma-separated list
  | "bosslist" // comma-separated boss names, picked from GET /groups/{id}/pb-bosses
  | "boardstyle" // lootboards-table row id, picked from GET /lootboard-styles
  | "select"
  | "multiselect" // comma-separated `options` values, in option order ("" = none chosen)
  | "messagelist" // JSON array of message templates ("" = unset), edited via a list widget
  | "sectionlist" // "+slug"/"-slug" Clan Log section choices ("" = the default sections), from GET /clan-log/sections
  | "petlist"; // JSON array of canonical pet names ("" = none), picked from the events pet catalog

export interface ConfigField {
  key: string;
  label: string;
  category: ConfigCategory;
  type: ConfigFieldType;
  help: string;
  default: string | number | boolean | null;
  /** For `select` and `multiselect` fields. */
  options?: { value: string; label: string }[];
  /**
   * For `channel` fields: which kind of channel this setting wants. Defaults
   * to "sendable" (text channels and threads — somewhere the bot can post).
   * "voice" is for the `vc_to_display_*` stat displays, which rename a voice
   * channel every 10 minutes rather than write to it. On a `csv` field,
   * "voice" makes it a list of voice channels picked one at a time. Presentational only:
   * every channel field still stores a plain channel id.
   */
  channelKind?: "sendable" | "voice";
  /** For `int` fields. */
  min?: number;
  max?: number;
  /**
   * Presentational, for `int` fields holding a large game amount: the editor
   * renders a shorthand-accepting field ("1.5m") that spells the resolved
   * number back, instead of asking an admin to count zeros. The stored type is
   * still a plain int — this changes the input, not the contract.
   */
  unit?: "gp" | "xp";
  /**
   * For string fields holding a *name template* — today the two
   * `vc_to_display_*_text` counters, whose value the bot writes into a voice
   * channel's name every 10 minutes. Lists the tokens the backend substitutes,
   * each with a sample so the editor can show the rendered result live.
   *
   * `required: true` marks the token carrying the number the setting exists to
   * display. A template that omits it renders as a static label that the bot
   * then rewrites identically forever — indistinguishable from a dead updater
   * from the outside, which is exactly how it was reported (group 30). The
   * backend appends the value in that case rather than dropping it; the editor
   * says so, so nobody has to discover it by waiting ten minutes.
   */
  templateTokens?: { token: string; sample: string; required?: boolean }[];
  /** For text-ish fields: character cap, enforced on the input and in Zod. */
  maxLength?: number;
  /** Whether a `seasonal_`-prefixed mirror of this key exists (§11.1). */
  seasonalMirror?: boolean;
  /** Whether a `hardcore_`-prefixed mirror exists: every seasonal mirror plus
   *  HARDCORE_MIRROR_KEYS. Derived below, never written on a field. */
  hardcoreMirror?: boolean;
  /** Subscription entitlement required to edit this field (Task 15). */
  entitlement?: string;
  /**
   * Written by the bot itself: the id of a standing message it edits in place.
   * Never rendered by the editor and never accepted in a save
   * (GroupConfigPatchSchema drops it, and the backend refuses it). Admins
   * who pasted an id here pointed the bot at a message it couldn't edit, and
   * their board stopped updating. The settings page offers Re-post board
   * instead (POST /groups/{id}/boards/{board}/repost).
   */
  managed?: boolean;
  /**
   * Sub-heading the settings page groups this field under, within its
   * category ("Hall of Fame", "Chat bridge"). Presentational only: the web
   * editor renders one block per group in registry order, and a block whose
   * first field is a toggle leads with its toggles. Ungrouped fields form the
   * category's opening block, so declare them before any grouped field. The
   * backend registry mirrors label/category/help, not this.
   */
  group?: string;
  /**
   * A setting few groups ever change. The settings page hides it until the
   * admin asks for advanced settings, opens that section's advanced settings,
   * or searches for it, and always shows it once the group has changed it from
   * what a new group starts with, so no group loses sight of its own setup.
   * Chosen from how many active groups had changed each key (2026-12-01: these
   * were changed by 10 or fewer of 283 groups). Presentational only: the
   * backend registry mirrors label/category/help, not this.
   */
  advanced?: boolean;
  /**
   * Marks a setting whose supporting release hasn't shipped yet — usually a
   * RuneLite plugin update still awaiting Plugin Hub approval, occasionally a
   * backend rollout. The editor renders a "Coming soon" badge and this note.
   *
   * The field stays fully editable and saves normally: groups configure it
   * once, ahead of the release, and it starts working the moment support
   * lands. Purely presentational — it gates nothing in validation or in the
   * save path, so the backend registry needs no matching entry.
   *
   * Prefer a string stating the actual dependency ("Requires the next RuneLite
   * plugin update…"). `true` falls back to a generic note, which answers the
   * "why isn't this doing anything?" question far less well.
   *
   * Clear the flag when the release ships — nothing expires it automatically.
   */
  comingSoon?: boolean | string;
  /**
   * The plugin version this setting needs. Until that version is out
   * (GET /plugin-release) it can't be turned on; a group that has it on
   * already can still turn it off. The backend enforces the same
   * (`min_plugin` in web_api/config_registry.py).
   */
  minPlugin?: string;
}

/** Whether `released` is `wanted` or newer. An unknown release counts as older. */
export function pluginIsOut(wanted: string, released: string | null): boolean {
  const parse = (v: string | null) => {
    const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?/i.exec(v?.trim() ?? "");
    return m ? [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)] : null;
  };
  const a = parse(wanted);
  const b = parse(released);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return b[i]! > a[i]!;
  return true;
}

/** Identity marker so the web translation checker (apps/web/scripts/i18n-check.ts) sees this string. */
const msg = <S extends string>(s: S) => s;

const COMING_SOON_GENERIC_NOTE = msg(
  "This setting isn't live yet. You can configure it now — it takes effect once support ships.",
);

/**
 * User-facing note for a pending field, or null when the field is live.
 * Seasonal mirrors resolve to their base field, so they inherit the flag.
 */
export function comingSoonNote(field: ConfigField): string | null {
  if (!field.comingSoon) return null;
  return typeof field.comingSoon === "string" ? field.comingSoon : COMING_SOON_GENERIC_NOTE;
}

export const CONFIG_CATEGORIES: { id: ConfigCategory; label: string }[] = [
  { id: "profile", label: "Group profile" },
  { id: "channels", label: "Discord channels" },
  { id: "style", label: "Notification style" },
  { id: "clips", label: "Video clips" },
  { id: "drops", label: "Drop notifications" },
  { id: "achievements", label: "Achievement notifications" },
  { id: "deaths", label: "Deaths" },
  { id: "pvp", label: "PvP" },
  { id: "levels", label: "Level notifications" },
  { id: "milestones", label: "Milestones" },
  { id: "pbs", label: "Personal bests & Hall of Fame" },
  { id: "board", label: "Lootboard" },
  { id: "recaps", label: "Monthly recaps" },
  { id: "clan_log", label: "Clan Log" },
  { id: "bank", label: "Clan bank" },
  { id: "points_board", label: "Points board" },
  { id: "guildtracker", label: "GuildTracker" },
  { id: "clan_chat", label: "Clan chat" },
  { id: "voice", label: "Voice channel counters" },
  { id: "hardcore", label: "Hardcore Worlds" },
  { id: "integration", label: "WiseOldMan & API" },
];

/**
 * Slayer masters by the game's SLAYER_MASTER id, each with the alternates who
 * stand in for them. Mirrors the backend's `utils/slayer_masters.py`
 * (`SLAYER_MASTERS`, `SlayerMaster.label`); tests/unit/test_group_config_registry.py
 * there holds the two lists together.
 */
export const SLAYER_MASTER_OPTIONS: { value: string; label: string }[] = [
  { value: "1", label: "Turael / Aya" },
  { value: "2", label: "Mazchna / Achtryn" },
  { value: "3", label: "Vannaka" },
  { value: "4", label: "Chaeldar" },
  { value: "5", label: "Duradel / Kuradal" },
  { value: "6", label: "Nieve / Steve" },
  { value: "7", label: "Krystilia" },
  { value: "8", label: "Konar" },
  { value: "9", label: "Spria" },
  { value: "10", label: "Mortimer" },
];

/**
 * Notification types a group can send as plain text (no embed). Mirrors the
 * backend's `services/notification_text.PLAIN_TEXT_OPTIONS`; the backend test
 * tests/unit/test_notification_style.py holds the registries together.
 */
export const PLAIN_TEXT_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "drop", label: "Drops" },
  { value: "clog", label: "Collection logs" },
  { value: "pb", label: "Personal bests" },
  { value: "ca", label: "Combat achievements" },
  { value: "pet", label: "Pets" },
  { value: "level_up", label: "Levels and XP milestones" },
  { value: "milestone", label: "Kill count and rank milestones" },
  { value: "quest", label: "Quests" },
  { value: "diary", label: "Achievement diaries" },
  { value: "death", label: "Deaths" },
  { value: "slayer", label: "Slayer tasks" },
  { value: "pvp", label: "PvP" },
];

export const GROUP_CONFIG_FIELDS: ConfigField[] = [
  // --- Group profile ------------------------------------------------------
  // `group_name` is not a setting of its own — it is the group's actual name
  // (backend column `groups.group_name`, VARCHAR(30)). Saving it renames the
  // group everywhere: profile, leaderboards, search, Discord embeds, pretty URL.
  { key: "group_name", label: "Group name", category: "profile", type: "string", help: "Display name of the group. Renaming updates it everywhere — group page, leaderboards, search and Discord messages.", default: "", maxLength: 30 },
  { key: "group_description", label: "Description", category: "profile", type: "text", help: "Short description shown on the public group page.", default: "", maxLength: 255 },
  { key: "discord_url", label: "Discord invite URL", category: "profile", type: "string", help: "Public Discord invite shown on the group page.", default: "" },
  { key: "auto_set_member_nicknames", label: "Set member nicknames to their RSN", category: "profile", type: "boolean", help: "Sets members' server nicknames to their claimed RuneScape name. Turning this on renames everyone in this group who has already claimed an account, and anyone who claims one later (with /claim-rsn or on the website) is renamed as they do. The bot needs the Manage Nicknames permission, and its role must sit above the member's highest role. It can't rename the server owner.", default: false },
  {
    key: "member_nickname_format",
    label: "Nickname format",
    category: "profile",
    type: "select",
    help: "Used while the setting above is on. Main and alts puts the member's main account first, then their other accounts in this clan. Members pick their main in their account settings. Hidden accounts are never shown, and a name that doesn't fit Discord's 32 characters is left out. Changing this renames members who already claimed an account. Not used where GuildTracker sets the nicknames.",
    default: "rsn",
    options: [
      { value: "rsn", label: "RSN only" },
      { value: "main_alts", label: "Main | alts" },
    ],
  },

  // --- Discord channels ---------------------------------------------------
  // Notification routing reads the channel_id_to_post_* keys (backend
  // services/notification_service.py). Earlier *_channel_id names were dead
  // keys nothing consumed; backend migration web20a moved saved values over.
  // Channels that belong to one feature (deaths, Hall of Fame, recaps, Clan
  // Log, lootboard, manual review, the chat bridge) live in that feature's
  // category instead, so a feature is configured in one place.
  { key: "channel_id_to_post_loot", label: "Drops channel", category: "channels", type: "channel", help: "Channel where drop notifications are posted.", default: null },
  { key: "channel_id_to_post_levels", label: "Levels channel", category: "channels", type: "channel", help: "Channel for level-up notifications. Falls back to the drops channel when unset.", default: null },
  { key: "channel_id_to_post_pb", label: "Personal best channel", category: "channels", type: "channel", help: "Channel for personal-best notifications. Falls back to the drops channel when unset.", default: null },
  { key: "channel_id_to_post_ca", label: "Combat achievements channel", category: "channels", type: "channel", help: "Channel for combat-achievement notifications. Falls back to the drops channel when unset.", default: null },
  { key: "channel_id_to_post_pets", label: "Pets channel", category: "channels", type: "channel", help: "Channel for pet notifications. Falls back to the drops channel when unset.", default: null },
  { key: "channel_id_to_post_quests", label: "Quests channel", category: "channels", type: "channel", help: "Channel for quest-completion notifications. Falls back to the drops channel when unset.", default: null },
  { key: "channel_id_to_post_clog", label: "Collection log channel", category: "channels", type: "channel", help: "Channel for collection-log notifications. Falls back to the drops channel when unset.", default: null },
  { key: "channel_id_to_post_diaries", label: "Diaries channel", category: "channels", type: "channel", help: "Channel for achievement-diary notifications. Falls back to the drops channel when unset.", default: null },
  { key: "channel_id_to_post_kc", label: "KC milestones channel", category: "channels", type: "channel", help: "Channel for kill-count milestone notifications. Falls back to the drops channel when unset.", default: null },
  { key: "channel_id_to_post_ranks", label: "Rank milestones channel", category: "channels", type: "channel", help: "Channel for hiscores-rank milestone notifications. Falls back to the drops channel when unset.", default: null },
  { key: "announcements_channel_id", label: "Announcements channel", category: "channels", group: "Other channels", type: "channel", help: "Announcements you choose to post to Discord are sent to this channel.", default: null },
  { key: "activity_launch_channel", label: "Activity launcher channel", category: "channels", group: "Other channels", type: "channel", help: "Post an “Open DropTracker” card in this channel with a button that opens the in-Discord app. The bot keeps one card here and moves or removes it when you change this.", default: null },
  { key: "channel_id_to_send_logs", label: "Member log channel", category: "channels", group: "Other channels", type: "channel", help: "Channel where member join/leave log messages are posted. Leave unset to disable.", default: null },
  // Submit button (suggestion #198): members send an entry from a button
  // instead of remembering /submit — on the launcher card, on Submit cards
  // (components/submit-cards-card.tsx, not registry fields), or both.
  { key: "submit_on_launch_card", label: "Submit button on the launcher card", category: "channels", group: "Submit button", type: "boolean", help: "Add a Submit button to the Open DropTracker card, so members can send a drop, PB or other entry without a slash command.", default: false },

  // --- Notification style -------------------------------------------------
  // Read at send time (backend services/notification_text.py). Free for every group.
  {
    key: "language",
    label: "Bot language",
    category: "style",
    type: "select",
    help: "Language of the bot's posts in your server: notifications, event posts and boards. Text you wrote yourself (custom messages and embed designs) is sent as written. Item, NPC and boss names stay in English, as in game.",
    default: "en",
    options: [
      { value: "en", label: "English" },
      { value: "nl", label: "Nederlands" },
    ],
  },
  { key: "notification_pings", label: "Ping members", category: "style", type: "boolean", help: "Off: member names still show as mentions, but nobody gets a ping. This overrides each member's own ping setting. Roles you mention in your message text still get pinged.", default: true },
  { key: "show_account_type_icons", label: "Account type icon before names", category: "style", type: "boolean", help: "Show the member's game mode (ironman, hardcore, ultimate, group ironman) as an icon before their name in notifications. Only where Discord can draw it: the title, description, fields and message text, not an embed's author or footer line. Members on a normal account get no icon. To place the icon yourself instead, put {account_icon} in a custom design.", default: false },
  // Backend utils/display_kc.py.
  { key: "show_estimated_kc", label: "Show kill counts that may be inaccurate", category: "style", type: "boolean", help: "The game only announces a kill count for bosses. For other monsters we can show the count from the member's RuneLite Loot Tracker instead, marked with ~ (like ~6,262). It misses kills made on mobile or another computer, so it may be too low. Off: those posts leave the kill count out, unless the member has opened their Slayer log since logging in. Members need plugin version 6.1.35 or newer.", default: false },
  { key: "notifications_plain_text", label: "Send every notification as plain text", category: "style", type: "boolean", help: "Post a message line and the screenshot, without the embed. Covers drops, collection logs, personal bests and every other member notification. Your message text is used when you set one.", default: false, advanced: true },
  {
    key: "plain_text_notification_types",
    label: "Plain text for these types",
    category: "style",
    type: "multiselect",
    help: "Send only these types as plain text and keep the embed for the rest. Not used while the switch above is on.",
    default: "",
    advanced: true,
    options: PLAIN_TEXT_TYPE_OPTIONS,
  },
  // Backend services/combined_notifications.py.
  {
    key: "combine_notification_types",
    label: "Combine these into one post",
    category: "style",
    type: "multiselect",
    help: "Post a batch as one message instead of one per item. Drops: every item from one kill that passes your minimum goes in one post. Collection logs and combat achievements: the ones a member gets together go in one post. A combined post waits a few seconds for the rest of the batch. Your design shows the most valuable item (or highest tier task), and the full list is added as a field unless you place it yourself with {item_list} or {task_list}.",
    default: "",
    options: [
      { value: "drop", label: "Drops" },
      { value: "clog", label: "Collection logs" },
      { value: "ca", label: "Combat achievements" },
    ],
  },
  {
    key: "combined_drop_image",
    label: "Picture on a combined drop post",
    category: "style",
    type: "select",
    help: "All the kill's items drawn together, or only the most valuable one. The picture goes where the item's icon goes, so a design with its own thumbnail keeps it.",
    default: "items",
    options: [
      { value: "items", label: "All the items" },
      { value: "top", label: "Only the most valuable item" },
    ],
  },

  // --- Video clips --------------------------------------------------------
  // Backend db/clip_videos.py.
  { key: "post_clip_videos", label: "Add video clips to notifications", category: "clips", type: "boolean", help: "When a member records a clip with the DropTracker plugin, a short video of the moment is added to the post about a minute later. The video shows nearby players and their names, but no chat. Members choose in the plugin whether they record.", default: true, minPlugin: "6.1.50" },
  // Backend utils/clip_card.py.
  {
    key: "clip_video_layout",
    label: "Where the video and screenshot go",
    category: "clips",
    type: "select",
    help: "For posts that get a video clip. Video above: the screenshot stays where your design has it. Video inside: they trade places. Both above: neither is in the post. Switch button: the post shows one at a time, and a button under it swaps them for everyone. With the video inside or a switch button, the post is redrawn when the video arrives, so its fields are listed under each other. A post without a screenshot always gets its video above.",
    default: "video_above",
    options: [
      { value: "video_above", label: "Video above, screenshot in the post" },
      { value: "video_inside", label: "Screenshot above, video in the post" },
      { value: "both_above", label: "Both above the post" },
      { value: "switch_button", label: "One at a time, with a button to switch" },
    ],
  },
  { key: "clip_viewer_button", label: "Add a 3D viewer button", category: "clips", type: "boolean", help: "A button under the post that opens the clip in 3D on droptracker.io, where you can turn the camera. Anyone with the link can watch, without signing in. Other players' names and chat are hidden there. Turning this off leaves the button on posts that already have it.", default: true },

  // --- Drop notifications -------------------------------------------------
  // Defaults must match the backend processors' runtime fallbacks
  // (data/submissions/drop.py) so the editor never shows one behavior while
  // the bot does another.
  { key: "minimum_value_to_notify", label: "Minimum value to notify", category: "drops", type: "int", help: "Suppress drop notifications below this GP value.", default: 2500000, min: 0, unit: "gp" },
  { key: "only_send_messages_with_images", label: "Only send with images", category: "drops", type: "boolean", help: "Require a screenshot before posting a drop.", default: false, seasonalMirror: true },
  { key: "send_stacks_of_items", label: "Announce item stacks", category: "drops", type: "boolean", help: "Announce drops of stackable items (e.g. rune/coin stacks) when their total value passes the minimum.", default: false, seasonalMirror: true },

  // Split tracking: GP splits only. Point splitting is a separate setting
  // managed on the Points page (`point_sharing` / `point_sharing_method`).
  { key: "split_gp_tracking", label: "Split GP tracking", category: "drops", type: "boolean", help: "Track raid loot splits: members receive their share of a split drop's GP value instead of the receiver keeping the full amount. Point splitting is configured separately on the Points tab.", default: false },

  // Announce anything that awarded group points but wouldn't have been
  // announced by the group's other settings. Opt-in (default OFF): the default
  // point template awards for every clog/PB/CA, so a default-ON override
  // silently discarded the notify_* toggles of every paid group (2026-09-01).
  // Inert for groups without the point system. Not seasonal-mirrored: group
  // points are main-world only.
  { key: "notify_points_awarded", label: "Announce point awards", category: "drops", type: "boolean", help: "When your point system awards points for a submission that wouldn't be announced on its own — a drop below the minimum value, a notification type you've turned off, or a combat achievement below your tier minimum — announce it anyway. Off by default; with the default point rules this posts every collection log, personal best and combat achievement. Screenshot requirements still apply.", default: false, advanced: true },

  // Manual submissions (suggestion #45): the policy and its review channel.
  {
    key: "manual_submission_policy",
    label: "Manual submissions",
    category: "drops",
    group: "Manual submissions",
    type: "select",
    help: "How drops submitted manually on the website count for this group. They always count globally and for the player's other groups — this only controls this group's boards and notifications.",
    default: "allow",
    options: [
      { value: "allow", label: "Allow (count immediately)" },
      { value: "confirm", label: "Hold for admin approval" },
      { value: "authorized_only", label: "Authorized members only" },
      { value: "block", label: "Never count for this group" },
    ],
  },
  {
    key: "channel_id_to_post_manual_review",
    label: "Manual review channel",
    category: "drops",
    group: "Manual submissions",
    type: "channel",
    help: "Optional. Where to ping when a manual submission is held for approval (the \"Hold for admin approval\" policy). Leave unset to review only on the website.",
    default: null,
  },
  {
    key: "review_role_id",
    label: "Review staff role",
    category: "drops",
    group: "Manual submissions",
    type: "role",
    help: "Members with this Discord role can approve or reject submissions with the buttons on review messages. Group admins always can.",
    default: null,
  },

  // Members' own and the group's drop messages (backend db/member_messages.py).
  { key: "drop_message_variants", label: "Drop messages", category: "drops", group: "Drop messages", type: "messagelist", help: "Your own drop messages, one picked at random each time. Placeholders like {player_name}, {item_name}, {source}, {value}, {quantity} and {kill_count} are filled in. A message is skipped when one of its placeholders is blank, so you can write lines that only fit some drops. Leave empty for the default message. In a custom embed or a Components layout, place the picked message with {drop_message}.", default: "", advanced: true },
  { key: "drop_message_as_embed_description", label: "Show message inside the embed", category: "drops", group: "Drop messages", type: "boolean", help: "On: the picked message replaces the embed description (including a custom embed's). Off: it's sent as the plain message text above the embed.", default: false, advanced: true },
  { key: "allow_member_drop_messages", label: "Let members write their own drop message", category: "drops", group: "Drop messages", type: "boolean", help: "Members set their own message on the website, with /settings in Discord, or in the RuneLite plugin. A member's message is posted instead of yours, and members without one get yours. Review what members wrote, and block anyone, below.", default: false, advanced: true },

  // --- Achievement notifications ------------------------------------------
  // Everything a member unlocks rather than loots. Same runtime-fallback rule
  // as the drop toggles above.
  { key: "notify_clogs", label: "Notify collection logs", category: "achievements", group: "Collection log & pets", type: "boolean", help: "Post a notification on new collection-log slots.", default: true, seasonalMirror: true },
  // Suggestion #238 (backend utils/clog_collections.completed_page).
  {
    key: "clog_notify_mode",
    label: "Which collection log slots to post",
    category: "achievements",
    group: "Collection log & pets",
    type: "select",
    help: "Every new slot, only the slot that completes a collection log page, or completed pages plus notable slots (boss uniques, pets, jars, ornament kits, champion scrolls and the like). Completed pages are only spotted for members who have opened their collection log with the plugin since joining, or whose every slot on that page we saw them get.",
    default: "all",
    advanced: true,
    options: [
      { value: "all", label: "Every new slot" },
      { value: "completed", label: "Only completed pages" },
      { value: "completed_notable", label: "Completed pages and notable slots" },
    ],
  },
  { key: "clog_message_variants", label: "Collection log messages", category: "achievements", group: "Collection log messages", type: "messagelist", help: "Your own collection log messages, one picked at random each time. Placeholders like {player_name}, {item_name}, {source}, {kill_count}, {slots_unlocked}, {slots_total} and {completed_collection} (only on the slot that completes a page) are filled in. A message is skipped when one of its placeholders is blank, so you can write lines that only fit some collection log slots. Leave empty for the default message. In a custom embed or a Components layout, place the picked message with {clog_message}.", default: "", advanced: true },
  { key: "clog_message_as_embed_description", label: "Show message inside the embed", category: "achievements", group: "Collection log messages", type: "boolean", help: "On: the picked message replaces the embed description (including a custom embed's). Off: it's sent as the plain message text above the embed.", default: false, advanced: true },
  { key: "allow_member_clog_messages", label: "Let members write their own collection log message", category: "achievements", group: "Collection log messages", type: "boolean", help: "Members set their own message on the website, with /settings in Discord, or in the RuneLite plugin. A member's message is posted instead of yours, and members without one get yours. Review what members wrote, and block anyone, below.", default: false, advanced: true },
  { key: "notify_pets", label: "Notify pets", category: "achievements", group: "Collection log & pets", type: "boolean", help: "Post a notification on pet drops.", default: true, seasonalMirror: true },
  // Which duplicate pets are announced (backend utils/pet_notifications.py).
  // No stored row = "all", what every group did before this existed.
  {
    key: "notify_pet_duplicates",
    label: "Duplicate pets",
    category: "achievements",
    group: "Collection log & pets",
    type: "select",
    help: "Whether a pet the member already has is announced: every duplicate, none, or only the pets you choose.",
    default: "all",
    advanced: true,
    options: [
      { value: "all", label: "Every duplicate" },
      { value: "none", label: "Never" },
      { value: "selected", label: "Only pets I choose" },
    ],
    seasonalMirror: true,
  },
  { key: "notify_pet_duplicate_pets", label: "Announce duplicates of", category: "achievements", group: "Collection log & pets", type: "petlist", help: "The pets whose duplicates are announced when Duplicate pets is set to Only pets I choose.", default: "", seasonalMirror: true, advanced: true },
  { key: "notify_cas", label: "Notify combat achievements", category: "achievements", group: "Combat achievements", type: "boolean", help: "Post a notification on combat-achievement completions.", default: true, seasonalMirror: true },
  {
    key: "min_ca_tier_to_notify",
    label: "Minimum CA tier",
    category: "achievements",
    group: "Combat achievements",
    type: "select",
    help: "Lowest combat-achievement tier that triggers a notification.",
    default: "EASY",
    options: ["EASY", "MEDIUM", "HARD", "ELITE", "MASTER", "GRANDMASTER"].map((t) => ({
      value: t,
      label: t.charAt(0) + t.slice(1).toLowerCase(),
    })),
    seasonalMirror: true,
  },
  // Suggestion #269 (backend utils/ca_notify + services/ca_tiers.unlocked_tier).
  {
    key: "ca_notify_mode",
    label: "Which combat achievements to post",
    category: "achievements",
    group: "Combat achievements",
    type: "select",
    help: "Every task at or above the minimum tier, or only the task that takes a member into a new reward tier (for example \"has reached the Elite tier\"). With tier unlocks only, the minimum tier is the lowest reward tier to announce. Worked out from the points total the plugin reports, so manual submissions never count as a tier unlock.",
    default: "all",
    options: [
      { value: "all", label: "Every task at or above the minimum tier" },
      { value: "tier_unlocks", label: "Only reward tier unlocks" },
    ],
  },
  { key: "notify_quests", label: "Notify quests", category: "achievements", group: "Quests & diaries", type: "boolean", help: "Post a notification on quest completions.", default: false, seasonalMirror: true },
  { key: "notify_special_quests", label: "Notify special quests", category: "achievements", group: "Quests & diaries", type: "boolean", help: "Notify on milestone/special quests even when general quest notifications are off.", default: true, seasonalMirror: true },
  { key: "notify_diaries", label: "Notify achievement diaries", category: "achievements", group: "Quests & diaries", type: "boolean", help: "Post a notification on achievement-diary completions.", default: false, seasonalMirror: true },
  {
    key: "min_diary_tier_to_notify",
    label: "Minimum diary tier",
    category: "achievements",
    group: "Quests & diaries",
    type: "select",
    help: "Lowest achievement-diary tier that triggers a notification.",
    default: "EASY",
    options: ["EASY", "MEDIUM", "HARD", "ELITE"].map((t) => ({
      value: t,
      label: t.charAt(0) + t.slice(1).toLowerCase(),
    })),
    seasonalMirror: true,
  },
  // Slayer tasks: completions come from plugin 6.0.6+ and are recorded
  // whatever these say; they only decide what is announced. No stored
  // slayer_excluded_masters row means its default (Turael and Spria, the
  // backend's DEFAULT_EXCLUDED_MASTER_IDS); a saved "" means skip nobody.
  { key: "notify_slayer_tasks", label: "Notify slayer tasks", category: "achievements", group: "Slayer tasks", type: "boolean", help: "Post a notification when a member completes a slayer task.", default: false, seasonalMirror: true, advanced: true },
  {
    key: "slayer_excluded_masters",
    label: "Skip tasks from",
    category: "achievements",
    group: "Slayer tasks",
    type: "multiselect",
    help: "Tasks from these masters are not announced. By default that's Turael and Spria, whose tasks give no points and are mostly used to skip tasks from other masters.",
    default: "1,9",
    advanced: true,
    options: SLAYER_MASTER_OPTIONS,
  },
  { key: "channel_id_to_post_slayer", label: "Slayer channel", category: "achievements", group: "Slayer tasks", type: "channel", help: "Channel for slayer task notifications. Falls back to the drops channel when unset.", default: null, advanced: true },

  // --- Deaths ---------------------------------------------------------------
  // Death notifications get their own section: toggle, channel and the custom
  // message variants (suggestion: randomized clan-broadcast-style death lines).
  // death_message_variants is a JSON string array; it lives in LONG_VALUE_KEYS
  // on the backend so lists past 255 chars spill into long_value.
  { key: "notify_deaths", label: "Notify deaths", category: "deaths", type: "boolean", help: "Post a notification when a member dies.", default: false, seasonalMirror: true },
  { key: "notify_deaths_hardcore", label: "Always notify hardcore losses", category: "deaths", type: "boolean", help: "Post every death that costs a hardcore ironman their status or a hardcore group a life, wherever it happens and whatever it was worth. The Chambers of Xeric are safe for a hardcore ironman but cost a hardcore group a life. Off: hardcore members follow the same rules as everyone else.", default: true, seasonalMirror: true },
  { key: "channel_id_to_post_deaths", label: "Deaths channel", category: "deaths", type: "channel", help: "Channel for player-death notifications. Falls back to the drops channel when unset.", default: null },
  { key: "death_minimum_value", label: "Minimum value lost", category: "deaths", type: "int", help: "Only post deaths that cost at least this much GP, so deaths with nothing to lose (dying on purpose at the Chaos altar, say) stay out of the channel. 0 posts them all. Safe deaths follow their own switches instead, and hardcore losses always post unless you turn that off.", default: 0, min: 0, seasonalMirror: true },
  // Deaths that cost no items: one switch per sort (backend db/death_filter.py,
  // suggestion #313). The minimum value above never judges these.
  { key: "notify_deaths_raids", label: "Notify raid deaths", category: "deaths", group: "Safe deaths", type: "boolean", help: "Announce deaths in the Chambers of Xeric, Theatre of Blood and Tombs of Amascut. They cost no items, so the minimum value lost doesn't apply.", default: false, seasonalMirror: true },
  { key: "notify_deaths_raids_entry", label: "Notify entry mode raid deaths", category: "deaths", group: "Safe deaths", type: "boolean", help: "Announce deaths in entry mode raids. In the Tombs of Amascut this needs a plugin newer than 6.1.53; from an older one, an entry mode death counts as a normal raid death.", default: false, seasonalMirror: true },
  { key: "notify_deaths_gauntlet", label: "Notify Gauntlet deaths", category: "deaths", group: "Safe deaths", type: "boolean", help: "Announce deaths in the Gauntlet and the Corrupted Gauntlet.", default: false, seasonalMirror: true },
  { key: "notify_deaths_minigames", label: "Notify minigame deaths", category: "deaths", group: "Safe deaths", type: "boolean", help: "Announce deaths in minigames that cost nothing: Castle Wars, Soul Wars, Clan Wars, Barbarian Assault, Pest Control, Nightmare Zone and the like. Last Man Standing and the PK tutor have their own switches.", default: false, seasonalMirror: true },
  { key: "notify_deaths_lms", label: "Notify Last Man Standing deaths", category: "deaths", group: "Safe deaths", type: "boolean", help: "Announce deaths in Last Man Standing. Decided by this switch alone, so you can keep minigame deaths on and still leave LMS out.", default: false, seasonalMirror: true },
  { key: "notify_deaths_pk_tutor", label: "Notify PK tutor deaths", category: "deaths", group: "Safe deaths", type: "boolean", help: "Announce deaths at Pete Kayer's PK tutor. Members practising there can die dozens of times an hour, so this is off by default.", default: false, seasonalMirror: true, advanced: true },
  { key: "notify_deaths_safe", label: "Notify other safe deaths", category: "deaths", group: "Safe deaths", type: "boolean", help: "Announce the remaining deaths that cost nothing, such as in a player-owned house or the clan hall. The Inferno and Fight Caves always count as real deaths; mute those by blacklisting the region instead.", default: false, seasonalMirror: true },
  { key: "death_message_variants", label: "Death messages", category: "deaths", group: "Death messages", type: "messagelist", help: "Custom death messages, one picked at random per death — like the in-game clan broadcasts. Placeholders like {player_name}, {source}, {region_name} and {value_lost} are filled in. A message is skipped for a death that leaves one of its placeholders blank — no known killer, say, or no {value_lost} from a plugin older than 6.0.4. Leave empty for the default message. In a custom embed or a Components layout, put the picked message wherever you like with {death_message}.", default: "" },
  { key: "death_message_as_embed_description", label: "Show message inside the embed", category: "deaths", group: "Death messages", type: "boolean", help: "On: the picked message replaces the embed description (including a custom embed's). Off: it's sent as the plain message text above the embed.", default: false },
  // Members' own death messages (backend db/member_messages.py). Off by default:
  // it hands every member a line in the group's channel, which is the group's call.
  { key: "allow_member_death_messages", label: "Let members write their own death message", category: "deaths", group: "Death messages", type: "boolean", help: "Members set their own message on the website, with /settings in Discord, or in the RuneLite plugin. A member's message is posted instead of your death messages, and members without one get yours. It appears wherever your messages do. Review what members wrote, and block anyone, in Members' death messages below.", default: false },

  // --- Level notifications ------------------------------------------------
  { key: "notify_levels", label: "Notify levels", category: "levels", type: "boolean", help: "Master toggle for level-up, total-level milestone, and post-99 XP milestone notifications.", default: false, seasonalMirror: true },
  { key: "level_minimum_for_notifications", label: "Minimum level", category: "levels", group: "Skill level-ups", type: "int", help: "Only notify for skill levels at or above this value. Set to 99 (with the toggles below off) to only announce 99s.", default: 1, min: 1, max: 99 },
  { key: "level_increment", label: "Level increment", category: "levels", group: "Skill level-ups", type: "int", help: "Notify every N skill levels (1 = every level). Level 99 always notifies. In a multi-level jump, every crossed level is checked.", default: 1, min: 1, max: 99 },
  { key: "notify_virtual_levels", label: "Virtual levels (100+)", category: "levels", group: "Skill level-ups", type: "boolean", help: "Also notify for virtual level-ups above 99 (levels 100–126). Off = level 99 is the final level-up notification for a skill.", default: false },
  { key: "notify_combat_levels", label: "Combat level-ups", category: "levels", group: "Skill level-ups", type: "boolean", help: "Notify when a member's combat level increases. Combat levels ignore the minimum/increment filters above.", default: false },
  { key: "level_milestones", label: "Total level milestones", category: "levels", group: "Total level & XP milestones", type: "csv", help: "Comma-separated TOTAL levels that always notify (e.g. 1500,2000,2277).", default: "" },
  { key: "post99_xp_interval", label: "Post-99 XP interval", category: "levels", group: "Total level & XP milestones", type: "int", help: "After a skill reaches 99, notify every N XP (e.g. 25m = every 25M). Multiples of 1M; 0 disables.", default: 25000000, min: 0, unit: "xp" },

  // --- Milestones (KC + hiscores rank) ------------------------------------
  // KC milestones are fed from the plugin's per-kill KC reports, WOM-recognized
  // bosses only; rank milestones from the periodic WiseOldMan bulk-hiscores
  // sweep. Neither family has a seasonal mirror: drops.kill_count is main-world
  // only and WOM mirrors the main-game hiscores.
  { key: "notify_kc_milestones", label: "Notify KC milestones", category: "milestones", group: "Kill count", type: "boolean", help: "Master toggle for boss kill-count milestone notifications (first kill and every-Nth-kill).", default: false },
  { key: "notify_first_kc", label: "Announce first kills", category: "milestones", group: "Kill count", type: "boolean", help: "Announce a member's first kill of a boss. Only applies while KC milestones are enabled.", default: true },
  { key: "kc_milestone_interval", label: "KC milestone interval", category: "milestones", group: "Kill count", type: "int", help: "Announce every Nth kill of a boss (e.g. 100 or 1000). 0 disables interval announcements (first kills can still announce).", default: 100, min: 0, max: 50000 },
  { key: "notify_rank_milestones", label: "Notify rank milestones", category: "milestones", group: "Hiscores rank", type: "boolean", help: "Announce when a member's hiscores rank enters a configured threshold (e.g. top 10,000) on a boss, skill or clue tier. Checked periodically via WiseOldMan.", default: false },
  { key: "rank_milestone_thresholds", label: "Rank thresholds", category: "milestones", group: "Hiscores rank", type: "csv", help: "Comma-separated rank thresholds to announce on entering (e.g. 10000,5000,1000). Only the deepest newly-entered threshold announces.", default: "10000,5000,1000", advanced: true },
  { key: "rank_milestone_bosses", label: "Boss ranks", category: "milestones", group: "Hiscores rank", type: "boolean", help: "Include boss kill-count ranks in rank milestone checks.", default: true },
  { key: "rank_milestone_skills", label: "Skill ranks", category: "milestones", group: "Hiscores rank", type: "boolean", help: "Include skill XP ranks in rank milestone checks.", default: true },
  { key: "rank_milestone_clues", label: "Clue ranks", category: "milestones", group: "Hiscores rank", type: "boolean", help: "Include clue scroll completion ranks in rank milestone checks.", default: true },

  // --- Personal bests & Hall of Fame --------------------------------------
  // notify_pbs (PB notifications) is available to every group. The Hall of
  // Fame fields below are premium (entitlement: "hall_of_fame");
  // create_pb_embeds is the master switch the HOF bot keys off of.
  { key: "notify_pbs", label: "Notify personal bests", category: "pbs", type: "boolean", help: "Post personal-best notifications in Discord. Available to all groups.", default: true, seasonalMirror: true },
  // Which PBs a group posts (suggestion #239, backend utils/pb_notify_filter).
  { key: "pb_notify_top_ranks", label: "In the clan's top", category: "pbs", group: "Which personal bests to post", type: "int", help: "A personal best qualifies when it places in your clan's top this many for that boss and team size. 0 turns this off.", default: 0, min: 0, max: 100, advanced: true },
  { key: "pb_notify_global_top_ranks", label: "In the global top", category: "pbs", group: "Which personal bests to post", type: "int", help: "A personal best qualifies when it places in the top this many of everyone tracked for that boss and team size. 0 turns this off.", default: 0, min: 0, max: 1000, advanced: true },
  { key: "pb_notify_speed_tier", label: "Combat achievement speed time", category: "pbs", group: "Which personal bests to post", type: "select", help: "A personal best qualifies when it is at or under the speed target of this combat achievement tier (or a harder one) for that boss and team size. Bosses with no speed task at that level never qualify.", default: "none", options: [{ value: "none", label: "Off" }, { value: "elite", label: "Elite" }, { value: "master", label: "Master" }, { value: "grandmaster", label: "Grandmaster" }], advanced: true },
  { key: "pb_notify_match", label: "Post a personal best that meets", category: "pbs", group: "Which personal bests to post", type: "select", help: "With more than one of the conditions above turned on: post a personal best that meets any of them, or only one that meets all of them. With none turned on, every personal best qualifies.", default: "any", options: [{ value: "any", label: "Any condition" }, { value: "all", label: "Every condition" }], advanced: true },
  { key: "pb_notify_bosses", label: "Only these bosses", category: "pbs", group: "Which personal bests to post", type: "bosslist", help: "Only post personal bests at these bosses. Empty posts every boss.", default: "", advanced: true },
  { key: "pb_notify_team", label: "Team sizes", category: "pbs", group: "Which personal bests to post", type: "select", help: "Post solo times, group times, or both.", default: "any", options: [{ value: "any", label: "Solo and group" }, { value: "solo", label: "Solo only" }, { value: "group", label: "Group only" }], advanced: true },
  { key: "pb_notify_min_improvement", label: "Minimum improvement (seconds)", category: "pbs", group: "Which personal bests to post", type: "int", help: "Only post a personal best that beats the member's previous time by at least this many seconds. A member's first time at a boss is not held back by this. 0 turns this off.", default: 0, min: 0, max: 3600, advanced: true },
  { key: "pb_notify_skip_first", label: "Skip first times", category: "pbs", group: "Which personal bests to post", type: "boolean", help: "Don't post a member's first recorded time at a boss, only times that beat an earlier one.", default: false, advanced: true },
  { key: "pb_message_variants", label: "Personal best messages", category: "pbs", group: "Personal best messages", type: "messagelist", help: "Your own personal best messages, one picked at random each time. Placeholders like {player_name}, {boss}, {time}, {team_size} and {kill_count} are filled in. A message is skipped when one of its placeholders is blank, so you can write lines that only fit some personal bests. Leave empty for the default message. In a custom embed or a Components layout, place the picked message with {pb_message}.", default: "", advanced: true },
  { key: "pb_message_as_embed_description", label: "Show message inside the embed", category: "pbs", group: "Personal best messages", type: "boolean", help: "On: the picked message replaces the embed description (including a custom embed's). Off: it's sent as the plain message text above the embed.", default: false, advanced: true },
  { key: "allow_member_pb_messages", label: "Let members write their own personal best message", category: "pbs", group: "Personal best messages", type: "boolean", help: "Members set their own message on the website, with /settings in Discord, or in the RuneLite plugin. A member's message is posted instead of yours, and members without one get yours. Review what members wrote, and block anyone, below.", default: false, advanced: true },
  { key: "create_pb_embeds", label: "Enable Hall of Fame", category: "pbs", group: "Hall of Fame", type: "boolean", help: "Post and keep updated the Hall of Fame personal-best leaderboards in Discord. Turn this on, then choose the bosses and channel below.", default: false, entitlement: "hall_of_fame" },
  { key: "hof_individual_boss_messages", label: "Individual Hall of Fame messages", category: "pbs", group: "Hall of Fame", type: "boolean", help: "Post one Hall of Fame message per boss. When off, only the directory message is posted and members use its drop-down to view each boss's leaderboard.", default: false, entitlement: "hall_of_fame" },
  { key: "hof_group_awakened_bosses", label: "Show awakened bosses with their normal boss", category: "pbs", group: "Hall of Fame", type: "boolean", help: "Show awakened Duke Sucellus, The Leviathan, Vardorvis and The Whisperer times in the same Hall of Fame message as the normal boss, as an Awakened section. When off, each awakened boss is its own entry.", default: false, entitlement: "hall_of_fame", advanced: true },
  { key: "hof_show_directory", label: "Show the Hall of Fame directory", category: "pbs", group: "Hall of Fame", type: "boolean", help: "Post the directory message above and below the boss messages. Turn off to show only the boss messages. Only applies with individual Hall of Fame messages on; without them the directory is the whole Hall of Fame.", default: true, entitlement: "hall_of_fame", advanced: true },
  { key: "personal_best_embed_boss_list", label: "Hall of Fame bosses", category: "pbs", group: "Hall of Fame", type: "bosslist", help: "Bosses featured in the Hall of Fame. Empty = no bosses shown.", default: "", entitlement: "hall_of_fame" },
  { key: "number_of_pbs_to_display", label: "PBs to display", category: "pbs", group: "Hall of Fame", type: "int", help: "Top PB entries shown per team-size bracket in Hall of Fame messages.", default: 5, min: 1, max: 10, entitlement: "hall_of_fame" },
  { key: "channel_id_to_send_pb_embeds", label: "Hall of Fame channel", category: "pbs", group: "Hall of Fame", type: "channel", help: "Channel where the Hall of Fame leaderboards are posted.", default: null, entitlement: "hall_of_fame" },

  // --- Lootboard ----------------------------------------------------------
  // boardstyle: the full ~87-style catalog (GET /lootboard-styles) chosen via
  // the preview picker modal; the backend PATCH validates the id exists.
  {
    key: "loot_board_type",
    label: "Lootboard style",
    category: "board",
    type: "boardstyle",
    help: "Visual style of the generated lootboard. Browse the catalog with live previews.",
    default: "1",
  },
  { key: "lootboard_channel_id", label: "Lootboard channel", category: "board", type: "channel", help: "Channel where the lootboard image is posted/updated.", default: null },
  { key: "lootboard_message_id", label: "Lootboard message id", category: "board", type: "string", help: "Message the bot edits when reposting the board. Managed automatically.", default: null, managed: true },
  { key: "only_include_items_over_minimum", label: "Hide items below minimum value", category: "board", type: "boolean", help: "When on, the lootboard only shows items worth at least your Minimum value to notify. When off, every tracked item for your members appears, and player totals on the board follow the same rule. Discord drop announcements are unchanged.", default: false, seasonalMirror: true },
  { key: "use_dynamic_colors", label: "Dynamic colors", category: "board", type: "boolean", help: "Color item tiles by relative value.", default: true, advanced: true },
  { key: "use_gp_colors", label: "GP colors", category: "board", type: "boolean", help: "Use GP-value color thresholds on the board.", default: true },
  { key: "repost_lootboard", label: "Repost lootboard", category: "board", type: "boolean", help: "Repost (vs. edit) the board on each update.", default: false },
  { key: "seasonal_boards", label: "Seasonal boards", category: "board", type: "boolean", help: "When enabled, automatically use themed boards for holidays/seasons when made available globally.", default: false },

  // --- Monthly recaps -----------------------------------------------------
  { key: "recaps_enabled", label: "Post monthly recaps", category: "recaps", type: "boolean", help: "Post your clan's recap card on the 1st of each month, covering the month just ended. Every clan receives one card to begin with; turn this on to keep receiving them, or off to stop.", default: false },
  { key: "channel_id_to_post_recaps", label: "Recap channel", category: "recaps", type: "channel", help: "Where the monthly recap card is posted. Leave empty to use your lootboard channel.", default: null },
  { key: "recap_minimum_item_value", label: "Minimum item value", category: "recaps", type: "int", help: "Only count items worth at least this much GP each on your clan's recap card: its loot total, top items, top bosses, member ranking and drop of the month. 0 counts every item. To match a lootboard that hides items below your minimum value, use the same number here. Applies from the next card.", default: 0, min: 0, unit: "gp", advanced: true },
  { key: "recap_post_hour", label: "Post at (hour)", category: "recaps", type: "int", help: "Hour of the 1st, in the timezone below, to post the card. Defaults to 12 (midday) — the month closes at 00:00 UTC, which is the middle of the night for most people. A card can't exist before that close, so clans far enough ahead of UTC receive theirs at the first moment after it.", default: 12, min: 0, max: 23 },
  {
    key: "recap_review_mode",
    label: "Review before posting",
    category: "recaps",
    type: "select",
    help: "Post the card automatically, message your admins on Discord first so they can change it before it goes out, or hold it until an admin approves it.",
    default: "off",
    advanced: true,
    options: [
      { value: "off", label: "Post automatically" },
      { value: "notify", label: "Message admins first, then post" },
      { value: "approve", label: "Wait for an admin to approve" },
    ],
  },
  { key: "recap_timezone", label: "Timezone", category: "recaps", type: "string", help: "IANA timezone name, e.g. Europe/London. Set automatically from your browser the first time an admin opens this page; empty means UTC.", default: null },

  // --- Clan Log -----------------------------------------------------------
  { key: "clan_log_enabled", label: "Post a live Clan Log board", category: "clan_log", type: "boolean", help: "Keep a standing message in your Discord showing how far through every boss's uniques your clan is, edited automatically as members pull things. Your board is always on the website and available through /clan-log — this is only the Discord message.", default: false },
  { key: "clan_log_channel_id", label: "Clan Log channel", category: "clan_log", type: "channel", help: "Where the standing Clan Log message lives. Pick a channel of its own: the bot edits this message continuously, so it will bury conversation in a busy channel.", default: null },
  // Which window the standing message shows. Relative, so it follows the
  // calendar: "This year" is whatever year it is now.
  {
    key: "clan_log_period",
    label: "Clan Log period",
    category: "clan_log",
    type: "select",
    help: "Which time window the Discord message shows: everything your clan has ever obtained, this year only, or this month only. Year and month boards start over on the 1st (UTC).",
    default: "all",
    advanced: true,
    options: [
      { value: "all", label: "All time" },
      { value: "year", label: "This year" },
      { value: "month", label: "This month" },
    ],
  },
  // Which sections the board has. Stored as differences from the default.
  { key: "clan_log_sections", label: "Clan Log sections", category: "clan_log", type: "sectionlist", help: "Choose which collection log pages count towards your Clan Log. Bosses, raids and rare clue rewards are on by default; easier clues, minigames, skilling and other pages can be added.", default: "" },
  { key: "clan_log_message_id", label: "Clan Log message id", category: "clan_log", type: "string", help: "Message the bot edits when updating the board. Managed automatically.", default: null, managed: true },

  // --- Clan bank ------------------------------------------------------------
  { key: "bank_show_on_profile", label: "Show the clan bank on your group page", category: "bank", type: "boolean", help: "Show the bank balance and totals on your public group page once you've recorded something. Turn off to keep the bank visible to admins only.", default: true },
  { key: "bank_show_donors", label: "Show donor names", category: "bank", type: "boolean", help: "List top donors and recent bank activity by name on your group page. Turn off to show only the totals.", default: true },
  // In-game coffer sync (backend web144a): relayed coffer broadcasts become
  // bank rows. Turning it on also has plugin users relay the clan's broadcasts.
  { key: "bank_coffer_sync", label: "Sync the in-game clan coffer", category: "bank", type: "boolean", help: "Record coffer deposits and withdrawals from your in-game clan broadcasts automatically. Requires the clan chat name to be set and coffer broadcasts to be shown in game. Only lines seen while a clanmate with the DropTracker plugin is online are recorded, so record anything missed by hand.", default: false, advanced: true },
  {
    key: "bank_coffer_status",
    label: "Synced coffer entries",
    category: "bank",
    type: "select",
    help: "Whether synced coffer entries wait in the review queue or count straight away. Review is safer: the lines are relayed by clanmates' clients, not read from Jagex directly.",
    default: "pending",
    advanced: true,
    options: [
      { value: "pending", label: "Wait for review" },
      { value: "confirmed", label: "Count straight away" },
    ],
  },
  // Suggestion #160: the coffer caps at 50M, so clans withdraw to hold GP
  // elsewhere. On, synced withdrawals don't lower the balance (backend reads
  // it in web_api/routes/group_bank.py).
  { key: "bank_coffer_withdrawals_neutral", label: "Coffer withdrawals stay in the bank", category: "bank", type: "boolean", help: "Turn on if your admins take GP out of the coffer to hold it, since the coffer holds at most 50M. Synced withdrawals then show in the ledger without lowering the balance, and only payouts and event funding count as GP taken out. Each withdrawal counts as held by whoever made it, and the Holders list shows who has what. If held GP goes back into the coffer, mark that deposit as returned so it isn't counted twice.", default: false, advanced: true },
  // Discord (suggestion #230, backend services/group_bank_discord): a post per
  // confirmed entry, and a standing board message the core bot edits.
  { key: "bank_post_channel_id", label: "Bank activity channel", category: "bank", type: "channel", help: "Post a message here each time a donation is counted in the bank, from the coffer or recorded on the site. Nothing is posted until you set it. Entries you backdate more than a week aren't posted.", default: null, advanced: true },
  { key: "bank_post_outflows", label: "Also post GP taken out", category: "bank", type: "boolean", help: "Post withdrawals, payouts and GP moved into event prize pots to the bank activity channel too, not just donations.", default: false, advanced: true },
  { key: "bank_board_channel_id", label: "Bank board channel", category: "bank", type: "channel", help: "Keep one message here showing the bank balance, top donors and recent activity, updated as the bank changes. Pick a quiet channel, since the board is edited in place.", default: null, advanced: true },
  { key: "bank_board_message_id", label: "Bank board message id", category: "bank", type: "string", help: "Message the bot edits when updating the bank board. Managed automatically.", default: null, managed: true },
  // --- Points board (suggestion #256, backend services/points_board_discord) ---
  { key: "points_board_channel_id", label: "Points board channel", category: "points_board", type: "channel", help: "Keep one message here listing your top clan points earners, with a link to the full leaderboard, updated as points change. Needs your points system turned on. Pick a quiet channel, since the board is edited in place.", default: null, advanced: true },
  { key: "points_board_size", label: "Members shown", category: "points_board", type: "int", help: "How many places the board lists, from 3 to 25.", default: 10, min: 3, max: 25, advanced: true },
  {
    key: "points_board_period",
    label: "Points board period",
    category: "points_board",
    type: "select",
    help: "Which standings the board shows. Current season uses whichever leaderboard season is running now, and all-time while none is.",
    default: "season",
    advanced: true,
    options: [
      { value: "season", label: "Current season" },
      { value: "all", label: "All time" },
      { value: "month", label: "This month" },
      { value: "week", label: "This week" },
    ],
  },
  { key: "points_board_message_id", label: "Points board message id", category: "points_board", type: "string", help: "Message the bot edits when updating the points board. Managed automatically.", default: null, managed: true },

  // --- PvP ------------------------------------------------------------------
  // Player kills are tracked apart from drops (backend data/submissions/pvp.py):
  // their own standings, board and channel. Nothing posts until the PvP channel
  // is set, and it never falls back to the drops channel.
  { key: "channel_id_to_post_pvp", label: "PvP channel", category: "pvp", group: "Notifications", type: "channel", help: "Channel for PvP kills, and PvP deaths if you turn those on. Nothing is posted until you set it. PvP never uses the drops channel.", default: null },
  { key: "pvp_minimum_value_to_notify", label: "Minimum kill value to post", category: "pvp", group: "Notifications", type: "int", help: "Only post kills whose loot is worth at least this much GP. Every kill still counts on the standings and the PvP board.", default: 1000000, min: 0, advanced: true },
  { key: "pvp_notify_deaths", label: "Post PvP deaths", category: "pvp", group: "Notifications", type: "boolean", help: "Also post to the PvP channel when a member is killed by another player. Deaths in LMS and other PvP minigames are left out.", default: false, advanced: true },
  { key: "pvp_death_minimum_value", label: "Minimum value lost to post a PvP death", category: "pvp", group: "Notifications", type: "int", help: "Only post PvP deaths that cost at least this much GP. 0 posts them all.", default: 0, min: 0, advanced: true },
  { key: "pvp_count_member_kills", label: "Count kills on clanmates", category: "pvp", group: "What counts", type: "boolean", help: "Count kills where the victim is also in your group. Off by default, so members can't farm each other for the board.", default: false, advanced: true },
  { key: "pvp_same_victim_daily_limit", label: "Kills of one player that count per day", category: "pvp", group: "What counts", type: "int", help: "How many times a day killing the same player counts. Kills past this are still recorded but don't count or post.", default: 3, min: 1, max: 100, advanced: true },
  { key: "pvp_same_victim_unlimited", label: "No daily limit on kills of one player", category: "pvp", group: "What counts", type: "boolean", help: "Count every kill of the same player, however many there are in a day.", default: false, advanced: true },
  { key: "pvp_lootboard_channel_id", label: "PvP lootboard channel", category: "pvp", group: "PvP lootboard", type: "channel", help: "Channel where the PvP lootboard is posted and kept up to date. It shows only loot from player kills.", default: null, advanced: true },
  { key: "pvp_loot_board_type", label: "PvP lootboard style", category: "pvp", group: "PvP lootboard", type: "boardstyle", help: "Visual style of the PvP lootboard.", default: "1", advanced: true },
  { key: "pvp_repost_lootboard", label: "Repost PvP lootboard", category: "pvp", group: "PvP lootboard", type: "boolean", help: "Repost (vs. edit) the PvP board on each update.", default: false, advanced: true },
  { key: "pvp_lootboard_message_id", label: "PvP lootboard message id", category: "pvp", group: "PvP lootboard", type: "string", help: "Message the bot edits when updating the PvP board. Managed automatically.", default: null, managed: true },

  // --- Clan chat ------------------------------------------------------------
  // Clan broadcast tracking and the chat bridge both depend on the plugin
  // relaying in-game chat, and both key off the clan chat name. That shipped
  // in plugin v6.0, published on the Plugin Hub 2026-08-24, so the `comingSoon`
  // flags these keys carried are gone. Members still need to be on v6.0 and to
  // switch the relay on themselves.
  { key: "clan_chat_name", label: "Clan chat name", category: "clan_chat", type: "string", help: "Your in-game clan chat channel name, exactly as it appears in game. Required for clan broadcast tracking: relayed broadcasts only bind to this group when the relayer's clan matches this name.", default: "" },
  { key: "clan_broadcast_tracking", label: "Clan broadcast tracking", category: "clan_chat", group: "Broadcast tracking", type: "boolean", help: "Track drops, pets and collection log slots for members who don't run the plugin, parsed from in-game clan broadcast messages relayed by clanmates who do. Requires the clan chat name to be set. Members who show up in a broadcast are added to your group right away; the next WiseOldMan sync removes anyone who isn't in your WiseOldMan group. Chat-tracked entries are unverified, carry no screenshots, and never count toward events, points or splits.", default: false },
  { key: "clan_broadcast_notify_without_images", label: "Notify clan broadcasts without screenshots", category: "clan_chat", group: "Broadcast tracking", type: "boolean", help: "Relayed clan broadcasts never carry a screenshot, so leave this on if you use \"Only send messages with images\" — otherwise chat-tracked drops, personal bests, pets and collection log slots are recorded but never announced. Turn it off to keep those announcements out of your channels entirely.", default: true },
  { key: "clan_broadcast_min_value", label: "Clan broadcast minimum value", category: "clan_chat", group: "Broadcast tracking", type: "int", help: "Extra GP floor for chat-relayed drops: broadcasts below this are not recorded for this group at all. 0 records everything the clan's in-game broadcast threshold lets through.", default: 0, min: 0, unit: "gp" },
  { key: "clan_broadcast_guest_echo", label: "Show broadcasts to clan chat guests", category: "clan_chat", group: "Broadcast tracking", type: "boolean", help: "The game hides clan broadcasts (drops, pets, personal bests and the rest) from guests in your clan chat. With this on, broadcasts relayed by your members' plugins are shown in game to guests who run the plugin, so members' alts and visitors see them too. Needs the clan chat name plus broadcast tracking or the chat bridge, so members relay broadcasts.", default: false, advanced: true },
  { key: "clan_chat_bridge_enabled", label: "Clan chat bridge", category: "clan_chat", group: "Chat bridge", type: "boolean", help: "Two-way sync between your in-game clan chat and the bridge channel: game chat is mirrored into the channel, and channel messages appear in game for members running the plugin with the bridge enabled. Requires the clan chat name and a bridge channel.", default: false },
  { key: "channel_id_clan_chat_bridge", label: "Clan chat bridge channel", category: "clan_chat", group: "Chat bridge", type: "channel", help: "The Discord channel your in-game clan chat is mirrored to, and whose messages are relayed into the game. Anyone who can type in this channel can speak to the clan — restrict it accordingly.", default: null },
  { key: "clan_chat_relay_muted", label: "Show muted clanmates' chat", category: "clan_chat", group: "Chat bridge", type: "boolean", help: "Shows chat from clanmates the game has muted to members who use the plugin with the bridge on. A muted player's messages only appear on their own screen, so nobody else in the clan sees them. When their plugin relays a message that nobody else saw, it is shown in game to members with the plugin, with a muted icon by the name. It also appears in the bridge channel with the same icon. Only a player's own messages are relayed this way.", default: true, advanced: true },
  { key: "clan_chat_bridge_allowed_bots", label: "Bots allowed in the bridge", category: "clan_chat", group: "Chat bridge", type: "csv", help: "Bots or webhooks whose messages in the bridge channel also reach your clan in game. Off by default: leave this empty and bots are ignored. Enter Discord IDs separated by commas (up to 10), or use /clan-bridge allow-bot in your server, or right-click a bot's message and pick Apps, Allow in clan bridge. Anything an allowed bot posts in the bridge channel is shown to your clan.", default: "", advanced: true },

  // --- Voice channel counters ---------------------------------------------
  // The bot renames these voice channels every 10 minutes; see templateTokens.
  { key: "vc_to_display_monthly_loot", label: "Monthly loot voice channel", category: "voice", group: "Monthly loot", type: "channel", channelKind: "voice", help: "Voice channel renamed every 10 minutes to show the group's monthly loot total. Nobody needs to be able to talk in it — the name is the display. Give the bot Manage Channel on it.", default: null },
  { key: "vc_to_display_monthly_loot_text", label: "Monthly loot channel text", category: "voice", group: "Monthly loot", type: "string", help: "Template for the loot voice channel name. Placeholders: {month}, {gp_amount}.", default: "{month}: {gp_amount} gp", templateTokens: [{ token: "{month}", sample: "September" }, { token: "{gp_amount}", sample: "1.2B", required: true }] },
  { key: "vc_to_display_droptracker_users", label: "Member count voice channel", category: "voice", group: "Member count", type: "channel", channelKind: "voice", help: "Voice channel renamed every 10 minutes to show the group's tracked member count. Nobody needs to be able to talk in it — the name is the display. Give the bot Manage Channel on it.", default: null },
  { key: "vc_to_display_droptracker_users_text", label: "Member count channel text", category: "voice", group: "Member count", type: "string", help: "Template for the member-count voice channel name. Placeholder: {member_count}.", default: "{member_count} members", templateTokens: [{ token: "{member_count}", sample: "345", required: true }] },
  { key: "vc_to_display_bank_balance", label: "Clan bank voice channel", category: "voice", group: "Clan bank", type: "channel", channelKind: "voice", help: "Voice channel renamed every 10 minutes to show your clan bank balance, the same figure as the Bank tab. Nobody needs to be able to talk in it — the name is the display. Give the bot Manage Channel on it.", default: null },
  { key: "vc_to_display_bank_balance_text", label: "Clan bank channel text", category: "voice", group: "Clan bank", type: "string", help: "Template for the clan bank voice channel name. Placeholders: {gp_amount} (GP balance), {bonds} (bonds held, if you record them).", default: "Clan bank: {gp_amount} gp", templateTokens: [{ token: "{gp_amount}", sample: "67.35M", required: true }, { token: "{bonds}", sample: "12" }] },
  // GuildTracker link (backend dev-tracker #47): shown only while the clan has it.
  { key: "voice_points_enabled", label: "Award points for voice time", category: "guildtracker", group: "Voice time points", type: "boolean", help: "Give clan points for time members spend in your Discord voice channels. Time in the AFK channel never counts.", default: false },
  { key: "voice_points_per_hour", label: "Points per hour", category: "guildtracker", group: "Voice time points", type: "int", help: "Whole points for each hour of counted voice time. Shorter visits add up: three 20 minute visits make an hour.", default: 1, min: 0, max: 1000 },
  { key: "voice_points_daily_cap", label: "Daily limit per member", category: "guildtracker", group: "Voice time points", type: "int", help: "The most voice time points one member can earn in a day (UTC). 0 means no limit.", default: 0, min: 0, max: 100000 },
  { key: "voice_count_alone", label: "Count time alone", category: "guildtracker", group: "Voice time points", type: "boolean", help: "Count time a member spends in a voice channel with nobody else there. Bots don't count as company.", default: false },
  { key: "voice_count_deafened", label: "Count deafened time", category: "guildtracker", group: "Voice time points", type: "boolean", help: "Count time a member spends deafened.", default: true },
  { key: "voice_excluded_channels", label: "Channels that don't count", category: "guildtracker", group: "Voice time points", type: "csv", channelKind: "voice", help: "Voice channels where time never earns points.", default: "" },
  { key: "vc_join_to_create", label: "Join-to-create voice channel", category: "voice", group: "Join-to-create", type: "channel", channelKind: "voice", help: "Members who join this voice channel get their own temporary voice channel next to it and are moved into it. Anyone can join them there, and it is deleted once it is empty. On the hub's category, allow the DropTracker bot's role View Channel, Manage Channels, Connect, Move Members and Manage Permissions (or give it Administrator). If one is missing, the bot says which in the hub's chat.", default: null, advanced: true },
  { key: "vc_join_to_create_name", label: "Temporary channel name", category: "voice", group: "Join-to-create", type: "string", help: "Name for each temporary voice channel. Placeholders: {name}, the member's server name, and {number}, the room's slot (01, 02, ...) for generic names like \"Channel {number}\".", default: "{name}'s Channel", templateTokens: [{ token: "{name}", sample: "Zezima" }, { token: "{number}", sample: "01" }], advanced: true },

  // --- WiseOldMan & API ---------------------------------------------------
  { key: "auto_provision_members", label: "Auto-add WiseOldMan members", category: "integration", type: "boolean", help: "Creates DropTracker profiles ahead of time for everyone in this group's linked WiseOldMan group, so members join this group automatically the moment they install the plugin — instead of waiting up to an hour for the next member sync.", default: false },
  { key: "event_wom_reconciliation", label: "Event WiseOldMan tracking", category: "integration", type: "boolean", help: "During events, top up XP and boss KC task progress from WiseOldMan hiscores so members without the plugin still count. Never double-counts progress the plugin already tracked.", default: true, advanced: true },
  { key: "wom_verification_code", label: "WiseOldMan verification code", category: "integration", type: "password", help: "Your WiseOldMan group's verification code. Optional — lets DropTracker queue a group-wide WOM update when events start and end, keeping hiscores-based event progress fresh. Treat as a secret.", default: null },
  { key: "export_api_key", label: "Export API key", category: "integration", type: "string", help: "Per-group key used for on-demand WOM sync. Treat as a secret.", default: null },

  // --- Hardcore Worlds (web151a) -------------------------------------------
  { key: "track_hardcore_worlds", label: "Track Hardcore Worlds", category: "hardcore", type: "boolean", help: "Announce and track your members' Hardcore Worlds characters. A member links a hardcore character to their Discord with /claim-rsn, and it joins every group their main accounts are in.", default: false, advanced: true },
  { key: "share_hardcore_settings", label: "Use main settings for Hardcore Worlds", category: "hardcore", type: "boolean", help: "Hardcore Worlds submissions use your main notification settings, channels and boards. Turn this off to set them up separately on the Hardcore Worlds tab.", default: false, advanced: true },
];

/**
 * Fields with a `hardcore_` mirror besides every seasonal one: the drop
 * threshold, level minimum and the notification channels, so a group can send
 * Hardcore Worlds to channels of its own. Mirrors the backend's
 * HARDCORE_MIRROR_KEYS (web_api/config_registry.py).
 */
export const HARDCORE_MIRROR_KEYS: readonly string[] = [
  "minimum_value_to_notify",
  "level_minimum_for_notifications",
  "channel_id_to_post_loot",
  "channel_id_to_post_levels",
  "channel_id_to_post_pb",
  "channel_id_to_post_ca",
  "channel_id_to_post_pets",
  "channel_id_to_post_quests",
  "channel_id_to_post_clog",
  "channel_id_to_post_diaries",
  "channel_id_to_post_deaths",
  "channel_id_to_post_slayer",
];
for (const field of GROUP_CONFIG_FIELDS) {
  if (field.seasonalMirror || HARDCORE_MIRROR_KEYS.includes(field.key)) field.hardcoreMirror = true;
}

export const SEASONAL_PREFIX = "seasonal_";
export const HARDCORE_PREFIX = "hardcore_";

/** All effective keys, including seasonal and hardcore mirrors. */
export function allConfigKeys(): string[] {
  const keys = GROUP_CONFIG_FIELDS.map((f) => f.key);
  const seasonal = GROUP_CONFIG_FIELDS.filter((f) => f.seasonalMirror).map(
    (f) => `${SEASONAL_PREFIX}${f.key}`,
  );
  const hardcore = GROUP_CONFIG_FIELDS.filter((f) => f.hardcoreMirror).map(
    (f) => `${HARDCORE_PREFIX}${f.key}`,
  );
  return [...keys, ...seasonal, ...hardcore];
}

export function getConfigField(key: string): ConfigField | undefined {
  // Exact match first: some real keys (e.g. `seasonal_boards`) legitimately
  // start with the seasonal prefix and must not be treated as a mirror.
  const exact = GROUP_CONFIG_FIELDS.find((f) => f.key === key);
  if (exact) return exact;
  if (key.startsWith(SEASONAL_PREFIX)) {
    const base = key.slice(SEASONAL_PREFIX.length);
    return GROUP_CONFIG_FIELDS.find((f) => f.key === base);
  }
  if (key.startsWith(HARDCORE_PREFIX)) {
    const base = key.slice(HARDCORE_PREFIX.length);
    return GROUP_CONFIG_FIELDS.find((f) => f.key === base && f.hardcoreMirror);
  }
  return undefined;
}

// Limits for `messagelist` fields, shared by the editor widget and the Zod
// schema below; the backend registry's coerce_to_storage enforces the same.
export const MESSAGE_LIST_MAX_ENTRIES = 100;
export const MESSAGE_LIST_MAX_ENTRY_LENGTH = 200;
// Room for a full list of max-length entries plus JSON quoting.
export const MESSAGE_LIST_MAX_RAW_LENGTH = 24000;
// Message content pings for real (embed text doesn't), so mention syntax is
// rejected outright rather than relying on the placement checkbox's state.
export const MESSAGE_LIST_MENTION_RE = /@everyone|@here|<@[&!]?\d+>/;

/**
 * The web app's translator (apps/web/lib/i18n `Translator`), described
 * structurally because that module can't be imported here.
 */
type IssueTranslator = (english: string, vars?: Record<string, string | number>) => string;

/** `t(english, vars)` when given a translator, else the English filled in. */
function sayIssue(t: IssueTranslator | undefined, english: string, vars?: Record<string, string | number>): string {
  if (t) return t(english, vars);
  return vars ? english.replace(/\{(\w+)\}/g, (whole, k: string) => (k in vars ? String(vars[k]) : whole)) : english;
}

/**
 * Validation errors for a `messagelist` raw value, or null when valid.
 * "" (unset) is valid; otherwise the value must be a JSON array of
 * non-blank strings within the entry count/length limits, with no
 * Discord mention syntax. Pass the web translator `t` for the reader's
 * language; without it the messages are English.
 */
export function messageListIssue(raw: string, t?: IssueTranslator): string | null {
  if (raw === "") return null;
  if (raw.length > MESSAGE_LIST_MAX_RAW_LENGTH) return sayIssue(t, "Message list is too large.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return sayIssue(t, "Message list must be a JSON array of strings.");
  }
  if (!Array.isArray(parsed) || parsed.some((e) => typeof e !== "string")) {
    return sayIssue(t, "Message list must be a JSON array of strings.");
  }
  if (parsed.length > MESSAGE_LIST_MAX_ENTRIES) {
    return sayIssue(t, "At most {max} messages.", { max: MESSAGE_LIST_MAX_ENTRIES });
  }
  for (const entry of parsed as string[]) {
    if (entry.trim().length === 0) return sayIssue(t, "Messages can't be blank.");
    if (entry.length > MESSAGE_LIST_MAX_ENTRY_LENGTH) {
      return sayIssue(t, "Each message must be at most {max} characters.", { max: MESSAGE_LIST_MAX_ENTRY_LENGTH });
    }
    if (MESSAGE_LIST_MENTION_RE.test(entry)) {
      return sayIssue(t, "Messages can't contain @everyone, @here or Discord mentions.");
    }
  }
  return null;
}

/** The option values a stored `multiselect` value holds ("" = none). */
export function parseMultiselect(raw: string): string[] {
  return raw
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

/**
 * The stored form of a `multiselect` choice: the chosen values in option
 * order, comma-separated. Matches the backend's coerce_multiselect, so a
 * value the editor writes reads back unchanged.
 */
export function formatMultiselect(field: ConfigField, chosen: Iterable<string>): string {
  const picked = new Set(chosen);
  return (field.options ?? [])
    .map((o) => o.value)
    .filter((v) => picked.has(v))
    .join(",");
}

/**
 * Pet names from a stored `petlist` value (a JSON array; "" = none), or null
 * when it isn't one. The backend checks the names against its pet catalog.
 */
export function parsePetList(raw: string): string[] | null {
  if (raw.trim() === "") return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.some((n) => typeof n !== "string")) return null;
    return parsed as string[];
  } catch {
    return null;
  }
}

/** The stored form of a `petlist` choice: a sorted JSON array, "" for none. */
export function formatPetList(names: Iterable<string>): string {
  const unique = [...new Set([...names].map((n) => n.trim()).filter(Boolean))].sort();
  return unique.length ? JSON.stringify(unique) : "";
}

/** A stored `sectionlist` value: "" or comma-separated "+slug" / "-slug". */
const SECTION_LIST_RE = /^$|^[+-][a-z0-9_]{1,64}(,[+-][a-z0-9_]{1,64})*$/;
const SECTION_LIST_MAX_LENGTH = 8000;

/** Per-field Zod validator derived from the registry. */
function fieldSchema(f: ConfigField): z.ZodTypeAny {
  switch (f.type) {
    case "boolean":
      return z.boolean();
    case "int": {
      let s = z.number().int();
      if (f.min != null) s = s.min(f.min);
      if (f.max != null) s = s.max(f.max);
      return s;
    }
    case "select":
      return z.enum((f.options ?? []).map((o) => o.value) as [string, ...string[]]);
    case "multiselect": {
      const allowed = new Set((f.options ?? []).map((o) => o.value));
      return z
        .string()
        .refine((raw) => parseMultiselect(raw).every((v) => allowed.has(v)), {
          message: "Unknown option.",
        });
    }
    case "role":
      return z.union([z.literal(""), z.string().regex(/^\d{15,21}$/, "Pick a role.")]);
    case "channel":
    case "string":
    case "text":
    case "csv":
    case "bosslist":
    case "boardstyle": {
      // A declared maxLength means "trimmed, bounded string" — matches the
      // backend registry's coerce_to_storage.
      if (f.maxLength != null) return z.string().trim().max(f.maxLength);
      return z.string();
    }
    case "sectionlist":
      return z
        .string()
        .max(SECTION_LIST_MAX_LENGTH)
        .regex(SECTION_LIST_RE, "Must be a list of sections.");
    case "petlist":
      return z
        .string()
        .max(MESSAGE_LIST_MAX_RAW_LENGTH)
        .refine((raw) => raw === "" || parsePetList(raw) !== null, {
          message: "Must be a list of pet names.",
        });
    case "messagelist":
      return z.string().max(MESSAGE_LIST_MAX_RAW_LENGTH).superRefine((raw, ctx) => {
        const issue = messageListIssue(raw);
        if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue });
      });
    default:
      return z.string();
  }
}

/**
 * Partial Zod schema for a config PATCH: every key optional and nullable, so the
 * editor can send only changed fields. Seasonal mirrors reuse their base
 * validator.
 */
export const GroupConfigPatchSchema: z.ZodTypeAny = z.object(
  Object.fromEntries(
    allConfigKeys()
      .filter((key) => !getConfigField(key)?.managed)
      .map((key) => {
        const field = getConfigField(key)!;
        return [key, fieldSchema(field).nullable().optional()];
      }),
  ),
);

export type GroupConfigPatch = Record<string, string | number | boolean | null | undefined>;

/** Standing boards the settings page can re-post (POST /groups/{id}/boards/{board}/repost). */
export type RepostBoard = "lootboard" | "pvp_lootboard" | "clan_log" | "bank_board" | "points_board";
