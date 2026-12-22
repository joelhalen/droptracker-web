import { apiGet, apiSend } from "./_client";
import {
  DiscordServerSavedSchema,
  DiscordServerSchema,
  type DiscordServer,
  type DiscordServerPatch,
  type DiscordServerSaved,
} from "@droptracker/api-types";

/** The clan admin "Discord server" tab. No mock fallback: a fake form over a
 * real server's settings would mislead. */
export const discordServerApi = {
  /** Whether to show the tab; any failure hides it. */
  async discordServerAvailable(groupId: number): Promise<boolean> {
    try {
      const r = (await apiGet(`/groups/${groupId}/discord-server/available`, {
        authed: true,
        revalidate: 0,
      })) as { available?: boolean };
      return r?.available === true;
    } catch {
      return false;
    }
  },

  async discordServer(groupId: number): Promise<DiscordServer> {
    return DiscordServerSchema.parse(
      await apiGet(`/groups/${groupId}/discord-server`, { authed: true, revalidate: 0 }),
    );
  },

  async saveDiscordServer(
    groupId: number,
    module: string,
    patch: DiscordServerPatch,
  ): Promise<DiscordServerSaved> {
    return DiscordServerSavedSchema.parse(
      await apiSend(
        "PATCH",
        `/groups/${groupId}/discord-server/${encodeURIComponent(module)}`,
        patch,
      ),
    );
  },
};
