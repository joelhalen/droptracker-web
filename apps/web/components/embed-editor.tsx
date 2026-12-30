"use client";

/**
 * Custom Discord embed builder (custom_embeds entitlement). One template per
 * notification type; edits are previewed live in a Discord-styled panel with
 * placeholders substituted by sample data. Saving goes through the
 * `saveGroupEmbedAction` Server Action (auth + entitlement re-checked there
 * and again in the Web API).
 *
 * Two scopes share it:
 *  - group:     a group's own templates, falling back to the site defaults.
 *  - defaults:  the site-wide templates themselves (staff, /admin/embeds).
 *    "Custom" is then the stored default and "default" the embed built in
 *    code behind it — which only quest, death, diary, slayer and the two PvP
 *    types have, so only those can be reverted.
 *
 * A group normally sees it inside notification-editor.tsx (`embedded`), which
 * owns the type picker and the choice between this editor and the components
 * one. Edits are kept per type, so looking at another type, or at the other
 * format, never drops them.
 */
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  EMBED_CONTENT_MAX,
  EMBED_CONTENT_TYPES,
  EMBED_PLAIN_TEXT_OPTION,
  EMBED_TYPES,
  EMBED_TYPE_LABELS,
  MASS_MENTION_RE,
  isPlainTextEmbedType,
  type EmbedType,
  type PlainTextChoice,
  type GroupEmbed,
  type GroupEmbedInput,
  type GroupEmbedsResponse,
  type NotificationFooters,
  TESTABLE_EMBED_TYPES,
} from "@droptracker/api-types";
import {
  resetGroupEmbedAction,
  saveGroupEmbedAction,
  sendTestEmbedAction,
  setEmbedTypeTextOnlyAction,
} from "@/app/(site)/(admin)/groups/[id]/embeds/actions";
import {
  resetEmbedDefaultAction,
  saveEmbedDefaultAction,
} from "@/app/(site)/(admin)/admin/embeds/actions";
import {
  flattenTitleMarkdown,
  isBlockLine,
  previewLines,
  sampleIconFor,
  splitCodeBlocks,
  spreadMultiline,
  tidyTitle,
  type PreviewLineMarkup,
} from "@/lib/embeds";
import { getErrorMessage } from "@/lib/errors";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";
import { DeliveryStatus } from "@/components/message-style";
import { DEATH_EMBED_PLACEHOLDERS } from "@/lib/death-placeholders";
import { defaultReach, type DefaultUsage } from "@/lib/notification-defaults";
import { resolveFooter } from "@/lib/notification-footers";
import { Alert, Button, Card, Checkbox, Input, Textarea } from "@/components/ui";
import { msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";

export type EmbedEditorScope =
  | { kind: "group"; groupId: number }
  | { kind: "defaults"; usage: Partial<Record<EmbedType, DefaultUsage>> };

/* ------------------------------------------------------------------ */
/* Placeholder documentation — mirrors what the notification service    */
/* actually substitutes per type (disc services/notification_service).  */
/* ------------------------------------------------------------------ */
type PlaceholderDoc = { token: string; help: string; sample: string };

const COMMON_MEDIA: PlaceholderDoc[] = [
  { token: "{image_url}", help: msg("Screenshot URL (when submitted)"), sample: "" },
  { token: "{video_url}", help: msg("Video URL (when submitted)"), sample: "" },
  { token: "{video_link}", help: msg("Markdown link to the video"), sample: "" },
];

/** Message text only: a mention inside an embed never pings. */
const PLAYER_MENTION: PlaceholderDoc = {
  token: "{player_mention}",
  help: msg("Pings the player (when their settings allow it), then links their profile"),
  sample: "@RuneLite Ron ([RuneLite Ron](https://www.droptracker.io/players/1))",
};

// Empty sample for the reason {item_emoji}'s is; see TOKEN_SAMPLE_ICONS.
const ACCOUNT_ICON: PlaceholderDoc = {
  token: "{account_icon}",
  help: msg("The player's game-mode icon (ironman helmets). Empty for a normal account"),
  sample: "",
};

const PLUGIN_VERSION: PlaceholderDoc = {
  token: "{plugin_version}",
  help: msg("RuneLite plugin version that submitted the event (empty if unknown)"),
  sample: "5.4.0",
};

const PET_PLACEHOLDERS: PlaceholderDoc[] = [
  { token: "{player_name}", help: msg("Player who received the pet (links to their profile)"), sample: "[RuneLite Ron](https://www.droptracker.io/players/1)" },
  { token: "{player_name_plain}", help: msg("Player who received the pet, with no profile link"), sample: "RuneLite Ron" },
  { token: "{pet_name}", help: msg("Pet name"), sample: "Pet zilyana" },
  // Empty sample for the reason {item_emoji}'s is; see TOKEN_SAMPLE_ICONS.
  { token: "{pet_emoji}", help: msg("The pet's own icon"), sample: "" },
  { token: "{source}", help: msg("Where the pet came from"), sample: "Commander Zilyana" },
  { token: "{npc_name}", help: msg("NPC name"), sample: "Commander Zilyana" },
  { token: "{killcount}", help: msg("Kill count at the pet"), sample: "1,432" },
  { token: "{milestone}", help: msg("Milestone text"), sample: "1,432 kills" },
  { token: "{duplicate}", help: msg("Whether it's a duplicate"), sample: "No" },
  { token: "{previously_owned}", help: msg("Whether previously owned"), sample: "No" },
  ACCOUNT_ICON,
  PLUGIN_VERSION,
  ...COMMON_MEDIA,
];

const PLACEHOLDERS: Record<EmbedType, PlaceholderDoc[]> = {
  drop: [
    { token: "{drop_message}", help: msg("The drop message: the member's own if your group allows those, else one of your drop messages, else a sentence naming the drop"), sample: "**RuneLite Ron** received **Abyssal whip** (`2.5M`) from **Abyssal demon**" },
    { token: "{player_name}", help: msg("Player who received the drop (links to their profile)"), sample: "[RuneLite Ron](https://www.droptracker.io/players/1)" },
    { token: "{player_name_plain}", help: msg("Player who received the drop, with no profile link"), sample: "RuneLite Ron" },
    { token: "{item_name}", help: msg("Item name. Links to the wiki only in the title; use {item_link} anywhere else"), sample: "Abyssal whip" },
    { token: "{item_link}", help: msg("Item name linked to its wiki page"), sample: "[Abyssal whip](https://oldschool.runescape.wiki/w/Abyssal_whip)" },
    // Sample is empty on purpose: the value is a Discord custom emoji, which
    // only Discord can draw. The preview renders TOKEN_SAMPLE_ICONS instead.
    {
      token: "{item_emoji}",
      help: msg("The item's own icon. Around 1,450 of the most-received items have one; the rest show nothing"),
      sample: "",
    },
    { token: "{item_id}", help: msg("OSRS item id (icon URLs)"), sample: "4151" },
    { token: "{item_value}", help: msg("GE value of a single item"), sample: "1,624,461" },
    { token: "{quantity}", help: msg("Quantity received"), sample: "1" },
    { token: "{total_value}", help: msg("Stack value (value × quantity)"), sample: "1,624,461" },
    // Combined posts (combine_notification_types): blank on a single drop.
    { token: "{item_list}", help: msg("Combined posts only: every item in the post with its value. Without it the list is added as a field"), sample: "[Twisted bow](https://oldschool.runescape.wiki/w/Twisted_bow) (`1.2B`)\n[Dexterous prayer scroll](https://oldschool.runescape.wiki/w/Dexterous_prayer_scroll) (`22.4M`)" },
    { token: "{item_count}", help: msg("Combined posts only: how many items the post holds"), sample: "2" },
    { token: "{combined_value}", help: msg("Combined posts only: the value of the items in the post"), sample: "1.22B" },
    { token: "{loot_value}", help: msg("Combined posts only: the whole kill's loot, counting items below your minimum"), sample: "1.23B" },
    { token: "{item_rarity}", help: msg("The item's drop rate from this source, from the wiki drop table. A field or line holding it is left out when there is no clear rate (raids and clue caskets have none)"), sample: "1 in 512 (0.195%)" },
    { token: "{npc_name}", help: msg("NPC / source name"), sample: "Abyssal demon" },
    { token: "{npc_link}", help: msg("NPC / source linked to its wiki page"), sample: "[Abyssal demon](https://oldschool.runescape.wiki/w/Abyssal_demon)" },
    { token: "{npc_id}", help: msg("NPC id"), sample: "415" },
    { token: "{kill_count}", help: msg("Kill count at the drop (if tracked)"), sample: "1,204" },
    { token: "{team_size}", help: msg("Team size for the kill, on raids and group bosses. A field or line holding it is left out everywhere else. ~ means it was counted from the players nearby"), sample: "3" },
    { token: "{month_name}", help: msg("Current month name"), sample: "July" },
    { token: "{player_total_month}", help: msg("Player's loot total this month"), sample: "48.2M" },
    { token: "{group_total_month}", help: msg("Group's loot total this month"), sample: "1.2B" },
    { token: "{global_rank}", help: msg("Player's global rank"), sample: "142" },
    { token: "{group_rank}", help: msg("Player's rank within the group"), sample: "3" },
    { token: "{group_to_group_rank}", help: msg("Group's rank vs other groups"), sample: "17" },
    { token: "{user_count}", help: msg("Tracked members in the group"), sample: "86" },
    { token: "{group_points_awarded}", help: msg("Group points awarded (if enabled)"), sample: "12" },
    { token: "{group_points_receiver_total}", help: msg("Receiver's point total"), sample: "340" },
    ACCOUNT_ICON,
  PLUGIN_VERSION,
    ...COMMON_MEDIA,
  ],
  clog: [
    { token: "{clog_message}", help: msg("The collection log message: the member's own if your group allows those, else one of your collection log messages, else a sentence naming the item"), sample: "**RuneLite Ron** added **Tanzanite fang** to their collection log" },
    { token: "{player_name}", help: msg("Player who filled the log slot (links to their profile)"), sample: "[RuneLite Ron](https://www.droptracker.io/players/1)" },
    { token: "{player_name_plain}", help: msg("Player who filled the log slot, with no profile link"), sample: "RuneLite Ron" },
    { token: "{item_name}", help: msg("New collection log item. Links to the wiki only in the title; use {item_link} anywhere else"), sample: "Dragon warhammer" },
    { token: "{item_link}", help: msg("New collection log item linked to its wiki page"), sample: "[Dragon warhammer](https://oldschool.runescape.wiki/w/Dragon_warhammer)" },
    {
      token: "{item_emoji}",
      help: msg("The item's own icon. Around 1,450 of the most-received items have one; the rest show nothing"),
      sample: "",
    },
    { token: "{item_id}", help: msg("OSRS item id"), sample: "13576" },
    { token: "{item_rarity}", help: msg("The item's drop rate from its source, from the wiki drop table. A field or line holding it is left out when there is no clear rate (raids and clue caskets have none)"), sample: "1 in 5,000 (0.02%)" },
    { token: "{collection_name}", help: msg("Collection the item belongs to"), sample: "Lizardman Shamans" },
    { token: "{completed_collection}", help: msg("The collection log page this slot completed (blank unless it was the last slot on the page)"), sample: "Royal Titans" },
    { token: "{npc_name}", help: msg("NPC / source name"), sample: "Lizardman shaman" },
    { token: "{npc_link}", help: msg("NPC / source linked to its wiki page (empty when unknown)"), sample: "[Lizardman shaman](https://oldschool.runescape.wiki/w/Lizardman_shaman)" },
    { token: "{kc_received}", help: msg("Kill count when received"), sample: "412" },
    { token: "{slots_unlocked}", help: msg("Collection log slots filled, counting this one (empty if the plugin could not read it)"), sample: "813" },
    { token: "{slots_total}", help: msg("Collection log slots in the game"), sample: "1,612" },
    { token: "{item_list}", help: msg("Combined posts only: every new slot in the post. Without it the list is added as a field"), sample: "[Dragon warhammer](https://oldschool.runescape.wiki/w/Dragon_warhammer) (Lizardman shaman)\n[Xerician fabric](https://oldschool.runescape.wiki/w/Xerician_fabric) (Lizardman shaman)" },
    { token: "{item_count}", help: msg("Combined posts only: how many slots the post holds"), sample: "2" },
    { token: "{player_loot_month}", help: msg("Player's loot total this month"), sample: "48.2M" },
    { token: "{total_tracked}", help: msg("Tracked members in the group"), sample: "86" },
    ACCOUNT_ICON,
  PLUGIN_VERSION,
    ...COMMON_MEDIA,
  ],
  pb: [
    { token: "{pb_message}", help: msg("The personal best message: the member's own if your group allows those, else one of your personal best messages, else a sentence naming the time"), sample: "**RuneLite Ron** set a new personal best at **Vorkath**: **1:02.40**" },
    { token: "{player_name}", help: msg("Player who set the personal best (links to their profile)"), sample: "[RuneLite Ron](https://www.droptracker.io/players/1)" },
    { token: "{player_name_plain}", help: msg("Player who set the personal best, with no profile link"), sample: "RuneLite Ron" },
    { token: "{npc_name}", help: msg("Boss / raid name"), sample: "Theatre of Blood" },
    { token: "{npc_id}", help: msg("NPC id"), sample: "10852" },
    { token: "{personal_best}", help: msg("New personal best time"), sample: "14:23.4" },
    { token: "{team_size}", help: msg("Team size for the kill"), sample: "4" },
    { token: "{speed_tier}", help: msg("The hardest combat achievement speed tier the time meets (Elite, Master or Grandmaster; empty when none)"), sample: "Grandmaster" },
    { token: "{global_rank}", help: msg("Rank on the global PB board"), sample: "58" },
    { token: "{total_ranked_global}", help: msg("Players ranked globally"), sample: "4,120" },
    { token: "{group_rank}", help: msg("Rank within the group"), sample: "1" },
    { token: "{total_ranked_group}", help: msg("Group members ranked"), sample: "22" },
    ACCOUNT_ICON,
  PLUGIN_VERSION,
    ...COMMON_MEDIA,
  ],
  ca: [
    { token: "{player_name}", help: msg("Player who completed the task (links to their profile)"), sample: "[RuneLite Ron](https://www.droptracker.io/players/1)" },
    { token: "{player_name_plain}", help: msg("Player who completed the task, with no profile link"), sample: "RuneLite Ron" },
    { token: "{task_name}", help: msg("Combat achievement task"), sample: "Perfect Zulrah" },
    { token: "{task_tier}", help: msg("Tier of the completed task"), sample: "Elite" },
    { token: "{points_awarded}", help: msg("Points from this task"), sample: "4" },
    { token: "{total_points}", help: msg("Player's total CA points"), sample: "2,085" },
    { token: "{current_tier}", help: msg("Player's current CA tier"), sample: "Master" },
    { token: "{next_tier}", help: msg("Next CA tier"), sample: "Grandmaster" },
    { token: "{next_tier_points}", help: msg("Points required for the next tier"), sample: "2,672" },
    { token: "{points_left}", help: msg("Points still needed"), sample: "587" },
    { token: "{progress}", help: msg("Percent toward the next tier (add your own %)"), sample: "19.81" },
    { token: "{task_list}", help: msg("Combined posts only: every task in the post with its tier and points. Without it the list is added as a field"), sample: "[Perfect Zulrah](https://oldschool.runescape.wiki/w/Perfect_Zulrah) (Elite, `4` pts)\n[Zulrah Veteran](https://oldschool.runescape.wiki/w/Zulrah_Veteran) (Medium, `2` pts)" },
    { token: "{task_count}", help: msg("Combined posts only: how many tasks the post holds"), sample: "2" },
    ACCOUNT_ICON,
  PLUGIN_VERSION,
    ...COMMON_MEDIA,
  ],
  pet: PET_PLACEHOLDERS,
  pet_dupe: PET_PLACEHOLDERS,
  level_up: [
    { token: "{player_name}", help: msg("Player who leveled up (links to their profile)"), sample: "[RuneLite Ron](https://www.droptracker.io/players/1)" },
    { token: "{player_name_plain}", help: msg("Player who leveled up, with no profile link"), sample: "RuneLite Ron" },
    { token: "{skill_name}", help: msg("Skill that leveled"), sample: "Slayer" },
    { token: "{skill_emoji}", help: msg("The skill's icon (the first one, when several leveled at once)"), sample: "" },
    { token: "{skills_names}", help: msg("All skills that leveled (multi)"), sample: "Slayer, Attack" },
    { token: "{skills_text}", help: msg("Formatted level-up summary"), sample: "Slayer 99 (+1)" },
    { token: "{skills_text_emoji}", help: msg("The level-up summary with each skill's icon in front of it"), sample: "Slayer 99 (+1)" },
    { token: "{new_level}", help: msg("New level"), sample: "99" },
    { token: "{levels_gained}", help: msg("Levels gained"), sample: "1" },
    { token: "{xp_total}", help: msg("XP in the leveled skill"), sample: "13,034,431" },
    { token: "{total_level}", help: msg("Player's total level"), sample: "2,154" },
    { token: "{total_xp}", help: msg("Player's total XP"), sample: "312,441,092" },
    { token: "{combat_level}", help: msg("Player's combat level"), sample: "126" },
    ACCOUNT_ICON,
  PLUGIN_VERSION,
    ...COMMON_MEDIA,
  ],
  quest: [
    { token: "{player_name}", help: msg("Player who completed the quest (links to their profile)"), sample: "[RuneLite Ron](https://www.droptracker.io/players/1)" },
    { token: "{player_name_plain}", help: msg("Player who completed the quest, with no profile link"), sample: "RuneLite Ron" },
    { token: "{quest_name}", help: msg("Quest name"), sample: "Desert Treasure II" },
    { token: "{quests_completed}", help: msg("Quests completed"), sample: "158" },
    { token: "{total_quests}", help: msg("Total quests in the game"), sample: "165" },
    { token: "{completion_percentage}", help: msg("Quest completion %"), sample: "96%" },
    { token: "{quest_points}", help: msg("Quest points from this quest"), sample: "5" },
    { token: "{total_quest_points}", help: msg("Player's total quest points"), sample: "293" },
    { token: "{qp_percentage}", help: msg("Quest point completion %"), sample: "94%" },
    { token: "{timestamp}", help: msg("Completion time"), sample: "today" },
    ACCOUNT_ICON,
  PLUGIN_VERSION,
    ...COMMON_MEDIA,
  ],
  // Shared with the Deaths config section's message-list editor, plus
  // {death_message}, which only makes sense outside a death message.
  death: DEATH_EMBED_PLACEHOLDERS,
  diary: [
    { token: "{player_name}", help: msg("Player who completed the diary (links to their profile)"), sample: "[RuneLite Ron](https://www.droptracker.io/players/1)" },
    { token: "{player_name_plain}", help: msg("Player who completed the diary, with no profile link"), sample: "RuneLite Ron" },
    { token: "{diary_name}", help: msg("Achievement diary area"), sample: "Kourend & Kebos" },
    { token: "{diary_tier}", help: msg("Tier completed"), sample: "Elite" },
    { token: "{timestamp}", help: msg("Completion time"), sample: "today" },
    ACCOUNT_ICON,
  PLUGIN_VERSION,
    ...COMMON_MEDIA,
  ],
  // Mirrors the backend's slayer TOKEN_DOCS (services/component_layout.py).
  // Every figure but the task and its kills can be missing, and a field whose
  // value comes out empty is left out of the message.
  slayer: [
    { token: "{player_name}", help: msg("Player who completed the task (links to their profile)"), sample: "[RuneLite Ron](https://www.droptracker.io/players/1)" },
    { token: "{player_name_plain}", help: msg("Player who completed the task, with no profile link"), sample: "RuneLite Ron" },
    { token: "{slayer_task}", help: msg("The assignment, or the boss on a boss task"), sample: "Abyssal Demons" },
    { token: "{slayer_master}", help: msg("The slayer master who gave the task"), sample: "Duradel" },
    { token: "{slayer_kills}", help: msg("Monsters killed on the task"), sample: "206" },
    { token: "{slayer_task_size}", help: msg("How many the task asked for. A bracelet of slaughter or an expeditious bracelet makes it differ from the kills"), sample: "206" },
    { token: "{slayer_streak}", help: msg("Tasks completed in a row, as the game counts them (Krystilia and Mortimer keep their own count)"), sample: "377" },
    { token: "{slayer_points}", help: msg("Slayer points from this task. Empty when it earned none"), sample: "15" },
    { token: "{slayer_points_total}", help: msg("The player's Slayer points after this task"), sample: "580" },
    { token: "{slayer_xp}", help: msg("Slayer XP from the task"), sample: "139,468" },
    { token: "{slayer_icon}", help: msg("Link to the Slayer skill icon, for a thumbnail"), sample: "https://www.droptracker.io/img/metrics/slayer.png" },
    ACCOUNT_ICON,
  PLUGIN_VERSION,
    ...COMMON_MEDIA,
  ],
  // Mirrors the backend's PvP TOKEN_DOCS (services/component_layout.py).
  // Combat level, Wilderness level and world come from plugin 6.1.9 and up;
  // a field whose value comes out empty is left out of the message.
  pvp_kill: [
    { token: "{player_name}", help: msg("Player who made the kill (links to their profile)"), sample: "[RuneLite Ron](https://www.droptracker.io/players/1)" },
    { token: "{player_name_plain}", help: msg("Player who made the kill, with no profile link"), sample: "RuneLite Ron" },
    { token: "{victim_name}", help: msg("The player who was killed (a profile link when we track them)"), sample: "Zezima" },
    { token: "{victim_name_plain}", help: msg("The player who was killed, with no link"), sample: "Zezima" },
    { token: "{victim_combat_level}", help: msg("The victim's combat level"), sample: "103" },
    { token: "{pvp_value}", help: msg("GP value of the loot taken"), sample: "12.40M" },
    { token: "{pvp_items}", help: msg("The loot, most valuable first, one item per line"), sample: "Abyssal whip (1.40M)" },
    { token: "{item_count}", help: msg("How many items the kill dropped"), sample: "14" },
    { token: "{top_item_name}", help: msg("The most valuable item taken"), sample: "Abyssal whip" },
    { token: "{item_icon}", help: msg("Link to the most valuable item's icon, for a thumbnail"), sample: "https://www.droptracker.io/img/itemdb/4151.png" },
    { token: "{wilderness_level}", help: msg("The Wilderness level of the kill"), sample: "31" },
    { token: "{world}", help: msg("The world the kill happened on"), sample: "318" },
    { token: "{kill_location}", help: msg("Where the kill happened"), sample: "Lava Maze" },
    { token: "{pvp_kills_month}", help: msg("The killer's PvP kills this month, counting this one"), sample: "27" },
    { token: "{pvp_loot_month}", help: msg("GP the killer has taken in PvP this month"), sample: "184.20M" },
    { token: "{pvp_rank}", help: msg("The killer's PvP loot rank in your group this month"), sample: "#3" },
    ACCOUNT_ICON,
  PLUGIN_VERSION,
    ...COMMON_MEDIA,
  ],
  pvp_death: [
    { token: "{player_name}", help: msg("Player who was killed (links to their profile)"), sample: "[RuneLite Ron](https://www.droptracker.io/players/1)" },
    { token: "{player_name_plain}", help: msg("Player who was killed, with no profile link"), sample: "RuneLite Ron" },
    { token: "{killer_name}", help: msg("The player who made the kill"), sample: "Zezima" },
    { token: "{killer_combat_level}", help: msg("The killer's combat level"), sample: "126" },
    { token: "{location}", help: msg("Where they died"), sample: "Lava Maze" },
    { token: "{value_lost}", help: msg("GP value of the items dropped"), sample: "4.20M" },
    ACCOUNT_ICON,
  PLUGIN_VERSION,
    ...COMMON_MEDIA,
  ],
  lb: [
    { token: "{next_refresh}", help: msg("Relative countdown to the next board update"), sample: "in 10 minutes" },
    { token: "{tracked_members}", help: msg("Members tracked in the group"), sample: "86" },
  ],
};

const TYPE_HELP: Record<EmbedType, string> = {
  drop: msg("Posted when a tracked member receives a notable drop."),
  clog: msg("Posted when a member unlocks a new collection log slot."),
  pb: msg("Posted when a member sets a new personal best."),
  ca: msg("Posted when a member completes a combat achievement task."),
  pet: msg("Posted when a member receives a pet."),
  pet_dupe:
    msg("Posted when a member receives a pet they already have, if your group settings announce duplicates. Without this design, duplicates use your Pets design."),
  level_up: msg("Posted when a member levels up a skill."),
  quest: msg("Posted when a member completes a quest."),
  death: msg("Posted when a tracked member dies in-game."),
  diary: msg("Posted when a member completes an achievement diary."),
  slayer:
    msg("Posted when a member completes a slayer task. Turn it on and pick which masters to skip in your group settings, under Achievement notifications."),
  pvp_kill:
    msg("Posted to your PvP channel when a member kills another player. Set the channel and the minimum value in your group settings, under PvP."),
  pvp_death:
    msg("Posted to your PvP channel when a member is killed by another player, if you turned PvP deaths on in your group settings."),
  lb: msg("The message that accompanies the group's lootboard image."),
};

/* ------------------------------------------------------------------ */
/* Draft state                                                          */
/* ------------------------------------------------------------------ */
type DraftField = { name: string; value: string; inline: boolean };
export type EmbedDraft = {
  title: string;
  url: string;
  description: string;
  color: string; // "" = Discord default
  thumbnail: string;
  image: string;
  timestamp: boolean;
  fields: DraftField[];
  /** Message text above the embed, as edited. */
  content: string;
  /** True while the text is the built-in one (saved as null). */
  contentDefault: boolean;
};

type Draft = EmbedDraft;

export const EMPTY_DRAFT: Draft = {
  title: "",
  url: "",
  description: "",
  color: "#ffb83f",
  thumbnail: "",
  image: "",
  timestamp: false,
  fields: [],
  content: "",
  contentDefault: true,
};

/**
 * ``own`` is the stored design (the group's, or staff's default); ``base`` is
 * what is sent without one. Message text follows the same split: the design's
 * own text, else ``defaultContent`` (the built-in line), marked as such so
 * saving keeps following it.
 */
function draftFrom(
  own: GroupEmbed | null | undefined,
  base: GroupEmbed | null | undefined,
  defaultContent: string | null | undefined,
): Draft {
  const embed = own ?? base;
  const ownContent = own?.content ?? null;
  const content = {
    content: ownContent ?? defaultContent ?? "",
    contentDefault: ownContent === null,
  };
  if (!embed) return { ...EMPTY_DRAFT, fields: [], ...content };
  return {
    ...content,
    title: embed.title,
    url: embed.url ?? "",
    description: embed.description,
    color: embed.color ?? "",
    thumbnail: embed.thumbnail ?? "",
    image: embed.image ?? "",
    timestamp: embed.timestamp,
    fields: embed.fields.map((f) => ({ name: f.name, value: f.value, inline: f.inline })),
  };
}

function toInput(draft: Draft, type: EmbedType): GroupEmbedInput {
  return {
    content:
      !EMBED_CONTENT_TYPES.includes(type) || draft.contentDefault ? null : draft.content.trim(),
    title: draft.title.trim(),
    url: draft.url.trim() || null,
    description: draft.description,
    color: /^#[0-9a-fA-F]{6}$/.test(draft.color) ? draft.color : null,
    thumbnail: draft.thumbnail.trim() || null,
    image: draft.image.trim() || null,
    timestamp: draft.timestamp,
    fields: draft.fields
      .filter((f) => f.name.trim() && f.value.trim())
      .map((f) => ({ name: f.name.trim(), value: f.value, inline: f.inline })),
  };
}

/* ------------------------------------------------------------------ */
/* Preview helpers                                                      */
/* ------------------------------------------------------------------ */
function substitute(text: string, docs: PlaceholderDoc[], useSamples: boolean): string {
  if (!useSamples) return text;
  let out = text;
  for (const d of docs) {
    if (!d.sample) continue;
    out = d.sample.includes("\n") ? spreadMultiline(out, d.token, d.sample) : out.split(d.token).join(d.sample);
  }
  return out;
}

/**
 * A placeholder token drawn as the icon Discord will draw, not as its name.
 *
 * `{item_emoji}`, `{pet_emoji}` and `{skill_emoji}`. Sized in `em` so it tracks whatever
 * text it sits in — the title is 15px and a field value is 14px — and nudged
 * onto the text baseline the way Discord sets an inline emoji.
 */
function TokenIcon({ src }: { src: string }) {
  return (
    <img
      src={src}
      alt=""
      className="inline-block h-[1.25em] w-[1.25em] object-contain align-[-0.25em]"
    />
  );
}

/** Minimal Discord-flavoured inline markdown for the preview. */
function formatInline(
  text: string,
  keyPrefix: string,
  useSamples: boolean,
): React.ReactNode[] {
  // Wrappers nest ("**__x__**", "||**x**||"), so their insides are formatted
  // again; code is not (Discord shows it raw).
  const pattern =
    /(`[^`]+`|\*\*\*.+?\*\*\*|\*\*.+?\*\*|__.+?__|\|\|.+?\|\||~~.+?~~|\*[^*]+\*|_[^_]+_|\[[^\]]+\]\([^)]+\)|\{[a-z_]+\})/g;
  const parts = text.split(pattern);
  const inner = (part: string, n: number, key: string) =>
    formatInline(part.slice(n, -n), key, useSamples);
  return parts.filter(Boolean).map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    const wrapped = (w: string) => part.length > 2 * w.length && part.startsWith(w) && part.endsWith(w);
    if (wrapped("***"))
      return (
        <strong key={key}>
          <em>{inner(part, 3, key)}</em>
        </strong>
      );
    if (wrapped("**")) return <strong key={key}>{inner(part, 2, key)}</strong>;
    if (wrapped("__")) return <u key={key}>{inner(part, 2, key)}</u>;
    if (wrapped("~~")) return <s key={key}>{inner(part, 2, key)}</s>;
    if (wrapped("||"))
      return (
        <span key={key} className="rounded bg-black/50 px-0.5">
          {inner(part, 2, key)}
        </span>
      );
    if (wrapped("*") || wrapped("_")) return <em key={key}>{inner(part, 1, key)}</em>;
    if (part.startsWith("`") && part.endsWith("`"))
      return (
        <code key={key} className="rounded bg-black/40 px-1 text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      );
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link)
      return (
        <span key={key} className="text-[#00a8fc] hover:underline">
          {link[1]}
        </span>
      );
    if (/^\{[a-z_]+\}$/.test(part)) {
      const icon = useSamples ? sampleIconFor(part) : undefined;
      if (icon) return <TokenIcon key={key} src={icon} />;
      return (
        <span key={key} className="rounded bg-[#5865f2]/30 px-0.5 text-[#c9cdfb]">
          {part}
        </span>
      );
    }
    return <span key={key}>{part}</span>;
  });
}

/**
 * Title preview: plain text, because that is all Discord renders. Placeholder
 * tokens are still chipped — that shows what gets substituted, it does not
 * claim markdown support. `url` (not markdown) is what colours it as a link.
 */
function PreviewTitle({
  text,
  url,
  useSamples,
}: {
  text: string;
  url: string;
  useSamples: boolean;
}) {
  const parts = tidyTitle(flattenTitleMarkdown(text))
    .split(/(\{[a-z_]+\})/g)
    .filter(Boolean);
  return (
    <span className={url.trim() ? "text-[#00a8fc] hover:underline" : ""}>
      {parts.map((part, i) => {
        if (!/^\{[a-z_]+\}$/.test(part)) return <span key={i}>{part}</span>;
        const icon = useSamples ? sampleIconFor(part) : undefined;
        if (icon) return <TokenIcon key={i} src={icon} />;
        return (
          <span key={i} className="rounded bg-[#5865f2]/30 px-0.5 text-[#c9cdfb]">
            {part}
          </span>
        );
      })}
    </span>
  );
}

const HEADING_CLASS = ["", "text-[1.5em] font-bold leading-snug", "text-[1.25em] font-bold leading-snug", "text-[1.05em] font-bold leading-snug"];

function PreviewLine({
  line,
  first,
  keyPrefix,
  useSamples,
}: {
  line: PreviewLineMarkup;
  first: boolean;
  keyPrefix: string;
  useSamples: boolean;
}) {
  const body = formatInline(line.text, keyPrefix, useSamples);
  if (!isBlockLine(line))
    return (
      <span>
        {!first && <br />}
        {body}
      </span>
    );
  const cls = line.heading
    ? HEADING_CLASS[line.heading]
    : line.small
      ? "text-[0.8em] text-[#949ba4]"
      : "";
  return (
    <span className={`block ${line.quote ? "border-l-4 border-[#4e5058] pl-3" : ""}`}>
      <span className={`block ${cls} ${line.bullet ? "pl-4 before:-ml-3 before:mr-1.5 before:content-['•']" : ""}`}>
        {body}
      </span>
    </span>
  );
}

export function PreviewText({
  text,
  className = "",
  useSamples,
}: {
  text: string;
  className?: string;
  useSamples: boolean;
}) {
  return (
    <span className={className}>
      {splitCodeBlocks(text).map((segment, s) =>
        segment.kind === "code" ? (
          <code
            key={`c${s}`}
            className="my-1 block rounded border border-black/40 bg-black/40 p-2 font-mono text-[0.85em] whitespace-pre-wrap"
          >
            {segment.text}
          </code>
        ) : (
          <span key={`t${s}`}>
            {previewLines(segment.text).map((line, i, lines) => (
              <PreviewLine
                key={i}
                line={line}
                // A block line ends its own row: the next line needs no <br>.
                first={i === 0 || isBlockLine(lines[i - 1]!)}
                keyPrefix={`l${s}-${i}`}
                useSamples={useSamples}
              />
            ))}
          </span>
        ),
      )}
    </span>
  );
}

/**
 * "Send test": posts a sample of the SAVED design to the group's Discord
 * (suggestion #292), so a leader sees the real thing without waiting for a
 * pet or a log slot. Unsaved edits are not what gets sent, so they block it.
 */
export function SendTestButton({
  groupId,
  embedType,
  dirty,
}: {
  groupId: number;
  embedType: EmbedType;
  dirty: boolean;
}) {
  const t = useT();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async () => {
    setSending(true);
    setResult(null);
    const res = await sendTestEmbedAction(groupId, embedType);
    setSending(false);
    if (!res.ok) {
      setResult({ ok: false, text: res.error });
      return;
    }
    const who = res.data.player_name ?? "";
    setResult({
      ok: true,
      text: res.data.combined
        ? t("Sent a combined test post as {player}. It shows up in your channel in a few seconds.", { player: who })
        : t("Sent a test as {player}. It shows up in your channel in a few seconds.", { player: who }),
    });
  };

  return (
    <div className="mt-3 flex flex-col items-center gap-2">
      <Button variant="secondary" type="button" onClick={send} disabled={sending || dirty}>
        {sending ? t("Sending...") : t("Send test to Discord")}
      </Button>
      <p className="text-osrs-parchment-dark/50 text-center text-xs">
        {dirty
          ? t("Save your changes first. The test uses your saved design.")
          : t("Posts a sample to this notification's channel, marked as a test. Nothing is recorded.")}
      </p>
      {result && (
        <p className={`text-center text-xs ${result.ok ? "text-emerald-400" : "text-red-400"}`} role="status">
          {result.text}
        </p>
      )}
    </div>
  );
}

export function HiddenOnError({ src, className }: { src: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed || !src) return null;
  // Plain <img>: preview URLs are arbitrary user input, not next/image targets.
  return <img src={src} alt="" className={className} onError={() => setFailed(true)} />;
}

export function DiscordPreview({
  draft,
  docs,
  useSamples,
  showContent,
  footer,
  plainText = false,
}: {
  draft: Draft;
  docs: PlaceholderDoc[];
  useSamples: boolean;
  showContent: boolean;
  footer: string | null;
  /** Sent without the embed: the text, then the screenshot as an attachment. */
  plainText?: boolean;
}) {
  const t = useT();
  const sub = (text: string) => substitute(text, [...docs, PLAYER_MENTION], useSamples);
  const footerText = footer ? sub(footer) : "";
  const stripColor = /^#[0-9a-fA-F]{6}$/.test(draft.color) ? draft.color : "#1e1f22";
  const visibleFields = draft.fields.filter((f) => f.name.trim() || f.value.trim());
  const now = new Date();
  const timeText = t("Today at {time}", {
    time: `${now.getHours().toString().padStart(2, "0")}:${now
      .getMinutes()
      .toString()
      .padStart(2, "0")}`,
  });

  return (
    <div className="rounded-lg bg-[#313338] p-4 font-sans">
      <div className="flex items-start gap-3">
        <div className="bg-osrs-gold/90 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg">
          <img src="/images/logo.png" alt="DropTracker" className="h-6 w-6" />
        </div>
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="font-medium text-white">DropTracker</span>
            <span className="rounded bg-[#5865f2] px-1 text-[10px] font-semibold text-white">
              APP
            </span>
            <span className="text-xs text-[#949ba4]">{timeText}</span>
          </div>
          {showContent && draft.content.trim() && (
            <div className="mt-0.5 text-sm leading-snug break-words whitespace-pre-line text-[#dbdee1]">
              <PreviewText text={sub(draft.content)} useSamples={useSamples} />
            </div>
          )}
          {plainText ? (
            <ScreenshotPlaceholder />
          ) : (
          <div
            className="mt-1 grid max-w-[520px] grid-cols-1 rounded border-l-4 bg-[#2b2d31] py-3 pr-4 pl-3"
            style={{ borderLeftColor: stripColor }}
          >
            <div className="flex gap-4">
              <div className="min-w-0 grow break-words">
                {draft.title.trim() && (
                  <div className="text-[15px] font-semibold text-white">
                    <PreviewTitle text={sub(draft.title)} url={draft.url} useSamples={useSamples} />
                  </div>
                )}
                {draft.description.trim() && (
                  <div className="mt-1 text-sm leading-snug text-[#dbdee1]">
                    <PreviewText text={sub(draft.description)} useSamples={useSamples} />
                  </div>
                )}
                {visibleFields.length > 0 && (
                  <div className="mt-2 grid grid-cols-3 gap-x-3 gap-y-2">
                    {visibleFields.map((f, i) => (
                      <div key={i} className={f.inline ? "col-span-1" : "col-span-3"}>
                        <div className="text-xs font-semibold text-[#f2f3f5]">
                          <PreviewText text={sub(f.name)} useSamples={useSamples} />
                        </div>
                        <div className="text-sm text-[#dbdee1]">
                          <PreviewText text={sub(f.value)} useSamples={useSamples} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {draft.thumbnail.trim() && (
                <HiddenOnError
                  src={sub(draft.thumbnail)}
                  className="h-16 w-16 shrink-0 rounded object-contain"
                />
              )}
            </div>
            {draft.image.trim() && (
              <HiddenOnError
                src={sub(draft.image)}
                className="mt-3 max-h-64 w-full rounded object-cover"
              />
            )}
            {(footerText.trim() || draft.timestamp) && (
              <div className="mt-2 flex items-center gap-1 text-[11px] text-[#949ba4]">
                {footerText.trim() && <span>{footerText}</span>}
                {draft.timestamp && (
                  <span>
                    {footerText.trim() ? "• " : ""}
                    {timeText}
                  </span>
                )}
              </div>
            )}
          </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Where the player's screenshot lands in a plain-text message: attached below the text. */
function ScreenshotPlaceholder() {
  const t = useT();
  return (
    <div className="mt-1.5 flex h-28 max-w-[320px] items-center justify-center rounded border border-dashed border-[#4e5058] bg-[#2b2d31] text-xs text-[#949ba4]">
      {t("Screenshot, when the player sent one")}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Editor                                                               */
/* ------------------------------------------------------------------ */
/** How the notification editor drives this one: it picks the type and knows
 * which format members get. */
export type EmbeddedEmbedEditor = {
  type: EmbedType;
  /** Members receive this embed (not a components layout) for `type`. */
  live: boolean;
  /** Sending the embed needs a design of the group's own, even an unedited
   * one (a duplicate pet would otherwise follow the Pets layout). */
  needsOwnDesign: boolean;
  /** What members receive instead, when `live` is false. */
  liveNote: string;
  /** Stop sending the components layout for `type`. Resolves to an error text. */
  switchToEmbed: (type: EmbedType) => Promise<string | null>;
  onDirtyChange: (types: string[]) => void;
  onCustomChange: (type: EmbedType, hasCustom: boolean) => void;
  onPlainTextChange: (choice: PlainTextChoice) => void;
};

export function EmbedEditor({
  scope,
  initial,
  footers,
  plainText: initialPlainText = null,
  liveLayoutTypes = [],
  embedded,
}: {
  scope: EmbedEditorScope;
  initial: GroupEmbedsResponse;
  /** The group's footer choices, so the preview shows the footer it is sent. */
  footers?: NotificationFooters | null;
  /** The group's plain-text choices (Notification style settings). */
  plainText?: PlainTextChoice | null;
  /** Types with a live Message style (components) layout, which is sent instead. */
  liveLayoutTypes?: readonly string[];
  embedded?: EmbeddedEmbedEditor;
}) {
  const t = useT();
  const staff = scope.kind === "defaults";
  // Local, so the text-only switch below takes effect without a reload.
  const [plainText, setPlainText] = useState<PlainTextChoice | null>(initialPlainText);
  const isPlain = (type: EmbedType) => !staff && isPlainTextEmbedType(type, plainText);
  const byType = useMemo(() => {
    const map = new Map(initial.embeds.map((e) => [e.embed_type, e]));
    return map;
  }, [initial]);

  const [ownSelected, setOwnSelected] = useState<EmbedType>("drop");
  const selected = embedded?.type ?? ownSelected;
  const [customByType, setCustomByType] = useState<Partial<Record<EmbedType, GroupEmbed | null>>>(
    () => Object.fromEntries(initial.embeds.map((e) => [e.embed_type, e.custom])),
  );
  // A plain-text type with no text of its own is sent the plain line, not the
  // line written to sit above an embed.
  const defaultContentFor = (type: EmbedType) => {
    const e = byType.get(type);
    return isPlain(type) ? (e?.plain_default_content ?? e?.default_content) : e?.default_content;
  };
  // Unsaved edits, per type. A type without an entry shows what is stored.
  const [drafts, setDrafts] = useState<Partial<Record<EmbedType, Draft>>>({});
  const [useSamples, setUseSamples] = useState(true);
  const [notice, setNotice] = useState<{
    type: EmbedType;
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const message = notice?.type === selected ? notice : null;
  const setMessage = (m: { tone: "success" | "error"; text: string }) =>
    setNotice({ type: selected, ...m });
  const [pending, startTransition] = useTransition();

  const entry = byType.get(selected);
  const hasCustom = Boolean(customByType[selected]);
  // A group can always fall back to the site default. A site default can only
  // fall back to a built-in embed, and most types have none.
  const canReset = hasCustom && (!staff || Boolean(entry?.default));
  const docs = PLACEHOLDERS[selected];
  const hasContent = EMBED_CONTENT_TYPES.includes(selected);
  const defaultContent = defaultContentFor(selected) ?? "";
  const baseDraft = (): Draft =>
    // customByType holds every type (null once reset), so it alone says
    // whether a template is still stored; `entry.custom` is the page-load copy.
    draftFrom(
      selected in customByType ? customByType[selected] : entry?.custom,
      entry?.default,
      defaultContent,
    );
  const edited = drafts[selected];
  const dirty = edited !== undefined;
  // Text left on the default follows it, also when text-only changes which
  // default applies.
  const draft: Draft = edited
    ? edited.contentDefault
      ? { ...edited, content: defaultContent }
      : edited
    : baseDraft();
  /** Drop the saved edits, unless more was typed while they were being saved. */
  const clearDraft = (type: EmbedType, saved: Draft | undefined) =>
    setDrafts((all) => {
      if (all[type] !== saved) return all;
      const next = { ...all };
      delete next[type];
      return next;
    });
  const dirtyKey = Object.keys(drafts).join(",");
  const onDirtyChange = embedded?.onDirtyChange;
  useEffect(() => {
    onDirtyChange?.(dirtyKey ? dirtyKey.split(",") : []);
  }, [dirtyKey, onDirtyChange]);
  useUnsavedChanges(!embedded && dirtyKey !== "");
  const storeCustom = (type: EmbedType, saved: GroupEmbed | null) => {
    setCustomByType((m) => ({ ...m, [type]: saved }));
    embedded?.onCustomChange(type, saved !== null);
  };
  const plainSelected = isPlain(selected);
  const previewFooter = staff
    ? (footers?.default_footer ?? resolveFooter(null, selected))
    : resolveFooter(footers, selected);
  const typeNoun = `${EMBED_TYPE_LABELS[selected].toLowerCase()} template`;

  let status: string;
  if (scope.kind === "group") {
    status = hasCustom
      ? t("This type uses your custom embed.")
      : t("This type currently uses the default embed.");
  } else if (hasCustom) {
    status = defaultReach(typeNoun, scope.usage[selected]);
  } else if (entry?.default) {
    status =
      "No default template is stored for this type, so groups are sent DropTracker's built-in " +
      "embed — shown below as a template. Saving stores your version in its place.";
  } else {
    status =
      "No default template is stored for this type, so groups without their own can't be sent " +
      "this notification. Save one to fix that.";
  }

  const selectType = (type: EmbedType) => {
    setOwnSelected(type);
    setNotice(null);
  };

  const edit = (mutate: (d: Draft) => Draft) =>
    setDrafts((all) => ({ ...all, [selected]: mutate(all[selected] ?? draft) }));

  const update = (patch: Partial<Draft>) => edit((d) => ({ ...d, ...patch }));

  const updateField = (i: number, patch: Partial<DraftField>) =>
    edit((d) => ({
      ...d,
      fields: d.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)),
    }));

  /** `send` also makes the embed what members receive; edits are saved first,
   * so what goes out is what is on screen. */
  const save = (send = false) => {
    if (send && !dirty && !embedded?.needsOwnDesign) {
      startTransition(async () => {
        const error = await embedded?.switchToEmbed(selected);
        setMessage(
          error
            ? { tone: "error", text: error }
            : { tone: "success", text: t("Members now receive the embed. Your components layout is kept.") },
        );
      });
      return;
    }
    // toInput drops half-filled fields, so only complete ones count here.
    const saysSomething =
      draft.title.trim() ||
      draft.description.trim() ||
      draft.fields.some((f) => f.name.trim() && f.value.trim());
    if (!saysSomething) {
      setMessage({
        tone: "error",
        text: t("The embed needs a title, a description or at least one field."),
      });
      return;
    }
    if (hasContent && !draft.contentDefault && MASS_MENTION_RE.test(draft.content)) {
      setMessage({
        tone: "error",
        text: t("Message text can't ping @everyone or @here. Mention a role instead."),
      });
      return;
    }
    if (
      staff &&
      !window.confirm(
        `Save this as the default ${typeNoun}? Every group without its own is sent it from ` +
          "the next notification.",
      )
    )
      return;
    startTransition(async () => {
      try {
        const input = toInput(draft, selected);
        const res =
          scope.kind === "defaults"
            ? await saveEmbedDefaultAction(selected, input)
            : await saveGroupEmbedAction(scope.groupId, selected, input);
        if (!res.ok) {
          setMessage({ tone: "error", text: res.error });
          return;
        }
        storeCustom(selected, res.data);
        clearDraft(selected, edited);
        if (send) {
          const error = await embedded?.switchToEmbed(selected);
          setMessage(
            error
              ? { tone: "error", text: error }
              : { tone: "success", text: t("Members now receive the embed. Your components layout is kept.") },
          );
          return;
        }
        // Saving a duplicate-pet embed is itself what makes it the one sent.
        const live = !embedded || embedded.live || embedded.needsOwnDesign;
        setMessage({
          tone: "success",
          text: staff
            ? "Default saved — groups without their own template get it from the next notification."
            : live
              ? t("Embed saved — new notifications will use it.")
              : t("Embed saved. Members still receive the components layout."),
        });
      } catch (err) {
        setMessage({ tone: "error", text: getErrorMessage(err) });
      }
    });
  };

  const reset = () => {
    const prompt = staff
      ? "Delete the stored default? Groups without their own template go back to DropTracker's built-in embed."
      : t("Remove your custom embed and revert to the DropTracker default?");
    if (!window.confirm(prompt)) return;
    startTransition(async () => {
      try {
        const res =
          scope.kind === "defaults"
            ? await resetEmbedDefaultAction(selected)
            : await resetGroupEmbedAction(scope.groupId, selected);
        if (!res.ok) {
          setMessage({ tone: "error", text: res.error });
          return;
        }
        storeCustom(selected, null);
        clearDraft(selected, edited);
        setMessage({
          tone: "success",
          text: staff
            ? "Deleted — groups without their own template get the built-in embed again."
            : t("Reverted to the default embed."),
        });
      } catch (err) {
        setMessage({ tone: "error", text: getErrorMessage(err) });
      }
    });
  };

  const copyToken = (token: string) => {
    void navigator.clipboard?.writeText(token);
  };

  // Types that share the selected type's plain-text option switch with it.
  const plainOption = EMBED_PLAIN_TEXT_OPTION[selected];
  const sharesSwitchWith = EMBED_TYPES.filter(
    (type) => type !== selected && plainOption !== null && EMBED_PLAIN_TEXT_OPTION[type] === plainOption,
  );

  const setTextOnly = (on: boolean) => {
    if (scope.kind !== "group") return;
    startTransition(async () => {
      try {
        const res = await setEmbedTypeTextOnlyAction(scope.groupId, selected, on);
        if (!res.ok) {
          setMessage({ tone: "error", text: res.error });
          return;
        }
        const next: PlainTextChoice = { all: plainText?.all ?? false, options: res.data };
        setPlainText(next);
        embedded?.onPlainTextChange(next);
        setMessage({
          tone: "success",
          text: embedded && !embedded.live
            ? t("Saved. Members still receive the components layout.")
            : on
            ? t("Text only: new notifications are sent as the message text and the screenshot, with no embed.")
            : t("Embed on: new notifications are sent with the embed again."),
        });
      } catch (err) {
        setMessage({ tone: "error", text: getErrorMessage(err) });
      }
    });
  };

  if (!embedded && scope.kind === "group" && plainText?.all) {
    return (
      <PlainTextMessages
        groupId={scope.groupId}
        byType={byType}
        customByType={customByType}
        onSaved={(type, saved) => setCustomByType((m) => ({ ...m, [type]: saved }))}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Type selector */}
      {!embedded && (
      <div className="flex flex-wrap gap-1">
        {EMBED_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => selectType(type)}
            className={`rounded px-3 py-1.5 text-sm transition-colors ${
              type === selected
                ? "bg-osrs-bronze text-osrs-parchment"
                : "hover:bg-osrs-bronze/30 text-osrs-parchment-dark/80"
            }`}
          >
            {t(EMBED_TYPE_LABELS[type])}
            {customByType[type] ? <span className="text-osrs-gold-bright ml-1">•</span> : null}
            {drafts[type] ? (
              <span className="text-osrs-parchment-dark/60 ml-1 text-[10px] uppercase">{t("unsaved")}</span>
            ) : null}
            {isPlain(type) ? (
              <span className="text-osrs-parchment-dark/60 ml-1 text-[10px] uppercase">{t("text only")}</span>
            ) : null}
          </button>
        ))}
      </div>
      )}

      {embedded && (
        <DeliveryStatus
          live={embedded.live}
          liveText={
            plainSelected
              ? t("Members receive this as text only: the message text and the screenshot.")
              : t("Members receive this embed. When you save, new notifications use your changes.")
          }
          otherText={embedded.liveNote}
          prepareText={t(
            "You can edit and save the embed here first. Members won't see it until you send it.",
          )}
          sendLabel={
            dirty
              ? plainSelected
                ? t("Save and send as text only")
                : t("Save and send as embed")
              : plainSelected
                ? t("Send as text only")
                : t("Send as embed")
          }
          disabled={pending}
          onSend={() => save(true)}
        />
      )}

      <p className="text-osrs-parchment-dark/60 text-xs">
        {t(TYPE_HELP[selected])} {!embedded || hasCustom ? status : t("This is the default embed; saving makes it your own.")}
      </p>
      {staff && (
        <p className="text-osrs-parchment-dark/50 text-xs">
          A gold • marks a type with a stored default; the others are sent DropTracker&apos;s
          built-in embed.
        </p>
      )}

      {message && <Alert variant={message.tone}>{message.text}</Alert>}

      {scope.kind === "group" && plainOption !== null && (
        <Card padding="p-4" className="space-y-1">
          <label className="text-osrs-parchment flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={plainSelected}
              disabled={pending || Boolean(plainText?.all)}
              onChange={(e) => setTextOnly(e.target.checked)}
              className="accent-osrs-gold"
            />
            {t("Text only, no embed")}
          </label>
          <p className="text-osrs-parchment-dark/60 text-xs">
            {plainText?.all
              ? rich(
                  t,
                  "Every type is text only for your group. Change that under <a>Notification style</a>.",
                  {
                    a: (c) => (
                      <a href={`/groups/${scope.groupId}/settings`} className="text-osrs-gold hover:underline">
                        {c}
                      </a>
                    ),
                  },
                )
              : plainSelected
              ? t("Sent as just the message text and the player's screenshot. The embed below isn't used while this is on.")
              : t("Send this type as just the message text and the player's screenshot, without the embed.")}
            {!plainText?.all && sharesSwitchWith.length > 0
              ? " " +
                t("Also switches {types}.", {
                  types: sharesSwitchWith.map((type) => t(EMBED_TYPE_LABELS[type])).join(", "),
                })
              : null}
          </p>
          {!embedded && plainSelected && liveLayoutTypes.includes(selected) && (
            <p className="text-osrs-parchment-dark/80 text-xs">
              {rich(
                t,
                "A <a>Message style</a> layout is live for this type and is sent instead, inside a Discord container. Turn that layout off to send text only.",
                {
                  a: (c) => (
                    <a
                      href={`/groups/${scope.groupId}/embeds?tab=components`}
                      className="text-osrs-gold hover:underline"
                    >
                      {c}
                    </a>
                  ),
                },
              )}
            </p>
          )}
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Form */}
        <Card padding="p-5" className="space-y-4">
          {hasContent && (
            <div>
              <label className="text-osrs-parchment mb-1 block text-sm font-medium">
                {t("Message text")}
                <span className="text-osrs-parchment-dark/50 ml-2 text-xs font-normal">
                  {draft.contentDefault
                    ? t("default")
                    : `${draft.content.length}/${EMBED_CONTENT_MAX}`}
                </span>
              </label>
              <Textarea
                value={draft.content}
                maxLength={EMBED_CONTENT_MAX}
                rows={2}
                onChange={(e) => update({ content: e.target.value, contentDefault: false })}
                className="w-full"
                placeholder={
                  plainSelected
                    ? t("Leave empty to send just the screenshot")
                    : t("Leave empty to send the embed with no text above it")
                }
              />
              <div className="mt-1 flex flex-wrap items-start justify-between gap-2">
                <p className="text-osrs-parchment-dark/50 text-xs">
                  {rich(
                    t,
                    plainSelected
                      ? "The whole message, sent with the screenshot. Use <gold>{mention}</gold> to ping the player (only if their own settings allow it); a name inside the embed never pings. Any placeholder below works here, and you can mention a role like <code>{role}</code>. @everyone and @here are not allowed."
                      : "The line sent above the embed. Use <gold>{mention}</gold> to ping the player (only if their own settings allow it); a name inside the embed never pings. Any placeholder below works here, and you can mention a role like <code>{role}</code>. @everyone and @here are not allowed.",
                    {
                      gold: (c) => <code className="text-osrs-gold-bright">{c}</code>,
                      code: (c) => <code>{c}</code>,
                    },
                    { mention: "{player_mention}", role: "<@&role id>" },
                  )}
                </p>
                {!draft.contentDefault && (
                  <Button
                    variant="ghost"
                    size="xs"
                    type="button"
                    onClick={() => update({ content: defaultContent, contentDefault: true })}
                  >
                    {t("Use the default text")}
                  </Button>
                )}
              </div>
              {!draft.contentDefault && draft.content.trim() === "" && (
                <p className="text-osrs-parchment-dark/70 mt-1 text-xs">
                  {t("No text will be sent above the embed, so the player is not pinged.")}
                </p>
              )}
              {!draft.contentDefault &&
                draft.content.trim() !== "" &&
                !draft.content.includes("{player_mention}") && (
                  <p className="text-osrs-parchment-dark/70 mt-1 text-xs">
                    {t("Without {token} the player is not pinged.", { token: "{player_mention}" })}
                  </p>
                )}
            </div>
          )}

          <fieldset
            disabled={plainSelected}
            className={`space-y-4 ${plainSelected ? "pointer-events-none opacity-40" : ""}`}
            aria-label={t("Embed design")}
          >
          <div>
            <label className="text-osrs-parchment mb-1 block text-sm font-medium">
              {t("Title")}
              <span className="text-osrs-parchment-dark/50 ml-2 text-xs font-normal">
                {draft.title.length}/255
              </span>
            </label>
            <Input
              type="text"
              value={draft.title}
              maxLength={255}
              onChange={(e) => update({ title: e.target.value })}
              className="w-full"
              placeholder="{item_name} — new drop!"
            />
            <p className="text-osrs-parchment-dark/50 mt-1 text-xs">
              {rich(
                t,
                "Discord shows titles as <strong>plain text</strong> — markdown does not render here. Use the link field below to make the title clickable, and put bold, code and links in the description or a field instead. Leave it blank for an embed without a title.",
                { strong: (c) => <strong>{c}</strong> },
              )}
            </p>
          </div>

          <div>
            <label className="text-osrs-parchment mb-1 block text-sm font-medium">
              {t("Title link")}
              <span className="text-osrs-parchment-dark/50 ml-2 text-xs font-normal">{t("optional")}</span>
            </label>
            <Input
              type="text"
              value={draft.url}
              maxLength={200}
              onChange={(e) => update({ url: e.target.value })}
              className="w-full"
              placeholder="https://www.droptracker.io/npcs/{npc_id}"
            />
            <p className="text-osrs-parchment-dark/50 mt-1 text-xs">
              {t(
                "Makes the whole title clickable. Placeholders work here too. Leave blank and titles containing {token1} or {token2} keep linking to the OSRS Wiki.",
                { token1: "{npc_name}", token2: "{item_name}" },
              )}
            </p>
          </div>

          <div>
            <label className="text-osrs-parchment mb-1 block text-sm font-medium">
              {t("Description")}
              <span className="text-osrs-parchment-dark/50 ml-2 text-xs font-normal">
                {draft.description.length}/1000
              </span>
            </label>
            <Textarea
              value={draft.description}
              maxLength={1000}
              rows={3}
              onChange={(e) => update({ description: e.target.value })}
              className="w-full"
              placeholder="**{player_name}** received **{item_name}** from {npc_name}!"
            />
            <p className="text-osrs-parchment-dark/50 mt-1 text-xs">
              {t("Supports Discord markdown: **bold**, *italic*, __underline__, `code`, [link](url).")}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-osrs-parchment mb-1 block text-sm font-medium">{t("Color")}</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(draft.color) ? draft.color : "#1e1f22"}
                  onChange={(e) => update({ color: e.target.value })}
                  className="border-osrs-bronze/40 h-9 w-10 cursor-pointer rounded border bg-transparent"
                  aria-label={t("Embed color")}
                />
                <Input
                  type="text"
                  value={draft.color}
                  onChange={(e) => update({ color: e.target.value })}
                  className="w-full"
                  placeholder={t("#ffb83f (blank = default)")}
                />
              </div>
            </div>
            <div className="flex items-end pb-2">
              <label className="text-osrs-parchment flex items-center gap-2 text-sm">
                <Checkbox
                  checked={draft.timestamp}
                  onChange={(e) => update({ timestamp: e.target.checked })}
                />
                {t("Show timestamp in footer")}
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-osrs-parchment mb-1 block text-sm font-medium">
                {t("Thumbnail URL")}
              </label>
              <Input
                type="text"
                value={draft.thumbnail}
                maxLength={200}
                onChange={(e) => update({ thumbnail: e.target.value })}
                className="w-full"
                placeholder="https://…/icon/{item_id}.png"
              />
            </div>
            <div>
              <label className="text-osrs-parchment mb-1 block text-sm font-medium">
                {t("Large image URL")}
              </label>
              <Input
                type="text"
                value={draft.image}
                maxLength={200}
                onChange={(e) => update({ image: e.target.value })}
                className="w-full"
                placeholder="https://…/banner.png"
              />
            </div>
          </div>

          {/* Fields */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-osrs-parchment text-sm font-medium">
                {t("Fields")}
                <span className="text-osrs-parchment-dark/50 ml-2 text-xs font-normal">
                  {draft.fields.length}/25
                </span>
              </span>
              <Button
                variant="ghost"
                size="xs"
                type="button"
                disabled={draft.fields.length >= 25}
                onClick={() =>
                  update({ fields: [...draft.fields, { name: "", value: "", inline: true }] })
                }
              >
                {t("+ Add field")}
              </Button>
            </div>
            <div className="space-y-2">
              {draft.fields.map((f, i) => (
                <div key={i} className="border-osrs-bronze/25 rounded border p-2">
                  <div className="flex items-center gap-2">
                    <Input
                      type="text"
                      value={f.name}
                      maxLength={256}
                      onChange={(e) => updateField(i, { name: e.target.value })}
                      className="w-full"
                      placeholder={t("Field name")}
                    />
                    <label className="text-osrs-parchment-dark/80 flex shrink-0 items-center gap-1 text-xs">
                      <input
                        type="checkbox"
                        checked={f.inline}
                        onChange={(e) => updateField(i, { inline: e.target.checked })}
                        className="accent-osrs-gold"
                      />
                      {t("Inline")}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        update({ fields: draft.fields.filter((_, j) => j !== i) })
                      }
                      className="text-osrs-red/80 hover:text-osrs-red shrink-0 text-sm"
                      aria-label={t("Remove field {n}", { n: i + 1 })}
                    >
                      ✕
                    </button>
                  </div>
                  <Textarea
                    value={f.value}
                    maxLength={1024}
                    rows={2}
                    onChange={(e) => updateField(i, { value: e.target.value })}
                    className="mt-2 w-full"
                    placeholder={t("Field value — placeholders work here too")}
                  />
                </div>
              ))}
              {draft.fields.length === 0 && (
                <p className="text-osrs-parchment-dark/50 text-xs">
                  {t('No fields — add key/value blocks like "Value: {token} gp".', { token: "{total_value}" })}
                </p>
              )}
            </div>
          </div>
          </fieldset>

          <div className="border-osrs-bronze/25 flex items-center gap-3 border-t pt-4">
            <Button variant="secondary" type="button" onClick={() => save()} disabled={pending || !dirty}>
              {pending
                ? t("Saving…")
                : staff
                  ? "Save default"
                  : plainSelected
                    ? t("Save message text")
                    : t("Save embed")}
            </Button>
            {canReset && (
              <Button variant="ghost" type="button" onClick={reset} disabled={pending}>
                {staff ? "Use the built-in embed" : t("Reset to default")}
              </Button>
            )}
            {dirty && <span className="text-osrs-parchment-dark/60 text-xs">{t("Unsaved changes")}</span>}
          </div>
        </Card>

        {/* Preview + placeholders */}
        <div className="space-y-4">
          <Card padding="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-osrs-gold text-sm font-semibold">{t("Live preview")}</h3>
              <label className="text-osrs-parchment-dark/80 flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={useSamples}
                  onChange={(e) => setUseSamples(e.target.checked)}
                  className="accent-osrs-gold"
                />
                {t("Fill placeholders with sample data")}
              </label>
            </div>
            <DiscordPreview
              draft={draft}
              docs={docs}
              useSamples={useSamples}
              showContent={hasContent}
              footer={previewFooter}
              plainText={plainSelected}
            />
            {scope.kind === "group" && !plainSelected && (
              <p className="text-osrs-parchment-dark/50 mt-2 text-xs">
                {rich(t, "The footer is set on the <a>Footer</a> tab.", {
                  a: (c) => (
                    <a
                      href={`/groups/${scope.groupId}/embeds?tab=footer`}
                      className="text-osrs-gold hover:underline"
                    >
                      {c}
                    </a>
                  ),
                })}
              </p>
            )}
            {scope.kind === "group" && TESTABLE_EMBED_TYPES.includes(selected) && (!embedded || embedded.live) && (
              <SendTestButton key={selected} groupId={scope.groupId} embedType={selected} dirty={dirty} />
            )}
          </Card>

          <Card padding="p-5">
            <h3 className="text-osrs-gold mb-2 text-sm font-semibold">
              {t("Placeholders for {type}", { type: t(EMBED_TYPE_LABELS[selected]).toLowerCase() })}
            </h3>
            <p className="text-osrs-parchment-dark/60 mb-3 text-xs">
              {t(
                "Click a placeholder to copy it, then paste it into the message text, title, description, or any field. It is replaced with live data when the notification is sent.",
              )}
            </p>
            <div className="space-y-1.5">
              {(hasContent ? [PLAYER_MENTION, ...docs] : docs).map((d) => (
                <button
                  key={d.token}
                  type="button"
                  onClick={() => copyToken(d.token)}
                  title={t("Click to copy")}
                  className="hover:bg-osrs-bronze/20 flex w-full items-baseline gap-2 rounded px-1.5 py-0.5 text-left"
                >
                  <code className="text-osrs-gold-bright shrink-0 text-xs">{d.token}</code>
                  <span className="text-osrs-parchment-dark/70 truncate text-xs">{t(d.help)}</span>
                </button>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Every type plain text                                                */
/* ------------------------------------------------------------------ */

type PlainRow = { content: string; contentDefault: boolean; dirty: boolean };

/**
 * When a group sends every notification as plain text, the embeds are never
 * used, so the editor is one page: each type's message text with what it looks
 * like in Discord. Saving keeps the type's stored embed design as it is (or
 * the default one, which stays unused until embeds are turned back on).
 */
function PlainTextMessages({
  groupId,
  byType,
  customByType,
  onSaved,
}: {
  groupId: number;
  byType: Map<EmbedType, GroupEmbedsResponse["embeds"][number]>;
  customByType: Partial<Record<EmbedType, GroupEmbed | null>>;
  onSaved: (t: EmbedType, saved: GroupEmbed) => void;
}) {
  const t = useT();
  const stored = (type: EmbedType) => (type in customByType ? customByType[type] : byType.get(type)?.custom);
  const plainDefault = (type: EmbedType) => {
    const e = byType.get(type);
    return e?.plain_default_content ?? e?.default_content ?? "";
  };
  const rowFor = (type: EmbedType): PlainRow => {
    const own = stored(type)?.content ?? null;
    return { content: own ?? plainDefault(type), contentDefault: own === null, dirty: false };
  };
  const [rows, setRows] = useState<Partial<Record<EmbedType, PlainRow>>>(() =>
    Object.fromEntries(EMBED_CONTENT_TYPES.map((type) => [type, rowFor(type)])),
  );
  const [messages, setMessages] = useState<
    Partial<Record<EmbedType, { tone: "success" | "error"; text: string }>>
  >({});
  const [savingType, setSavingType] = useState<EmbedType | null>(null);
  const [, startTransition] = useTransition();

  const setRow = (type: EmbedType, patch: Partial<PlainRow>) => {
    setRows((r) => ({ ...r, [type]: { ...(r[type] ?? rowFor(type)), ...patch, dirty: true } }));
    setMessages((m) => ({ ...m, [type]: undefined }));
  };

  const save = (type: EmbedType) => {
    const row = rows[type];
    if (!row) return;
    if (!row.contentDefault && MASS_MENTION_RE.test(row.content)) {
      setMessages((m) => ({
        ...m,
        [type]: { tone: "error", text: t("Message text can't ping @everyone or @here. Mention a role instead.") },
      }));
      return;
    }
    const e = byType.get(type);
    const draft = {
      ...draftFrom(stored(type), e?.default, plainDefault(type)),
      content: row.content,
      contentDefault: row.contentDefault,
    };
    setSavingType(type);
    startTransition(async () => {
      try {
        const res = await saveGroupEmbedAction(groupId, type, toInput(draft, type));
        if (!res.ok) {
          setMessages((m) => ({ ...m, [type]: { tone: "error", text: res.error } }));
          return;
        }
        onSaved(type, res.data);
        setRows((r) => ({ ...r, [type]: { ...row, dirty: false } }));
        setMessages((m) => ({ ...m, [type]: { tone: "success", text: t("Saved.") } }));
      } catch (err) {
        setMessages((m) => ({ ...m, [type]: { tone: "error", text: getErrorMessage(err) } }));
      } finally {
        setSavingType(null);
      }
    });
  };

  return (
    <div className="space-y-4">
      <Alert variant="info">
        {rich(
          t,
          "Every notification is sent as plain text: the message text below and the player's screenshot, with no embed. Your embed designs are kept and come back if you turn embeds on again in <a>Notification style</a>. Use <code>{mention}</code> for the player (it pings them only if their settings and yours allow it).",
          {
            a: (c) => (
              <a href={`/groups/${groupId}/settings`} className="text-osrs-gold hover:underline">
                {c}
              </a>
            ),
            code: (c) => <code className="text-osrs-gold-bright">{c}</code>,
          },
          { mention: "{player_mention}" },
        )}
      </Alert>
      {EMBED_CONTENT_TYPES.map((type) => {
        const row = rows[type] ?? rowFor(type);
        const docs = [...PLACEHOLDERS[type], PLAYER_MENTION];
        const message = messages[type];
        return (
          <Card key={type} padding="p-4" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <label className="text-osrs-parchment mb-1 block text-sm font-medium">
                {t(EMBED_TYPE_LABELS[type])}
                <span className="text-osrs-parchment-dark/50 ml-2 text-xs font-normal">
                  {row.contentDefault ? t("default") : `${row.content.length}/${EMBED_CONTENT_MAX}`}
                </span>
              </label>
              <Textarea
                value={row.content}
                maxLength={EMBED_CONTENT_MAX}
                rows={2}
                onChange={(ev) => setRow(type, { content: ev.target.value, contentDefault: false })}
                className="w-full"
                placeholder={t("Leave empty to send just the screenshot")}
                aria-label={t("{type} message text", { type: t(EMBED_TYPE_LABELS[type]) })}
              />
              <p className="text-osrs-parchment-dark/50 mt-1 truncate text-xs" title={docs.map((d) => d.token).join(" ")}>
                {t("Placeholders: {tokens}", {
                  tokens: docs.slice(0, 6).map((d) => d.token).join(" ") + (docs.length > 6 ? " …" : ""),
                })}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="xs"
                  type="button"
                  onClick={() => save(type)}
                  disabled={!row.dirty || savingType !== null}
                >
                  {savingType === type ? t("Saving…") : t("Save")}
                </Button>
                {!row.contentDefault && (
                  <Button
                    variant="ghost"
                    size="xs"
                    type="button"
                    onClick={() => setRow(type, { content: plainDefault(type), contentDefault: true })}
                  >
                    {t("Use the default text")}
                  </Button>
                )}
                {message && (
                  <span
                    className={`text-xs ${message.tone === "error" ? "text-osrs-red" : "text-osrs-green"}`}
                  >
                    {message.text}
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-lg bg-[#313338] p-3 font-sans">
              {row.content.trim() ? (
                <div className="text-sm leading-snug break-words whitespace-pre-line text-[#dbdee1]">
                  <PreviewText text={substitute(row.content, docs, true)} useSamples />
                </div>
              ) : null}
              <ScreenshotPlaceholder />
            </div>
          </Card>
        );
      })}
    </div>
  );
}
