import { z } from "zod";
import { apiGet, apiSend, apiSendForm, withFallback } from "./_client";
import { type DiscordChannelList, type PbBossList } from "./types";
import {
  PluginRegistrationSchema,
  PluginRegistrationResultSchema,
  type PluginRegistration,
  type PluginRegistrationResult,
  GroupDiagnosticsSchema,
  SetupStatusSchema,
  type SetupStatus,
  EnableFeatureResultSchema,
  GroupFeaturesSchema,
  type EnableFeatureResult,
  type GroupFeatures,
  TestPostQueuedSchema,
  TestPostSchema,
  type TestPostStatus,
  GroupMembersPageSchema,
  GroupProfileSchema,
  BotInviteSchema,
  CreateGroupResultSchema,
  GuildStatusSchema,
  MyGuildsSchema,
  type BotInvite,
  type CreateGroupResult,
  type MyGuilds,
  WomGroupPreviewSchema,
  WomSyncResultSchema,
  type GroupDiscordRoles,
  GroupDiscordRolesSchema,
  type CreateGroupInput,
  type GroupConfigPatch,
  type RepostBoard,
  type GroupDiagnostics,
  type GroupMembersPage,
  type GroupMemberStatusFilter,
  type GroupProfile,
  type GuildStatus,
  type AuthorizedUsersResponse,
  AuthorizedUsersResponseSchema,
  type VerificationCodeIssueResponse,
  VerificationCodeIssueResponseSchema,
  type EventManagersResponse,
  EventManagersResponseSchema,
  type BlacklistEntryType,
  type NotificationBlacklist,
  NotificationBlacklistSchema,
  NotificationBlacklistMutationSchema,
  type SubmitCardInput,
  type SubmitCardList,
  SubmitCardListSchema,
  NOTIFICATION_BLACKLIST_LIMIT,
  type AlwaysListEntryType,
  type GroupMemberDeathMessages,
  GroupMemberDeathMessagesSchema,
  type MemberMessageType,
  type RegionList,
  RegionListSchema,
  type WomGroupPreview,
  type WomSyncResult,
} from "@droptracker/api-types";
import {
  mockDiagnostics,
  mockGroupConfig,
  mockGroupMembers,
  mockGroupProfile,
  mockGuildStatus,
  mockAuthorizedUsers,
  mockEventManagers,
  mockNotificationBlacklist,
  mockGroupMemberDeathMessages,
  mockBotInvite,
  mockManageableGuilds,
  mockGroupFeatures,
  mockWomLookup,
  mockWomSync,
} from "../mock-data";

