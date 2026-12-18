import { apiGet, apiSend } from "./_client";
import { z } from "zod";

/** Event servers (web184a): staff-run Discord servers for global events. Superadmin only. */
export const EVENT_SERVER_CHANNEL_KEYS = [
  "welcome",
  "news",
  "announcements",
  "leaderboard",
  "completions",
  "admin",
  "team_category",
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
  channels: Partial<Record<EventServerChannelKey, string | null>>;
};

export const eventServersApi = {
  async list(): Promise<EventServersListing> {
    return EventServersListingSchema.parse(await apiGet(`/admin/event-servers`, { authed: true }));
  },
  async save(guildId: string, input: EventServerInput): Promise<EventServersListing> {
    return EventServersListingSchema.parse(
      await apiSend("PUT", `/admin/event-servers/${encodeURIComponent(guildId)}`, input),
    );
  },
  async remove(guildId: string): Promise<EventServersListing> {
    return EventServersListingSchema.parse(
      await apiSend("DELETE", `/admin/event-servers/${encodeURIComponent(guildId)}`, {}),
    );
  },
  async apply(guildId: string, eventId: number): Promise<EventServersListing> {
    return EventServersListingSchema.parse(
      await apiSend("POST", `/admin/event-servers/${encodeURIComponent(guildId)}/apply`, {
        event_id: eventId,
      }),
    );
  },
};
