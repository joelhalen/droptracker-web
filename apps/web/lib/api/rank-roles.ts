import { apiGet, apiSend } from "./_client";
import {
  RankRoleSyncResultSchema,
  RankRolesSchema,
  type RankRoleConfig,
  type RankRoleSyncResult,
  type RankRoles,
} from "@droptracker/api-types";

/**
 * Clan rank roles: in-game ranks mapped to Discord roles, applied by the core
 * bot. Saving only stores the map and asks the bot for a pass.
 * Backend: web_api/routes/rank_roles.py.
 */
export const rankRolesApi = {
  async groupRankRoles(groupId: number): Promise<RankRoles> {
    return RankRolesSchema.parse(await apiGet(`/groups/${groupId}/rank-roles`, { authed: true }));
  },

  /** Save, or with `dryRun` only preview who would get which role. */
  async saveGroupRankRoles(
    groupId: number,
    config: RankRoleConfig,
    dryRun = false,
  ): Promise<RankRoles> {
    const query = dryRun ? "?dry_run=1" : "";
    return RankRolesSchema.parse(
      await apiSend("PUT", `/groups/${groupId}/rank-roles${query}`, config),
    );
  },

  /** "Sync now": re-read the ranks from WiseOldMan, then a full pass. Role
   * changes the bot held back are applied unless the ranks just changed. */
  async syncGroupRankRoles(groupId: number): Promise<RankRoleSyncResult> {
    return RankRoleSyncResultSchema.parse(
      await apiSend("POST", `/groups/${groupId}/rank-roles/sync`, {}),
    );
  },
};
