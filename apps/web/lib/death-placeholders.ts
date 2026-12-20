/**
 * Placeholder docs for death notifications — mirrors what the notification
 * service substitutes (disc services/notification_service.py, death sender).
 *
 * Single source for the embed editor's death token list and the death
 * message-list editor's token picker + sample preview values.
 */
// i18n-area: groups
import { msg } from "@/lib/i18n";

export type PlaceholderDoc = { token: string; help: string; sample: string };

export const DEATH_PLACEHOLDERS: PlaceholderDoc[] = [
  { token: "{player_name}", help: msg("Player who died (links to their profile)"), sample: "[RuneLite Ron](https://www.droptracker.io/players/1)" },
  { token: "{player_name_plain}", help: msg("Player who died, with no profile link"), sample: "RuneLite Ron" },
  { token: "{source}", help: msg("What killed the player"), sample: "Abyssal demon" },
  { token: "{killer}", help: msg("Alias for {source}"), sample: "Abyssal demon" },
  { token: "{killer_combat_level}", help: msg("The killer's combat level (blank when unknown)"), sample: "86" },
  { token: "{location}", help: msg("Where the death occurred"), sample: "Catacombs of Kourend" },
  { token: "{region_name}", help: msg("The area the death happened in"), sample: "Catacombs of Kourend" },
  { token: "{region_id}", help: msg("OSRS region id"), sample: "6551" },
  { token: "{value_lost}", help: msg("GP value of the items lost (blank from plugins older than 6.0.4)"), sample: "4.2M" },
  { token: "{value_kept}", help: msg("GP value of the items kept (blank from plugins older than 6.0.4)"), sample: "18.9M" },
  { token: "{timestamp}", help: msg("When the death occurred"), sample: "today" },
  // Empty sample for the reason {item_emoji}'s is; see TOKEN_SAMPLE_ICONS.
  { token: "{account_icon}", help: msg("The player's game-mode icon (ironman helmets). Empty for a normal account"), sample: "" },
  { token: "{plugin_version}", help: msg("RuneLite plugin version that submitted the event (empty if unknown)"), sample: "5.4.0" },
  { token: "{image_url}", help: msg("Screenshot URL (when submitted)"), sample: "" },
  { token: "{video_url}", help: msg("Video URL (when submitted)"), sample: "" },
  { token: "{video_link}", help: msg("Markdown link to the video"), sample: "" },
];

/**
 * The death message line the bot picked for this death — the member's own when
 * the group allows those, else one of the group's death messages, else
 * "… has died!". Custom embeds only: inside a death message it would refer to
 * itself, so the message-list editor does not offer it.
 */
export const DEATH_MESSAGE_PLACEHOLDER: PlaceholderDoc = {
  token: "{death_message}",
  help: msg("The death message: the member's own if your group allows those, else one of your death messages, else \"… has died!\""),
  sample: "**RuneLite Ron** has died!",
};

/** Tokens a custom death embed can use. */
export const DEATH_EMBED_PLACEHOLDERS: PlaceholderDoc[] = [DEATH_MESSAGE_PLACEHOLDER, ...DEATH_PLACEHOLDERS];

/**
 * As the message content line the backend swaps the link-form tokens for
 * plain values (message content renders no markdown links), so the preview
 * must do the same.
 */
export const DEATH_CONTENT_SAMPLE_OVERRIDES: Record<string, string> = {
  "{player_name}": "RuneLite Ron",
  "{video_link}": "",
};

/**
 * Starter messages the editor can insert (client-side only — nothing is
 * seeded in the DB). Written in the spirit of the in-game clan broadcast
 * death lines.
 */
export const SUGGESTED_DEATH_MESSAGES: string[] = [
  "{player_name} has died to {source}.",
  "{player_name} has been defeated by {source} in {location}.",
  "Oh dear, {player_name} is dead. Blame {source}.",
  "{player_name} just paid {source} a visit to Death's office.",
  "{source} has claimed another victim: {player_name}.",
  "{player_name} forgot to pray against {source}.",
  "{player_name} died as they lived: somewhere near {location}.",
  "Press F — {player_name} was slain by {source}.",
  // Adapted from the community list in suggestion #183.
  "{player_name} has died. Skill issue?",
  "Oof. {player_name} died to {source}.",
  "Task failed successfully: {player_name} died to {source}.",
  "{player_name} was OBLITERATED by {source}.",
  "Mission failed, {player_name}. We'll get 'em next time.",
  "{player_name} died. It wasn't lag. Or was it?",
  "{player_name} has died. Misclick?",
];
