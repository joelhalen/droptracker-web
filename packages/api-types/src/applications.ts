/**
 * The clan admin "Applications" tab: GuildTracker's ticket panels, set up from
 * DropTracker (backend dev-tracker #47 t517).
 *
 * A panel is a message on Discord; each of its types is one button (or
 * dropdown choice) with its own questions, roles and destination. A question
 * with a `stat` is about the applicant's account and is answered for them
 * when we know the answer.
 *
 * Objects are loose: a field added on the server before this file knows it has
 * to survive being loaded and saved again.
 */
import { z } from "zod";
import {
  DISCORD_SERVER_STATES,
  DiscordServerChannelSchema,
  DiscordServerRoleSchema,
} from "./discord-server";

export const PanelQuestionSchema = z
  .object({
    label: z.string(),
    style: z.enum(["short", "paragraph"]).catch("short"),
    required: z.boolean().default(true),
    stat: z.string().optional(),
  })
  .passthrough();
export type PanelQuestion = z.infer<typeof PanelQuestionSchema>;

const roleIds = z.array(z.string()).default([]);

export const PanelButtonSchema = z
  .object({
    /** Absent until saved. */
    id: z.string().optional(),
    label: z.string(),
    emoji: z.string().nullable().default(null),
    description: z.string().default(""),
    style: z.enum(["primary", "secondary", "success", "danger"]).catch("primary"),
    destination: z.enum(["ticket", "review"]),
    review_channel_id: z.string().nullable().default(null),
    category_id: z.string().nullable().default(null),
    use_threads: z.boolean().default(false),
    staff_role_ids: roleIds,
    view_role_ids: roleIds,
    close_role_ids: roleIds,
    ping_role_ids: roleIds,
    ping_staff: z.boolean().default(true),
    opener_can_close: z.boolean().default(true),
    welcome_message: z.string(),
    questions: z.array(PanelQuestionSchema).default([]),
    name_template: z.string().default("ticket-{number}"),
    max_open_per_user: z.number().default(1),
    transcript_channel_id: z.string().nullable().default(null),
    ask_in: z.enum(["form", "dm"]),
    dm_wait_minutes: z.number().default(60),
    decisions: z.boolean().default(false),
    accept_role_ids: roleIds,
    accept_remove_role_ids: roleIds,
    accept_message: z.string().default(""),
    deny_message: z.string().default(""),
    reapply_hours: z.number().default(0),
  })
  .passthrough();
export type PanelButton = z.infer<typeof PanelButtonSchema>;

export const TicketPanelSchema = z
  .object({
    id: z.string().optional(),
    channel_id: z.string().nullable(),
    /** Set while its message is on Discord. */
    message_id: z.string().nullable().default(null),
    title: z.string(),
    description: z.string(),
    color: z.number().nullable().default(null),
    kind: z.enum(["buttons", "select"]).catch("buttons"),
    placeholder: z.string().default(""),
    types: z.array(PanelButtonSchema),
  })
  .passthrough();
export type TicketPanel = z.infer<typeof TicketPanelSchema>;

export const ApplicationsSchema = z.object({
  available: z.boolean(),
  state: z.enum(DISCORD_SERVER_STATES).catch("unavailable").default("unavailable"),
  dashboard_url: z.string().nullable().default(null),
  connect_url: z.string().nullable().default(null),
  /** The Tickets feature itself; off, the buttons on Discord do nothing. */
  enabled: z.boolean().default(false),
  /** Questions about the applicant's account can be answered for them. */
  account_questions: z.boolean().default(false),
  panels: z.array(TicketPanelSchema).default([]),
  channels: z.array(DiscordServerChannelSchema).default([]),
  roles: z.array(DiscordServerRoleSchema).default([]),
});
export type Applications = z.infer<typeof ApplicationsSchema>;

/** Something a question can ask about the applicant's account. */
export const ApplicationStatSchema = z.object({
  key: z.string(),
  label: z.string(),
  question: z.string(),
  group: z.string(),
});
export type ApplicationStat = z.infer<typeof ApplicationStatSchema>;

export const PanelPublishedSchema = z.object({
  status: z.enum(["done", "failed", "pending"]).catch("pending"),
  error: z.string().nullable().default(null),
  message_id: z.string().nullable().default(null),
});
export type PanelPublished = z.infer<typeof PanelPublishedSchema>;
