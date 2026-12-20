import { apiGet, apiSend } from "./_client";
import {
  AccountSettingsSchema,
  GuildTrackerActionSchema,
  GuildTrackerCardSchema,
  MyVoiceTimeSchema,
  type AccountSettings,
  type GuildTrackerAction,
  type GuildTrackerCard,
  type MyVoiceTime,
} from "@droptracker/api-types";

/** GuildTracker link (backend dev-tracker #47): the clan settings card, the
 * names-clan switch and re-sync, a member's voice time, and the main-account
 * pick. No mock fallback: authed surfaces where a fake would mislead. */
export const guildTrackerApi = {
  async groupGuildTracker(groupId: number): Promise<GuildTrackerCard> {
    return GuildTrackerCardSchema.parse(await apiGet(`/groups/${groupId}/guildtracker`, { authed: true }));
  },

  async setGuildTrackerNamesClan(groupId: number): Promise<GuildTrackerAction> {
    return GuildTrackerActionSchema.parse(
      await apiSend("POST", `/groups/${groupId}/guildtracker/names-clan`, {}),
    );
  },

  async resyncGuildTrackerNames(groupId: number): Promise<GuildTrackerAction> {
    return GuildTrackerActionSchema.parse(await apiSend("POST", `/groups/${groupId}/guildtracker/resync`, {}));
  },

  async myVoiceTime(groupId: number): Promise<MyVoiceTime> {
    return MyVoiceTimeSchema.parse(await apiGet(`/groups/${groupId}/voice-time/me`, { authed: true }));
  },

  async setMainAccount(playerId: number | null): Promise<AccountSettings> {
    return AccountSettingsSchema.parse(await apiSend("PUT", `/me/main-account`, { player_id: playerId }));
  },
};
