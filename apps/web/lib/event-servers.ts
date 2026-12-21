import { z } from "zod";

/** Event servers (web184a): shapes shared by the admin page (client) and the BFF client.
 * No server imports here: the client component reads the channel keys. */
export const EVENT_SERVER_CHANNEL_KEYS = [
  "welcome",
  "news",
  "announcements",
  "leaderboard",
  "completions",
  "admin",
  "team_category",
  "register",
  "clan_staff",
] as const;
export type EventServerChannelKey = (typeof EVENT_SERVER_CHANNEL_KEYS)[number];

const Snowflake = z.string().nullable();

export const EventServerSchema = z.object({
  guild_id: z.string(),
  name: z.string(),
  guild_name: z.string().nullable(),
  bot_in_guild: z.boolean(),
  team_voice: z.boolean(),
  channels: z.record(z.string(), Snowflake),
  channel_names: z.record(z.string(), z.string().nullable()),
  staff_role_id: z.string().nullable().optional(),
  staff_role_name: z.string().nullable().optional(),
  updated_at: z.string().nullable(),
});
export type EventServer = z.infer<typeof EventServerSchema>;

export const EventServersListingSchema = z.object({
  servers: z.array(EventServerSchema),
  events: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      status: z.string(),
      mode: z.string().nullable(),
      discord_guild_id: z.string().nullable(),
    }),
  ),
});
export type EventServersListing = z.infer<typeof EventServersListingSchema>;

export type EventServerInput = {
  name: string;
  team_voice: boolean;
  staff_role_id?: string | null;
  channels: Partial<Record<EventServerChannelKey, string | null>>;
};