export const groupsApi = {

  async group(id: number): Promise<GroupProfile> {
    return withFallback(
      async () => GroupProfileSchema.parse(await apiGet(`/groups/${id}`, { revalidate: 30 })),
      () => mockGroupProfile(id),
    );
  },


  /** Upload a group icon (multipart 'file'); returns the stored public URL. */
  async uploadGroupIcon(groupId: number, form: FormData): Promise<{ icon_url: string }> {
    return z
      .object({ icon_url: z.string() })
      .parse(await apiSendForm("POST", `/groups/${groupId}/icon`, form));
  },


  async deleteGroupIcon(groupId: number): Promise<void> {
    await apiSend("DELETE", `/groups/${groupId}/icon`, {});
  },


  async groupConfig(groupId: number): Promise<Record<string, string | number | boolean | null>> {
    return withFallback(
      async () =>
        (await apiGet(`/groups/${groupId}/config`, { authed: true })) as Record<
          string,
          string | number | boolean | null
        >,
      () => mockGroupConfig(),
    );
  },


  /**
   * What a brand-new group starts with, per config key: the template group's
   * rows, which differ from the registry defaults on a few keys. Drives the
   * settings page's "changed from default" view. Mock mode answers `{}`, which
   * makes the page fall back to the registry defaults.
   */
  async groupConfigStartingValues(groupId: number): Promise<Record<string, string | number | boolean | null>> {
    return withFallback(
      async () =>
        z
          .record(z.union([z.string(), z.number(), z.boolean(), z.null()]))
          .parse(await apiGet(`/groups/${groupId}/config/starting-values`, { authed: true })),
      () => ({}),
    );
  },


  /** Text channels in the group's linked Discord guild, cached by the bot (never a live Discord call). */
  async groupDiscordChannels(groupId: number): Promise<DiscordChannelList> {
    return withFallback(
      async () =>
        (await apiGet(`/groups/${groupId}/discord-channels`, {
          authed: true,
        })) as DiscordChannelList,
      () => ({
        channels: [
          { id: "111111111111111111", name: "drops", position: 0, type: "text" as const },
          { id: "222222222222222222", name: "lootboard", position: 1, type: "text" as const },
          { id: "333333333333333333", name: "announcements", position: 2, type: "text" as const, announcement: true },
          { id: "666666666666666666", name: "achievements", position: 3, type: "forum" as const },
          {
            id: "777777777777777777",
            name: "drops",
            position: 3,
            type: "thread" as const,
            parent_id: "666666666666666666",
          },
          {
            id: "888888888888888888",
            name: "personal-bests",
            position: 3,
            type: "thread" as const,
            parent_id: "666666666666666666",
          },
        ],
        cached: true,
      }),
    );
  },


  /** Boss names that have PBs stored, for the Hall of Fame boss picker. */
  async groupPbBosses(groupId: number): Promise<PbBossList> {
    return withFallback(
      async () => (await apiGet(`/groups/${groupId}/pb-bosses`, { authed: true })) as PbBossList,
      () => ({
        bosses: ["Chambers Of Xeric", "Theatre Of Blood", "Tombs Of Amascut", "Vorkath", "Zulrah"],
        cached: true,
      }),
    );
  },


  /** Start a standing board over in its channel (the bot posts a fresh one). */
  async repostGroupBoard(groupId: number, board: RepostBoard): Promise<{ ok: true }> {
    await apiSend("POST", `/groups/${groupId}/boards/${board}/repost`, {});
    return { ok: true } as const;
  },
  async updateGroupConfig(groupId: number, patch: GroupConfigPatch): Promise<{ ok: true }> {
    return withFallback(
      async () => {
        await apiSend("PATCH", `/groups/${groupId}/config`, patch);
        return { ok: true } as const;
      },
      () => ({ ok: true }) as const,
    );
  },


  // --- Announcements (write) --------------------------------------------
  /** Roles of the group's linked guild (bot-cached; stale=true while warming). */
  async groupDiscordRoles(groupId: number): Promise<GroupDiscordRoles> {
    return withFallback(
      async () =>
        GroupDiscordRolesSchema.parse(
          await apiGet(`/groups/${groupId}/discord/roles`, { authed: true }),
        ),
      () => ({
        roles: [
          { id: "111111111111111111", name: "Clanmate", position: 2 },
          { id: "222222222222222222", name: "Events", position: 1 },
        ],
        stale: false,
      }),
    );
  },


  // --- Group admin -------------------------------------------------------
  /** A group being registered from the RuneLite plugin (no mock: it only
   *  means anything against a real backend). */
  async pluginRegistration(id: string): Promise<PluginRegistration> {
    return PluginRegistrationSchema.parse(
      await apiGet(`/plugin-registrations/${encodeURIComponent(id)}`, { authed: true }),
    );
  },

  async completePluginRegistration(id: string, guildId: string): Promise<PluginRegistrationResult> {
    return PluginRegistrationResultSchema.parse(
      await apiSend("POST", `/plugin-registrations/${encodeURIComponent(id)}/complete`, {
        guild_id: guildId,
      }),
    );
  },

  async groupMembers(
    groupId: number,
    page = 1,
    q?: string,
    status?: GroupMemberStatusFilter,
  ): Promise<GroupMembersPage> {
    const params = new URLSearchParams({ page: String(page) });
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    return withFallback(
      async () =>
        GroupMembersPageSchema.parse(
          await apiGet(`/groups/${groupId}/members?${params}`, { authed: true }),
        ),
      () => mockGroupMembers(groupId, page),
    );
  },


  // --- Authorized users (post-creation admin management) -----------------
  async groupAuthorizedUsers(groupId: number): Promise<AuthorizedUsersResponse> {
    return withFallback(
      async () =>
        AuthorizedUsersResponseSchema.parse(
          await apiGet(`/groups/${groupId}/authorized-users`, { authed: true }),
        ),
      () => mockAuthorizedUsers(),
    );
  },


  /** Add by Discord ID (snowflake) or DropTracker username. */
  async addGroupAuthorizedUser(
    groupId: number,
    identifier: string,
  ): Promise<AuthorizedUsersResponse> {
    return withFallback(
      async () =>
        AuthorizedUsersResponseSchema.parse(
          await apiSend("POST", `/groups/${groupId}/authorized-users`, { identifier }),
        ),
      () => mockAuthorizedUsers(),
    );
  },


  async removeGroupAuthorizedUser(
    groupId: number,
    target: { user_id?: number | null; discord_id?: string | null },
  ): Promise<AuthorizedUsersResponse> {
    return withFallback(
      async () =>
        AuthorizedUsersResponseSchema.parse(
          await apiSend("DELETE", `/groups/${groupId}/authorized-users`, target),
        ),
      () => mockAuthorizedUsers(),
    );
  },


  /** web86a: hand the group to one of its existing admins (owner-only). */
  async transferGroupOwnership(
    groupId: number,
    userId: number,
  ): Promise<AuthorizedUsersResponse> {
    return withFallback(
      async () =>
        AuthorizedUsersResponseSchema.parse(
          await apiSend("POST", `/groups/${groupId}/ownership/transfer`, {
            user_id: userId,
          }),
        ),
      () => mockAuthorizedUsers(),
    );
  },


  /** web86a: take the owner seat of a group that has none (any admin, once). */
  async claimGroupOwnership(groupId: number): Promise<AuthorizedUsersResponse> {
    return withFallback(
      async () =>
        AuthorizedUsersResponseSchema.parse(
          await apiSend("POST", `/groups/${groupId}/ownership/claim`, {}),
        ),
      () => mockAuthorizedUsers(),
    );
  },


  /** web86a: does Discord "Manage Server" still confer admin? (owner-only) */
  async setGroupAdminPolicy(
    groupId: number,
    discordPermsGrantAdmin: boolean,
  ): Promise<AuthorizedUsersResponse> {
    return withFallback(
      async () =>
        AuthorizedUsersResponseSchema.parse(
          await apiSend("PATCH", `/groups/${groupId}/admin-policy`, {
            discord_perms_grant_admin: discordPermsGrantAdmin,
          }),
        ),
      () => mockAuthorizedUsers(),
    );
  },


  /** web141a: create the plugin verification code and show it once (owner). */
  async revealGroupVerificationCode(groupId: number): Promise<VerificationCodeIssueResponse> {
    return VerificationCodeIssueResponseSchema.parse(
      await apiSend("POST", `/groups/${groupId}/verification-code/reveal`, {}),
    );
  },


  /** web141a: replace the active code with a new one, shown once (owner). */
  async resetGroupVerificationCode(groupId: number): Promise<VerificationCodeIssueResponse> {
    return VerificationCodeIssueResponseSchema.parse(
      await apiSend("POST", `/groups/${groupId}/verification-code/reset`, {}),
    );
  },


  // --- Event managers (web64a: full event control, no group admin) --------
  async groupEventManagers(groupId: number): Promise<EventManagersResponse> {
    return withFallback(
      async () =>
        EventManagersResponseSchema.parse(
          await apiGet(`/groups/${groupId}/event-managers`, { authed: true }),
        ),
      () => mockEventManagers(),
    );
  },


  /** Add by Discord ID (snowflake) or DropTracker username. */
  async addGroupEventManager(
    groupId: number,
    identifier: string,
  ): Promise<EventManagersResponse> {
    return withFallback(
      async () =>
        EventManagersResponseSchema.parse(
          await apiSend("POST", `/groups/${groupId}/event-managers`, { identifier }),
        ),
      () => mockEventManagers(),
    );
  },


  async removeGroupEventManager(
    groupId: number,
    userId: number,
  ): Promise<EventManagersResponse> {
    return withFallback(
      async () =>
        EventManagersResponseSchema.parse(
          await apiSend("DELETE", `/groups/${groupId}/event-managers`, { user_id: userId }),
        ),
      () => mockEventManagers(),
    );
  },


  async setHiddenPlayer(groupId: number, playerId: number, hidden: boolean): Promise<{ ok: true }> {
    return withFallback(
      async () => {
        await apiSend("PATCH", `/groups/${groupId}/hidden-players`, {
          player_id: playerId,
          hidden,
        });
        return { ok: true } as const;
      },
      () => ({ ok: true }) as const,
    );
  },


  /**
   * Items / NPCs this group never wants announced in its Discord channels.
   * Muting is announcement-only — the submission is still recorded, scored and
   * counted everywhere else.
   */
  async groupNotificationBlacklist(groupId: number): Promise<NotificationBlacklist> {
    return withFallback(
      async () =>
        NotificationBlacklistSchema.parse(
          await apiGet(`/groups/${groupId}/notification-blacklist`, { authed: true }),
        ),
      () => mockNotificationBlacklist(),
    );
  },


  /** The clan's Submit cards. Each write answers with the whole list. */
  async groupSubmitCards(groupId: number): Promise<SubmitCardList> {
    return withFallback(
      async () => SubmitCardListSchema.parse(await apiGet(`/groups/${groupId}/submit-cards`, { authed: true })),
      () => ({ cards: [], limit: 10 }),
    );
  },

  async saveGroupSubmitCard(
    groupId: number,
    cardId: number | null,
    card: SubmitCardInput,
  ): Promise<SubmitCardList> {
    return withFallback(
      async () =>
        SubmitCardListSchema.parse(
          cardId == null
            ? await apiSend("POST", `/groups/${groupId}/submit-cards`, card)
            : await apiSend("PATCH", `/groups/${groupId}/submit-cards/${cardId}`, card),
        ),
      () => ({ cards: [{ ...card, id: cardId ?? 1, posted: false }], limit: 10 }),
    );
  },

  async deleteGroupSubmitCard(groupId: number, cardId: number): Promise<SubmitCardList> {
    return withFallback(
      async () =>
        SubmitCardListSchema.parse(await apiSend("DELETE", `/groups/${groupId}/submit-cards/${cardId}`, {})),
      () => ({ cards: [], limit: 10 }),
    );
  },

  /** The named areas a "region" blacklist entry can be added under. Static
   * reference data, but group-scoped so it rides the same admin auth as the
   * rest of the blacklist. An empty list on failure keeps the picker usable —
   * a numeric region id is still addable by hand. */
  async groupBlacklistRegions(groupId: number, q = ""): Promise<RegionList> {
    const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
    return withFallback(
      async () =>
        RegionListSchema.parse(
          await apiGet(`/groups/${groupId}/notification-blacklist/regions${query}`, {
            authed: true,
          }),
        ),
      () => ({ regions: [], types: [] }),
    );
  },

  /** Add one entry. `gameId` is the item/npc id behind the picker's icon; pass
   * null for a hand-typed name the catalog may not carry. The backend is
   * idempotent, so re-adding what is already muted returns the same list. */
  async addGroupNotificationBlacklistEntry(
    groupId: number,
    entryType: BlacklistEntryType,
    name: string,
    gameId: number | null = null,
  ): Promise<NotificationBlacklist> {
    return withFallback(
      async () =>
        NotificationBlacklistMutationSchema.parse(
          await apiSend("POST", `/groups/${groupId}/notification-blacklist`, {
            entry_type: entryType,
            name,
            game_id: gameId,
          }),
        ),
      () => mockNotificationBlacklist(),
    );
  },


  async removeGroupNotificationBlacklistEntry(
    groupId: number,
    entryId: number,
  ): Promise<NotificationBlacklist> {
    return withFallback(
      async () =>
        NotificationBlacklistMutationSchema.parse(
          await apiSend("DELETE", `/groups/${groupId}/notification-blacklist/${entryId}`, {}),
        ),
      () => mockNotificationBlacklist(),
    );
  },


  /**
   * The blacklist's inverse: items and NPCs this group ALWAYS wants announced,
   * even below its minimum notification value (the "notable" zero-value kits
   * and pieces the plugin force-screenshots). Same wire shape as the blacklist,
   * so the same schemas parse it; mock mode starts it empty — an always-list
   * has no sensible sample content the way a muted-junk list does.
   */
  async groupNotificationAlwaysList(groupId: number): Promise<NotificationBlacklist> {
    return withFallback(
      async () =>
        NotificationBlacklistSchema.parse(
          await apiGet(`/groups/${groupId}/notification-always-list`, { authed: true }),
        ),
      () => ({ entries: [], limit: NOTIFICATION_BLACKLIST_LIMIT }),
    );
  },


  /** Add one always-announce entry (items and NPCs only — no regions). The
   * backend is idempotent, so re-adding what is already listed returns the
   * same list. */
  async addGroupNotificationAlwaysListEntry(
    groupId: number,
    entryType: AlwaysListEntryType,
    name: string,
    gameId: number | null = null,
  ): Promise<NotificationBlacklist> {
    return withFallback(
      async () =>
        NotificationBlacklistMutationSchema.parse(
          await apiSend("POST", `/groups/${groupId}/notification-always-list`, {
            entry_type: entryType,
            name,
            game_id: gameId,
          }),
        ),
      () => ({ entries: [], limit: NOTIFICATION_BLACKLIST_LIMIT }),
    );
  },


  async removeGroupNotificationAlwaysListEntry(
    groupId: number,
    entryId: number,
  ): Promise<NotificationBlacklist> {
    return withFallback(
      async () =>
        NotificationBlacklistMutationSchema.parse(
          await apiSend("DELETE", `/groups/${groupId}/notification-always-list/${entryId}`, {}),
        ),
      () => ({ entries: [], limit: NOTIFICATION_BLACKLIST_LIMIT }),
    );
  },


  /** Members' own death messages as this group sees them: everyone who wrote
   * one, everyone the group blocked, and whether the group posts them at all. */
  async groupMemberDeathMessages(
    groupId: number,
    type: MemberMessageType = "death",
  ): Promise<GroupMemberDeathMessages> {
    return withFallback(
      async () =>
        GroupMemberDeathMessagesSchema.parse(
          await apiGet(`/groups/${groupId}/member-messages?type=${type}`, { authed: true }),
        ),
      () => mockGroupMemberDeathMessages(type),
    );
  },


  /** Block (or unblock) one member's own messages in this group's channels.
   * Idempotent both ways; returns the whole review payload. */
  async setGroupMemberDeathMessageBlock(
    groupId: number,
    playerId: number,
    blocked: boolean,
    type: MemberMessageType = "death",
  ): Promise<GroupMemberDeathMessages> {
    return withFallback(
      async () =>
        GroupMemberDeathMessagesSchema.parse(
          await apiSend(
            blocked ? "PUT" : "DELETE",
            `/groups/${groupId}/member-messages/${playerId}/block?type=${type}`,
            {},
          ),
        ),
      () => {
        const mock = mockGroupMemberDeathMessages(type);
        return {
          ...mock,
          members: mock.members.map((m) => (m.id === playerId ? { ...m, blocked } : m)),
        };
      },
    );
  },


  async womSync(groupId: number): Promise<WomSyncResult> {
    return withFallback(
      async () =>
        WomSyncResultSchema.parse(await apiSend("POST", `/groups/${groupId}/wom-sync`, {})),
      () => mockWomSync(),
    );
  },


  async diagnostics(groupId: number, days?: number): Promise<GroupDiagnostics> {
    const suffix = days ? `?days=${days}` : "";
    return withFallback(
      async () =>
        GroupDiagnosticsSchema.parse(
          await apiGet(`/groups/${groupId}/diagnostics${suffix}`, { authed: true }),
        ),
      () => mockDiagnostics(days),
    );
  },


  // --- Group creation wizard --------------------------------------------
  async womLookup(womId: number): Promise<WomGroupPreview> {
    return withFallback(
      async () =>
        WomGroupPreviewSchema.parse(await apiGet(`/groups/wom-lookup/${womId}`, { authed: true })),
      () => mockWomLookup(womId),
    );
  },


  async guildStatus(guildId: string, opts?: { refresh?: boolean }): Promise<GuildStatus> {
    // refresh=1 busts the backend's 5-minute bot-presence cache — used by the
    // wizard's invite-the-bot poll so a fresh invite is detected promptly.
    const suffix = opts?.refresh ? "?refresh=1" : "";
    return withFallback(
      async () =>
        GuildStatusSchema.parse(
          await apiGet(`/groups/guild-status/${encodeURIComponent(guildId)}${suffix}`, {
            authed: true,
          }),
        ),
      () => mockGuildStatus(guildId),
    );
  },


  async createGroup(input: CreateGroupInput): Promise<CreateGroupResult> {
    return withFallback(
      async () => CreateGroupResultSchema.parse(await apiSend("POST", `/groups`, input)),
      () => ({
        id: Math.floor(100 + Math.random() * 900),
        name: input.name,
        wom_id: input.wom_id,
        guild_id: input.guild_id,
      }),
    );
  },


  /** The group setup checklist (web138a): bot, channels, posting, WOM, plugin. */
  async groupSetupStatus(groupId: number): Promise<SetupStatus> {
    return SetupStatusSchema.parse(await apiGet(`/groups/${groupId}/setup-status`, { authed: true }));
  },


  /** What the group can switch on, and whether it has (db/group_features.py). */
  async groupFeatures(groupId: number): Promise<GroupFeatures> {
    return withFallback(
      async () => GroupFeaturesSchema.parse(await apiGet(`/groups/${groupId}/features`, { authed: true })),
      () => mockGroupFeatures(groupId),
    );
  },

  /** Switch one feature on; channel features need a channel id. */
  async enableGroupFeature(groupId: number, key: string, channelId?: string | null): Promise<EnableFeatureResult> {
    return withFallback(
      async () =>
        EnableFeatureResultSchema.parse(
          await apiSend("POST", `/groups/${groupId}/features/${encodeURIComponent(key)}`, {
            channel_id: channelId ?? null,
          }),
        ),
      () => ({ ok: true, feature: { ...mockGroupFeatures(groupId).features.find((f) => f.key === key)!, status: "on" as const } }),
    );
  },

  /** Queue a test post in one of the group's channels; resolves to its id. */
  async sendTestPost(groupId: number, channelId: string): Promise<number> {
    return withFallback(
      async () =>
        TestPostQueuedSchema.parse(
          await apiSend("POST", `/groups/${groupId}/test-post`, { channel_id: channelId }),
        ).id,
      () => 1,
    );
  },

  /** Whether a test post reached Discord. */
  async testPostStatus(groupId: number, postId: number): Promise<TestPostStatus> {
    return withFallback(
      async () =>
        TestPostSchema.parse(await apiGet(`/groups/${groupId}/test-post/${postId}`, { authed: true })).status,
      () => "sent" as const,
    );
  },

  /** Queue the members' getting-started guide for a Discord channel. */
  async postMemberGuide(groupId: number, channelId: string): Promise<void> {
    await withFallback(
      async () => apiSend("POST", `/groups/${groupId}/member-guide`, { channel_id: channelId }),
      () => ({ ok: true }),
    );
  },

  /** Discord servers the caller can manage (wizard server picker). */
  async manageableGuilds(): Promise<MyGuilds> {
    return withFallback(
      async () => MyGuildsSchema.parse(await apiGet(`/me/guilds`, { authed: true })),
      () => ({ guilds: mockManageableGuilds(), cached: true }),
    );
  },


  /** Public bot application info for the wizard's "Invite the bot" button. */
  async botInvite(): Promise<BotInvite> {
    return withFallback(
      async () => BotInviteSchema.parse(await apiGet(`/meta/bot-invite`, { revalidate: 3600 })),
      () => mockBotInvite(),
    );
  },
};
