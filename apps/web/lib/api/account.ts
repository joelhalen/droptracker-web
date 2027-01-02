import { apiGet, apiSend, withFallback, hasSessionCookie, ApiError } from "./_client";
import { env } from "../env";
import {
  AccountSettingsSchema,
  MyNitroBoostSchema,
  MyGroupMembershipsSchema,
  type MyGroupMemberships,
  NotificationPrefsSchema,
  ClaimPreviewSchema,
  ClaimDisputeSchema,
  ClaimResultSchema,
  MeSchema,
  MyDeathMessagesSchema,
  type MemberMessageType,
  type MyDeathMessages,
  type ClaimPreview,
  type ClaimDispute,
  type ClaimResult,
  type AccountSettings,
  type AccountSettingsPatch,
  type MyNitroBoost,
  type NotificationPrefs,
  type Me,
  MyClipCountsSchema,
  type MyClipCounts,
  ClipLibrarySchema,
  ClipsLinkSessionSchema,
  type ClipsLinkSession,
  type ClipLibrary,
  PlayerClipDetailSchema,
  SharedClipSchema,
  type SharedClip,
  type PlayerClipDetail,
  PlayerClipVideoSchema,
  type PlayerClipVideo,
} from "@droptracker/api-types";
import {
  mockAccountSettings,
  mockMyDeathMessages,
  mockClipLibrary,
  mockMe,
  mockClaimPreview,
  mockClaimResult,
} from "../mock-data";

