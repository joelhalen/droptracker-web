/**
 * GuildTracker link (backend dev-tracker #47): the clan settings card,
 * a member's voice time this month, and the main-account pick.
 *
 * Private integration: nothing shown to users says API, app, key, webhook
 * or developer. Describe features only.
 */
import { z } from "zod";

const IssueSchema = z.object({
  discord_id: z.string(),
  name: z.string().nullable().catch(null),
  detail: z.string().nullable().catch(null),
  at: z.string().nullable().catch(null),
});
export type GuildTrackerIssue = z.infer<typeof IssueSchema>;

export const GUILDTRACKER_ISSUE_KINDS = [
  "nickname_failed",
  "name_taken",
  "member_owned",
  "blocked_name",
  "unclaimed_name",
] as const;
export type GuildTrackerIssueKind = (typeof GUILDTRACKER_ISSUE_KINDS)[number];

export const GuildTrackerCardSchema = z.object({
  available: z.boolean(),
  group_id: z.number().optional(),
  guild_id: z.string().nullable().optional(),
  connect_url: z.string().nullable().optional(),
  connected: z.boolean().default(false),
  connected_at: z.string().nullable().optional(),
  disconnected_at: z.string().nullable().optional(),
  bot_present: z.boolean().optional(),
  last_seen_at: z.string().nullable().optional(),
  names: z
    .object({
      allowed: z.boolean(),
      settings_url: z.string().nullable().optional(),
      this_clan: z.boolean(),
      switched_off: z.boolean(),
      last_full_sync_at: z.string().nullable(),
      resync_pending: z.boolean(),
    })
    .optional(),
  voice: z
    .object({
      allowed: z.boolean(),
      points_active: z.boolean().default(false),
      awarding: z.boolean().default(false),
    })
    .optional(),
  shared_with: z
    .array(z.object({ group_id: z.number(), group_name: z.string().nullable(), names_clan: z.boolean() }))
    .default([]),
  issues: z.record(z.string(), z.array(IssueSchema)).default({}),
});
export type GuildTrackerCard = z.infer<typeof GuildTrackerCardSchema>;

export const GuildTrackerActionSchema = z.object({
  ok: z.boolean(),
  previous_group_id: z.number().nullable().optional(),
  previous_group_name: z.string().nullable().optional(),
  card: GuildTrackerCardSchema,
});
export type GuildTrackerAction = z.infer<typeof GuildTrackerActionSchema>;

export const MyVoiceTimeSchema = z.object({
  enabled: z.boolean(),
  seconds: z.number().optional(),
  points: z.number().optional(),
  label: z.string().optional(),
});
export type MyVoiceTime = z.infer<typeof MyVoiceTimeSchema>;
