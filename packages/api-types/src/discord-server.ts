/**
 * The clan admin "Discord server" tab: a server's GuildTracker features and
 * the settings that can be changed from here (backend dev-tracker #47).
 *
 * The forms are described by the server (`fields`), so a new setting shows up
 * without a release here. Unknown field types fall back to a link.
 *
 * Private integration: nothing shown to users says API, app, key, webhook
 * or developer.
 */
import { z } from "zod";

export interface DiscordServerField {
  key: string;
  type: string;
  label: string;
  default?: unknown;
  help?: string;
  min?: number;
  max?: number;
  options?: { value: string; label: string; section?: string }[];
  section?: string;
  fields?: DiscordServerField[];
  max_items?: number;
  max_length?: number;
  vars?: { token: string; desc: string }[];
  channel_kind?: string;
  /** A role the bot hands out: roles marked `blocked` can't be picked. */
  grants?: boolean;
}

export const DiscordServerFieldSchema: z.ZodType<DiscordServerField> = z.lazy(() =>
  z.object({
    key: z.string(),
    type: z.string(),
    label: z.string(),
    default: z.unknown().optional(),
    help: z.string().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    options: z
      .array(z.object({ value: z.string(), label: z.string(), section: z.string().optional() }))
      .optional(),
    section: z.string().optional(),
    fields: z.array(DiscordServerFieldSchema).optional(),
    max_items: z.number().optional(),
    max_length: z.number().optional(),
    vars: z.array(z.object({ token: z.string(), desc: z.string() })).optional(),
    channel_kind: z.string().optional(),
    grants: z.boolean().optional(),
  }),
);

export const DiscordServerModuleSchema = z.object({
  key: z.string(),
  label: z.string(),
  description: z.string().default(""),
  always_on: z.boolean().default(false),
  enabled: z.boolean(),
  editable: z.boolean().default(false),
  fields: z.array(DiscordServerFieldSchema).default([]),
  sections: z
    .array(z.object({ key: z.string(), label: z.string(), description: z.string().default("") }))
    .default([]),
  data: z.record(z.string(), z.unknown()).default({}),
  version: z.number().default(0),
});
export type DiscordServerModule = z.infer<typeof DiscordServerModuleSchema>;

export const DiscordServerChannelSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  type: z.number().nullable(),
  position: z.number().nullable().default(0),
  parent_id: z.string().nullable().default(null),
});
export type DiscordServerChannel = z.infer<typeof DiscordServerChannelSchema>;

export const DiscordServerRoleSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  color: z.number().nullable().default(0),
  position: z.number().nullable().default(0),
  managed: z.boolean().default(false),
  blocked: z.string().nullable().default(null),
});
export type DiscordServerRole = z.infer<typeof DiscordServerRoleSchema>;

export const DISCORD_SERVER_STATES = [
  "ready",
  "no_server",
  "not_connected",
  "bot_missing",
  "not_allowed",
  "not_manager",
  "cannot_verify",
  "unavailable",
] as const;

export const DiscordServerSchema = z.object({
  available: z.boolean(),
  state: z.enum(DISCORD_SERVER_STATES).catch("unavailable").default("unavailable"),
  dashboard_url: z.string().nullable().default(null),
  connect_url: z.string().nullable().default(null),
  modules: z.array(DiscordServerModuleSchema).default([]),
  channels: z.array(DiscordServerChannelSchema).default([]),
  roles: z.array(DiscordServerRoleSchema).default([]),
});
export type DiscordServer = z.infer<typeof DiscordServerSchema>;

export const DiscordServerSavedSchema = z.object({
  key: z.string(),
  enabled: z.boolean(),
  data: z.record(z.string(), z.unknown()),
  version: z.number(),
});
export type DiscordServerSaved = z.infer<typeof DiscordServerSavedSchema>;

export interface DiscordServerPatch {
  enabled?: boolean;
  data?: Record<string, unknown>;
  version?: number;
}
