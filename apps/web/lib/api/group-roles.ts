import { apiGet, apiSend } from "./_client";
import { GroupRolesResponseSchema, type GroupRolesResponse } from "@droptracker/api-types";

/** Members & Roles (suggestion #275, phase 3). Every call returns the whole
 * page payload, so the client just swaps it in. No mock fallback: this is an
 * authed admin surface and a stale fake would mislead. */
export const groupRolesApi = {
  async groupRoles(groupId: number): Promise<GroupRolesResponse> {
    return GroupRolesResponseSchema.parse(await apiGet(`/groups/${groupId}/roles`, { authed: true }));
  },

  async createGroupRole(
    groupId: number,
    body: { name: string; color?: string | null; permissions: string[] },
  ): Promise<GroupRolesResponse> {
    return GroupRolesResponseSchema.parse(await apiSend("POST", `/groups/${groupId}/roles`, body));
  },

  async updateGroupRole(
    groupId: number,
    roleId: number,
    body: { name?: string; color?: string | null; permissions?: string[] },
  ): Promise<GroupRolesResponse> {
    return GroupRolesResponseSchema.parse(
      await apiSend("PATCH", `/groups/${groupId}/roles/${roleId}`, body),
    );
  },

  async deleteGroupRole(groupId: number, roleId: number): Promise<GroupRolesResponse> {
    return GroupRolesResponseSchema.parse(await apiSend("DELETE", `/groups/${groupId}/roles/${roleId}`, {}));
  },

  async reorderGroupRoles(groupId: number, ids: number[]): Promise<GroupRolesResponse> {
    return GroupRolesResponseSchema.parse(await apiSend("PUT", `/groups/${groupId}/roles/order`, { ids }));
  },

  async addGroupRoleMember(groupId: number, roleId: number, identifier: string): Promise<GroupRolesResponse> {
    return GroupRolesResponseSchema.parse(
      await apiSend("POST", `/groups/${groupId}/roles/${roleId}/members`, { identifier }),
    );
  },

  async removeGroupRoleMember(
    groupId: number,
    roleId: number,
    who: { user_id: number | null; discord_id: string | null },
  ): Promise<GroupRolesResponse> {
    const body = who.user_id != null ? { user_id: who.user_id } : { discord_id: who.discord_id };
    return GroupRolesResponseSchema.parse(
      await apiSend("DELETE", `/groups/${groupId}/roles/${roleId}/members`, body),
    );
  },

  async setGroupRoleDiscordLinks(
    groupId: number,
    body: { enabled?: boolean; links?: Record<string, string | null> },
  ): Promise<GroupRolesResponse> {
    return GroupRolesResponseSchema.parse(
      await apiSend("PUT", `/groups/${groupId}/roles/discord-links`, body),
    );
  },
};