export const accountApi = {

  async me(): Promise<Me | null> {
    try {
      return MeSchema.parse(await apiGet(`/me`, { authed: true }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return null;
      // In mock mode, treat any present session cookie (incl. the dev mock
      // login) as an authenticated mock user so the dashboard is demonstrable.
      if (env.useMockApi) return (await hasSessionCookie()) ? mockMe() : null;
      throw err;
    }
  },


  async settings(): Promise<AccountSettings> {
    return withFallback(
      async () => AccountSettingsSchema.parse(await apiGet(`/me/settings`, { authed: true })),
      () => mockAccountSettings(),
    );
  },


  async updateSettings(patch: AccountSettingsPatch): Promise<AccountSettings> {
    return withFallback(
      async () => AccountSettingsSchema.parse(await apiSend("PATCH", `/me`, patch)),
      () => ({ ...mockAccountSettings(), ...patch }),
    );
  },


  /** Which of the user's groups a Nitro boost on the DropTracker Discord
   * supports, plus the eligible groups and per-boost credit. */
  async myNitroBoost(): Promise<MyNitroBoost> {
    return withFallback(
      async () => MyNitroBoostSchema.parse(await apiGet(`/me/nitro-boost`, { authed: true })),
      () => ({
        per_boost_cents: 500,
        boost_slots: 1,
        designated_group_id: null,
        effective_group_id: null,
        groups: [],
      }),
    );
  },


  /** Choose which group your Discord boost supports (null = auto-pick). */
  async setMyNitroBoost(groupId: number | null): Promise<MyNitroBoost> {
    return withFallback(
      async () =>
        MyNitroBoostSchema.parse(await apiSend("POST", `/me/nitro-boost`, { group_id: groupId })),
      () => ({
        per_boost_cents: 500,
        boost_slots: 1,
        designated_group_id: groupId,
        effective_group_id: groupId,
        groups: [],
      }),
    );
  },


  /** Each linked account's clans, and the clans it left for good (ticket #571). */
  async myGroupMemberships(): Promise<MyGroupMemberships> {
    return withFallback(
      async () =>
        MyGroupMembershipsSchema.parse(await apiGet(`/me/group-memberships`, { authed: true })),
      () => ({ players: [] }),
    );
  },


  /** Leave a clan for good (`leave`), or take that back. A leave also stops the
   * clan's Wise Old Man roster sync from adding the account again. */
  async setGroupOptOut(
    playerId: number,
    groupId: number,
    leave: boolean,
  ): Promise<MyGroupMemberships> {
    return withFallback(
      async () =>
        MyGroupMembershipsSchema.parse(
          await apiSend(
            leave ? "POST" : "DELETE",
            `/me/players/${playerId}/groups/${groupId}/opt-out`,
            {},
          ),
        ),
      () => ({ players: [] }),
    );
  },


  /** Toggle one linked account's public visibility (players.hidden). */
  async setMyPlayerHidden(playerId: number, hidden: boolean): Promise<AccountSettings> {
    return withFallback(
      async () =>
        AccountSettingsSchema.parse(await apiSend("PATCH", `/me/players/${playerId}`, { hidden })),
      () => {
        const mock = mockAccountSettings();
        return {
          ...mock,
          players: mock.players.map((p) => (p.id === playerId ? { ...p, hidden } : p)),
        };
      },
    );
  },


  /** Undo the plugin's "Send Player Model": the profile follows the latest
   * outfit again. Only for the caller's own linked accounts. */
  async resetMyPinnedModel(playerId: number): Promise<void> {
    return withFallback(
      async () => {
        await apiSend("DELETE", `/me/players/${playerId}/pinned-model`, undefined);
      },
      () => undefined,
    );
  },


  /** In-game event notification prefs for every linked account (types are
   * server-driven — new notification types appear without a UI change). */
  async notificationPrefs(): Promise<NotificationPrefs> {
    return withFallback(
      async () =>
        NotificationPrefsSchema.parse(await apiGet(`/me/notification-prefs`, { authed: true })),
      () => ({ types: [], players: [] }),
    );
  },


  /** Replace one linked account's in-game notification prefs. */
  async setPlayerNotificationPrefs(
    playerId: number,
    prefs: Record<string, boolean>,
  ): Promise<NotificationPrefs> {
    return withFallback(
      async () =>
        NotificationPrefsSchema.parse(
          await apiSend("PUT", `/me/players/${playerId}/notification-prefs`, { prefs }),
        ),
      () => ({ types: [], players: [] }),
    );
  },


  /** Your own death messages for every linked account, with the limits, the
   * placeholders, and per group whether each account's message is posted. */
  async myDeathMessages(type: MemberMessageType = "death"): Promise<MyDeathMessages> {
    return withFallback(
      async () =>
        MyDeathMessagesSchema.parse(
          await apiGet(`/me/member-messages?type=${type}`, { authed: true }),
        ),
      () => mockMyDeathMessages(type),
    );
  },


  /** Replace one linked account's death messages ([] clears them). A message
   * the backend refuses is an ApiError(422) whose message says why. */
  async setMyDeathMessages(
    playerId: number,
    messages: string[],
    type: MemberMessageType = "death",
  ): Promise<MyDeathMessages> {
    return withFallback(
      async () =>
        MyDeathMessagesSchema.parse(
          await apiSend("PUT", `/me/players/${playerId}/member-messages?type=${type}`, {
            messages,
            type,
          }),
        ),
      () => {
        const mock = mockMyDeathMessages(type);
        return {
          ...mock,
          players: mock.players.map((p) => (p.id === playerId ? { ...p, messages } : p)),
        };
      },
    );
  },


  // --- Recorder clips (private to the account's owner) ---------------------
  /** How many clips each linked account has; accounts without any are left out. */
  async myClipCounts(): Promise<MyClipCounts> {
    return withFallback(
      async () => MyClipCountsSchema.parse(await apiGet(`/me/clips`, { authed: true })),
      () => ({ players: [] }),
    );
  },


  /** The clips of all of the caller's linked accounts, newest first. */
  async myClipLibrary(): Promise<ClipLibrary> {
    return withFallback(
      async () => ClipLibrarySchema.parse(await apiGet(`/me/clips/library`, { authed: true })),
      () => mockClipLibrary(),
    );
  },


  /** Trade the code of a plugin link for a session that opens one account's clips. */
  async openClipsLink(code: string): Promise<ClipsLinkSession> {
    return ClipsLinkSessionSchema.parse(await apiSend("POST", `/clips/link`, { code }));
  },


  /** One clip. Site staff may also read a clip that is not theirs. */
  async myClip(clipId: string): Promise<PlayerClipDetail> {
    return withFallback(
      async () =>
        PlayerClipDetailSchema.parse(await apiGet(`/me/clips/${clipId}`, { authed: true })),
      () => {
        const clip = mockClipLibrary().clips.find((c) => c.id === clipId);
        if (!clip) throw new ApiError(404, "No such clip.");
        return { ...clip, state: "stored", start: 0, error: null };
      },
    );
  },


  /** Prepare a clip for the viewer. Safe to repeat: this is also how the
   * viewer asks whether it is ready yet. */
  async openMyClip(clipId: string): Promise<PlayerClipDetail> {
    return PlayerClipDetailSchema.parse(await apiSend("POST", `/me/clips/${clipId}/open`, {}));
  },


  /** A clip from the link in a Discord post. Needs no session: the key is the permission. */
  async sharedClip(clipId: string, key: string): Promise<SharedClip> {
    return SharedClipSchema.parse(await apiGet(`/clips/shared/${clipId}/${key}`));
  },

  /** Prepare it for the viewer; repeated until it is ready. */
  async openSharedClip(clipId: string, key: string): Promise<SharedClip> {
    return SharedClipSchema.parse(await apiSend("POST", `/clips/shared/${clipId}/${key}/open`, {}));
  },


  /** Whether our server has an MP4 of the clip. */
  async getMyClipVideo(clipId: string): Promise<PlayerClipVideo> {
    return PlayerClipVideoSchema.parse(await apiGet(`/me/clips/${clipId}/video`, { authed: true }));
  },


  /** Have our server make the MP4, for a browser that cannot. */
  async makeMyClipVideo(clipId: string): Promise<PlayerClipVideo> {
    return PlayerClipVideoSchema.parse(await apiSend("POST", `/me/clips/${clipId}/video`, {}));
  },


  async deleteMyClip(clipId: string): Promise<void> {
    await apiSend("DELETE", `/me/clips/${clipId}`, undefined);
  },


  // --- RSN claim flow ----------------------------------------------------
  async claimPreview(rsn: string, guildId?: string): Promise<ClaimPreview> {
    const q = new URLSearchParams({ rsn });
    if (guildId) q.set("guild_id", guildId);
    return withFallback(
      async () =>
        ClaimPreviewSchema.parse(
          await apiGet(`/me/players/claim-preview?${q.toString()}`, { authed: true }),
        ),
      () => mockClaimPreview(rsn),
    );
  },


  async claimPlayer(input: { rsn: string; guild_id?: string }): Promise<ClaimResult> {
    return withFallback(
      async () => ClaimResultSchema.parse(await apiSend("POST", `/me/players/claim`, input)),
      () => mockClaimResult(input.rsn),
    );
  },


  async disputeClaim(rsn: string): Promise<ClaimDispute> {
    return withFallback(
      async () =>
        ClaimDisputeSchema.parse(await apiSend("POST", `/me/players/claim-dispute`, { rsn })),
      () => ({ ticket_id: 1, created: true }),
    );
  },


  async unclaimPlayer(playerId: number): Promise<{ ok: true }> {
    return withFallback(
      async () => {
        await apiSend("DELETE", `/me/players/${playerId}/claim`, undefined);
        return { ok: true } as const;
      },
      () => ({ ok: true }) as const,
    );
  },
};
