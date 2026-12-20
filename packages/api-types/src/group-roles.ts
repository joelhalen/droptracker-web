import { z } from "zod";

/** Members & Roles (suggestion #275, phase 3): `GET /groups/{id}/roles`. */

export const GroupRoleHolderSchema = z.object({
  user_id: z.number().int().nullable(),
  discord_id: z.string().nullable(),
  username: z.string().nullable(),
  /** Added by Discord ID and never signed in: the bot honours them, the
   * website doesn't until they do. */
  pending: z.boolean(),
});
export type GroupRoleHolder = z.infer<typeof GroupRoleHolderSchema>;

export const GroupRoleSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  color: z.string().nullable(),
  position: z.number().int(),
  /** "admin" | "staff" | "event_manager" for built-in roles, null for custom. */
  system_key: z.string().nullable(),
  permissions: z.array(z.string()),
  /** Admin: always the whole catalog. */
  locked: z.boolean(),
  can_edit: z.boolean(),
  can_assign: z.boolean(),
  can_delete: z.boolean(),
  /** Phase 4: may this viewer link the role to a Discord role. */
  can_link: z.boolean().default(false),
  discord_role_id: z.string().nullable().default(null),
  members: z.array(GroupRoleHolderSchema),
});
export type GroupRole = z.infer<typeof GroupRoleSchema>;

export const GroupPermissionInfoSchema = z.object({
  key: z.string(),
  label: z.string(),
  area: z.string(),
  help: z.string(),
});
export type GroupPermissionInfo = z.infer<typeof GroupPermissionInfoSchema>;

export const GroupRolesResponseSchema = z.object({
  catalog: z.array(GroupPermissionInfoSchema),
  roles: z.array(GroupRoleSchema),
  owner_user_id: z.number().int().nullable(),
  viewer: z.object({
    is_owner: z.boolean(),
    permissions: z.array(z.string()),
  }),
  max_custom_roles: z.number().int(),
  /** Phase 4: Discord role links. Bot commands only; off by default. */
  discord_links: z
    .object({
      enabled: z.boolean(),
      can_toggle: z.boolean(),
      roles: z.array(z.object({ id: z.string(), name: z.string(), color: z.number().nullable().optional() })),
      stale: z.boolean(),
    })
    .default({ enabled: false, can_toggle: false, roles: [], stale: false }),
});
export type GroupRolesResponse = z.infer<typeof GroupRolesResponseSchema>;
