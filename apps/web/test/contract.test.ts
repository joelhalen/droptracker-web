import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EventPayoutsSchema,
  B2UsageSchema,
  BackupOffsiteSchema,
  BackupOverviewSchema,
  AdminLookupResponseSchema,
  AdminSubscriptionsOverviewSchema,
  AnnouncementPageSchema,
  AdminTicketPageSchema,
  FileTransferPageSchema,
  TesterBuildsSchema,
  AdminTesterBuildsSchema,
  ChatThreadSchema,
  ChatMessageSchema,
  GroupNoticePageSchema,
  InboxSchema,
  InboxReadAllSchema,
  StaffChatsPageSchema,
  StaffUserSearchSchema,
  STAFF_CHAT_KINDS,
  TicketMessageSchema,
  GroupSubscriptionSchema,
  GroupSubscriptionSummarySchema,
  EventDetailSchema,
  EventTeamDetailSchema,
  EventTeamsResponseSchema,
  EventSummarySchema,
  EventPrizePotSchema,
  EventTeamDiscordConfigSchema,
  TeamNotificationsSchema,
  TaskBreakdownSchema,
  BingoCellSchema,
  EventProgressSchema,
  TicketDetailSchema,
  TicketPageSchema,
  GroupConfigPatchSchema,
  LeaderboardPageSchema,
  LootboardSchema,
  PlatformBossesSchema,
  PlatformSummarySchema,
  LootSweepBoardSchema,
  EventCompetitionBoardSchema,
  CompetitionPlayerDetailSchema,
  WomCompetitionPreviewSchema,
  WomReadinessSchema,
  LootSweepReceiptsSchema,
  ItemDetailSchema,
  ManualSubmissionReviewResultSchema,
  MeSchema,
  AuthorizedUsersResponseSchema,
  EventManagersResponseSchema,
  NotificationBlacklistSchema,
  MyDeathMessagesSchema,
  GroupMemberDeathMessagesSchema,
  EventPlayersResponseSchema,
  EventPlayerDetailSchema,
  NpcDetailSchema,
  NpcDropTableSchema,
  PbBossBoardSchema,
  PbBossIndexSchema,
  PlayerLootTrackerSchema,
  PlayerProfileSchema,
  SearchResultsSchema,
  ResolveResultSchema,
  ServiceStatusSchema,
  SupportersSchema,
  BotInviteSchema,
  ClaimPreviewSchema,
  ClaimResultSchema,
  MyGuildsSchema,
  RecapSchema,
  RecapIndexSchema,
  allConfigKeys,
  comingSoonNote,
  getConfigField,
  GROUP_CONFIG_FIELDS,
  type ConfigField,
} from "@droptracker/api-types";
import openapi from "@droptracker/api-types/openapi" with { type: "json" };
import {
  mockB2Usage,
  mockBackupOffsite,
  mockBackupOverview,
  mockAnnouncements,
  mockEvent,
  mockEventLootSweep,
  mockEventCompetition,
  mockCompetitionPlayerDetail,
  mockWomCompetitionPreview,
  mockWomReadiness,
  mockEventLootSweepReceipts,
  mockEventTeam,
  mockEventTeams,
  mockEvents,
  mockAdminSubscriptionsOverview,
  mockAdminTickets,
  mockGroupSubscription,
  mockItemDetail,
  mockNpcDetail,
  mockNpcDropTable,
  mockSearch,
  mockGroupSubscriptionSummary,
  mockLookup,
  mockLootboard,
  mockPlatformBosses,
  mockPlatformSummary,
  mockChatMessages,
  mockChatThreads,
  mockCreatedTicket,
  mockGroupNotices,
  mockInbox,
  mockInboxReadAll,
  mockStaffChats,
  mockStaffUserHits,
  mockTicketReply,
  mockFileTransfers,
  mockTesterBuilds,
  mockAdminTesterBuilds,
  mockMyTickets,
  mockTicket,
  mockMe,
  mockAuthorizedUsers,
  mockEventManagers,
  mockNotificationBlacklist,
  mockMyDeathMessages,
  mockGroupMemberDeathMessages,
  mockEventPlayers,
  mockEventPlayerDetail,
  mockPbBoard,
  mockPbBosses,
  mockPlayerLeaderboard,
  mockPlayerLoot,
  mockPlayerProfile,
  mockResolve,
  mockServices,
  mockSupporters,
  mockBotInvite,
  mockClaimPreview,
  mockClaimResult,
  mockManageableGuilds,
} from "../lib/mock-data";

// Contract test: every path the BFF client calls must exist in the published
// OpenAPI spec (FRONTEND_PLAN.md §20.4 "contract test against OpenAPI").
test("OpenAPI spec declares the public-read surface the BFF consumes", () => {
  const paths = Object.keys((openapi as { paths: Record<string, unknown> }).paths);
  for (const expected of [
    "/leaderboards/players",
    "/leaderboards/groups",
    "/players/{playerId}",
    "/groups/{groupId}",
    "/announcements",
    "/me",
    "/npcs/{npcId}",
    "/npcs/{npcId}/drop-table",
    "/items/{itemId}",
    "/resolve/{kind}",
    "/recaps/{scope}/{subjectId}/{period}",
    "/recaps/{scope}/{subjectId}",
  ]) {
    assert.ok(paths.includes(expected), `OpenAPI missing path ${expected}`);
  }
});

// The mock payloads must satisfy the shared Zod schemas, guaranteeing the
// fallback data matches the contract the real API will return.
test("mock payloads validate against shared schemas", () => {
  assert.doesNotThrow(() => LeaderboardPageSchema.parse(mockPlayerLeaderboard(1, 10)));
  assert.doesNotThrow(() => PlayerProfileSchema.parse(mockPlayerProfile(42)));
  assert.doesNotThrow(() => PlayerLootTrackerSchema.parse(mockPlayerLoot(42)));
  assert.doesNotThrow(() => PlayerLootTrackerSchema.parse(mockPlayerLoot(42, "all")));
  assert.doesNotThrow(() => AnnouncementPageSchema.parse(mockAnnouncements()));
  assert.doesNotThrow(() => MeSchema.parse(mockMe()));
  assert.doesNotThrow(() => AuthorizedUsersResponseSchema.parse(mockAuthorizedUsers()));
  assert.doesNotThrow(() => EventManagersResponseSchema.parse(mockEventManagers()));
  assert.doesNotThrow(() => NotificationBlacklistSchema.parse(mockNotificationBlacklist()));
  assert.doesNotThrow(() => MyDeathMessagesSchema.parse(mockMyDeathMessages()));
  assert.doesNotThrow(() => GroupMemberDeathMessagesSchema.parse(mockGroupMemberDeathMessages()));
  assert.doesNotThrow(() => EventPlayersResponseSchema.parse(mockEventPlayers(1)));
  assert.doesNotThrow(() => EventPlayerDetailSchema.parse(mockEventPlayerDetail(1, 2001)));
  assert.doesNotThrow(() => ServiceStatusSchema.array().parse(mockServices()));
  assert.doesNotThrow(() => BackupOverviewSchema.parse(mockBackupOverview()));
  assert.doesNotThrow(() => BackupOffsiteSchema.parse(mockBackupOffsite()));
  assert.doesNotThrow(() => B2UsageSchema.parse(mockB2Usage()));
  assert.doesNotThrow(() => AdminLookupResponseSchema.parse(mockLookup("zez")));
  assert.doesNotThrow(() => LootboardSchema.parse(mockLootboard(42, "all")));
  assert.doesNotThrow(() => PlatformSummarySchema.parse(mockPlatformSummary()));
  assert.doesNotThrow(() => PlatformBossesSchema.parse(mockPlatformBosses()));
  assert.doesNotThrow(() => EventSummarySchema.array().parse(mockEvents()));
  assert.doesNotThrow(() => EventDetailSchema.parse(mockEvent(1)));
  assert.doesNotThrow(() => EventDetailSchema.parse(mockEvent(3)));
  assert.doesNotThrow(() => EventDetailSchema.parse(mockEvent(4)));
  // SOTW/BOTW (web105a): the competition detail + board + drill-in mocks.
  assert.doesNotThrow(() => EventDetailSchema.parse(mockEvent(6)));
  assert.doesNotThrow(() => EventCompetitionBoardSchema.parse(mockEventCompetition(6)));
  // Team race (event 7): teams on the board, team fields on the rows.
  assert.doesNotThrow(() => EventDetailSchema.parse(mockEvent(7)));
  assert.doesNotThrow(() => EventCompetitionBoardSchema.parse(mockEventCompetition(7)));
  assert.doesNotThrow(() =>
    CompetitionPlayerDetailSchema.parse(mockCompetitionPlayerDetail(6, 1337)),
  );
  assert.doesNotThrow(() =>
    WomCompetitionPreviewSchema.parse(mockWomCompetitionPreview("90210")),
  );
  assert.doesNotThrow(() => WomReadinessSchema.parse(mockWomReadiness(101)));
  assert.doesNotThrow(() => LootSweepBoardSchema.parse(mockEventLootSweep(3)));
  assert.doesNotThrow(() => LootSweepBoardSchema.parse(mockEventLootSweep(4)));
  assert.doesNotThrow(() =>
    LootSweepReceiptsSchema.parse(mockEventLootSweepReceipts(3, 41, "Armadyl helmet")),
  );
  assert.doesNotThrow(() => EventTeamDetailSchema.parse(mockEventTeam(1, 21)));
  assert.doesNotThrow(() => EventTeamsResponseSchema.parse(mockEventTeams(1)));
  assert.doesNotThrow(() => GroupSubscriptionSchema.parse(mockGroupSubscription(101)));
  assert.doesNotThrow(() =>
    GroupSubscriptionSummarySchema.parse(mockGroupSubscriptionSummary(101)),
  );
  assert.doesNotThrow(() =>
    AdminSubscriptionsOverviewSchema.parse(mockAdminSubscriptionsOverview()),
  );
  assert.doesNotThrow(() => TicketPageSchema.parse(mockMyTickets()));
  assert.doesNotThrow(() => TicketDetailSchema.parse(mockTicket(2)));
  assert.doesNotThrow(() => AdminTicketPageSchema.parse(mockAdminTickets()));
  assert.doesNotThrow(() => FileTransferPageSchema.parse(mockFileTransfers()));
  // Plugin test builds: the tester page and the staff view both render
  // straight off these in mock mode.
  assert.doesNotThrow(() => TesterBuildsSchema.parse(mockTesterBuilds()));
  assert.doesNotThrow(() => AdminTesterBuildsSchema.parse(mockAdminTesterBuilds()));
  // Chat (web96a): the mock thread and every entry type it renders — system,
  // both sides, and a tombstoned row — must satisfy the wire schema, since
  // USE_MOCK_API drives the whole invitation page off them.
  assert.doesNotThrow(() => ChatThreadSchema.array().parse(mockChatThreads));
  assert.doesNotThrow(() => ChatMessageSchema.array().parse(mockChatMessages));
  // Support widget (web102a): the federated inbox (one item of every kind)
  // plus the web ticket-creation/reply fallbacks.
  assert.doesNotThrow(() => InboxSchema.parse(mockInbox()));
  assert.doesNotThrow(() =>
    TicketDetailSchema.parse(
      mockCreatedTicket({ type: "support", body: "My drops stopped tracking yesterday." }),
    ),
  );
  assert.doesNotThrow(() =>
    TicketMessageSchema.parse(mockTicketReply({ content: "Thanks, that fixed it!" })),
  );
  // A reply with images: the posted KEYS must come back as resolved ticket
  // attachments (filename/url/type/size), which is what the transcript renders.
  assert.doesNotThrow(() =>
    TicketMessageSchema.parse(
      mockTicketReply({ content: "", attachments: [{ key: "dt_uploads/mock-shot.png" }] }),
    ),
  );
  assert.doesNotThrow(() => InboxReadAllSchema.parse(mockInboxReadAll()));
  // Staff thread index, per browsable kind — `event_invite` is the clan-chats
  // console, and its rows must satisfy the same thread schema.
  for (const kind of STAFF_CHAT_KINDS) {
    assert.doesNotThrow(() => StaffChatsPageSchema.parse(mockStaffChats(kind)));
  }
  assert.doesNotThrow(() => StaffUserSearchSchema.parse(mockStaffUserHits("zez")));
  assert.doesNotThrow(() => GroupNoticePageSchema.parse(mockGroupNotices()));
  assert.doesNotThrow(() => SupportersSchema.parse(mockSupporters()));
  assert.doesNotThrow(() => PbBossIndexSchema.parse(mockPbBosses()));
  assert.doesNotThrow(() => PbBossIndexSchema.parse(mockPbBosses(101)));
  assert.doesNotThrow(() => PbBossBoardSchema.parse(mockPbBoard(13696)));
  assert.doesNotThrow(() => PbBossBoardSchema.parse(mockPbBoard(13696, 101)));
  assert.doesNotThrow(() => NpcDetailSchema.parse(mockNpcDetail(8060)));
  assert.doesNotThrow(() => NpcDropTableSchema.parse(mockNpcDropTable(8060)));
  assert.doesNotThrow(() => ItemDetailSchema.parse(mockItemDetail(22006)));
  assert.doesNotThrow(() => SearchResultsSchema.parse(mockSearch("vork")));
  // Slug resolution: a single match and an ambiguous (disambiguation) result.
  assert.doesNotThrow(() => ResolveResultSchema.parse(mockResolve("npc", "vorkath")));
  assert.doesNotThrow(() => ResolveResultSchema.parse(mockResolve("group", "dup-clan")));
  // RSN claim + group wizard support (every magic-RSN branch stays in contract).
  assert.doesNotThrow(() => MyGuildsSchema.parse({ guilds: mockManageableGuilds(), cached: true }));
  assert.doesNotThrow(() => BotInviteSchema.parse(mockBotInvite()));
  for (const rsn of ["new player", "taken name", "mine rsn", "clan mate", "Regular Rsn"]) {
    assert.doesNotThrow(() => ClaimPreviewSchema.parse(mockClaimPreview(rsn)));
    assert.doesNotThrow(() => ClaimResultSchema.parse(mockClaimResult(rsn)));
  }
});

// Older API deployments answer /search without npcs/items — the schema must
// default them to empty arrays rather than failing the whole search page.
test("SearchResults tolerates missing npcs/items sections", () => {
  const parsed = SearchResultsSchema.parse({ players: [], groups: [] });
  assert.deepEqual(parsed.npcs, []);
  assert.deepEqual(parsed.items, []);
});

// The backend serializes an empty event description as JSON null (not omitted).
// A plain `.optional()` on the Zod schema rejected null, so a single
// description-less event made the whole /events list parse throw and blanked
// the group-admin events page. Lock in that null (and undefined) are accepted.
test("EventSummary accepts null/absent description", () => {
  const base = {
    id: 1,
    group_id: 267,
    name: "Koeppy Test",
    status: "draft" as const,
    starts_at: null,
    ends_at: null,
    has_bingo: false,
    formation_mode: "admin_assign" as const,
    requires_confirmation: false,
    submission_policy: "all" as const,
    board_size: 5,
    bonus_line_points: 0,
    bonus_blackout_points: 0,
  };
  assert.doesNotThrow(() => EventSummarySchema.parse({ ...base, description: null }));
  assert.doesNotThrow(() => EventSummarySchema.parse(base));
  assert.doesNotThrow(() => EventSummarySchema.parse({ ...base, description: "hi" }));
  // A mixed list (one with, one without a description) must fully parse.
  assert.doesNotThrow(() =>
    EventSummarySchema.array().parse([
      { ...base, id: 2, name: "Bingo Test!", status: "active", description: "Let's go" },
      { ...base, id: 3, description: null },
    ]),
  );
});

// Prize pot (web52a): the full pot read + the lightweight EventDetail block.
test("EventPrizePot read + EventDetail prize_pot block parse", () => {
  const money = (v: number) => ({ value: v, value_formatted: String(v) });
  assert.doesNotThrow(() =>
    EventPrizePotSchema.parse({
      enabled: true,
      total: money(250_000_000),
      buyin_total: money(200_000_000),
      donation_total: money(50_000_000),
      config: {
        default_buyin: money(5_000_000),
        distribution: "top_n",
        top_n: 2,
        splits: [100],
        advertise: true,
        show_contributors: true,
        allow_leader_mark: false,
      },
      per_team: [
        { team_id: 3, name: "Red", total: money(120_000_000), paid_count: 8, member_count: 10 },
      ],
      contributors: [
        {
          id: 41,
          player_id: 55,
          rsn: "Zezima",
          team_id: 3,
          kind: "donation",
          amount: money(50_000_000),
          status: "paid",
        },
      ],
      can_manage: true,
    }),
  );
  // contributors null (redacted) is valid.
  assert.doesNotThrow(() =>
    EventPrizePotSchema.parse({
      enabled: true,
      total: money(0),
      buyin_total: money(0),
      donation_total: money(0),
      config: {
        default_buyin: money(0),
        distribution: "first_only",
        top_n: 1,
        splits: [100],
        advertise: false,
        show_contributors: false,
        allow_leader_mark: false,
      },
      per_team: [],
      contributors: null,
      can_manage: false,
    }),
  );
  // The EventDetail prize_pot summary block, and a team carrying pot_total.
  const parsed = EventDetailSchema.parse({
    ...mockEvent(1),
    prize_pot: {
      enabled: true,
      total: money(250_000_000),
      advertise: true,
      distribution: "top_n",
      top_n: 2,
    },
  });
  assert.equal(parsed.prize_pot?.enabled, true);
});

// Prize-pot payouts: the admin "who gets paid" read (services/event_payouts.py).
test("EventPayouts parse (team split with a tie + unclaimed place)", () => {
  const m = (v: number) => ({ value: v, value_formatted: String(v) });
  const parsed = EventPayoutsSchema.parse({
    enabled: true,
    final: true,
    status: "past",
    distribution: "custom_split",
    top_n: 1,
    splits: [60, 30, 10],
    active_only: false,
    individual: false,
    total: m(1000),
    winners: [
      {
        kind: "team",
        id: 7,
        name: "Hairy Holes",
        place: 1,
        tied: true,
        share_pct: 45,
        amount: m(450),
        member_remainder: m(0),
        members: [
          { player_id: 1, player_name: "Bumps", amount: m(225), eligible: true, took_part: true, paid_buyin: true },
          { player_id: 0, player_name: "Zero", amount: m(225), eligible: true, took_part: false, paid_buyin: false },
        ],
      },
    ],
    unclaimed: m(100),
    unclaimed_places: [3],
    rounding: m(0),
    unallocated: m(0),
  });
  assert.equal(parsed.winners[0]?.members[1]?.player_id, 0);
  assert.deepEqual(parsed.unclaimed_places, [3]);
});

// Per-team Discord channels & roles (web53a): config scope + provisioning state.
test("EventTeamDiscordConfig parse", () => {
  assert.doesNotThrow(() =>
    EventTeamDiscordConfigSchema.parse({
      group_id: null,
      guild_id: "444444444444444444",
      channels_enabled: true,
      roles_enabled: true,
      voice_enabled: true,
      forum_channel_id: "666666666666666666",
      category_channel_id: "777777777777777777",
      retention: "delete_48h",
      captain_config: true,
      teams: [
        {
          team_id: 1,
          name: "Reds",
          role_enabled: true,
          channel_enabled: true,
          voice_enabled: true,
          toggles: { event_board_roll_prompt: true },
          task_progress: "all",
          role_id: "1",
          channel_id: "2",
          voice_channel_id: "3",
          channel_kind: "thread",
          sync_status: "synced",
          last_error: null,
        },
        {
          team_id: 2,
          name: "Blues",
          role_enabled: false,
          channel_enabled: false,
          toggles: {},
          task_progress: "off",
          role_id: null,
          channel_id: null,
          channel_kind: null,
          sync_status: null,
          last_error: null,
        },
      ],
      default_toggles: { event_completion: true },
      default_task_progress: "all",
    }),
  );
  assert.doesNotThrow(() =>
    TeamNotificationsSchema.parse({
      team_id: 4,
      toggles: { event_lead_change: false },
      task_progress: "milestones",
    }),
  );
});

// Pending-review overlay (web53a): progress rows, bingo cells and the task
// breakdown all optionally carry pending state — and legacy payloads without
// it must keep parsing.
test("pending-review overlay fields parse (and stay optional)", () => {
  const withPending = EventProgressSchema.parse({
    task_id: 1,
    team_id: 2,
    progress: 3,
    completed: false,
    completed_at: null,
    pending: 2,
    pending_complete: true,
  });
  assert.equal(withPending.pending_complete, true);
  // Legacy row without the overlay.
  assert.doesNotThrow(() =>
    EventProgressSchema.parse({ task_id: 1, team_id: 2, progress: 3, completed: true }),
  );

  const cell = BingoCellSchema.parse({
    index: 0,
    label: "Get a whip",
    task_id: 9,
    completed_by: [],
    pending_teams: [2],
    pending_partial_teams: [3],
  });
  assert.deepEqual(cell.pending_teams, [2]);

  assert.doesNotThrow(() =>
    TaskBreakdownSchema.parse({
      task_id: 9,
      team_id: 2,
      team_name: "Reds",
      type: "item_collection",
      kind: "all_of",
      progress: 2,
      target: 3,
      completed: false,
      wildcard: 0,
      structure: "checklist",
      groups: [
        {
          mode: "all_of",
          need: 3,
          obtained: 2,
          satisfied: false,
          pending_satisfied: true,
          items: [
            {
              name: "Dragon pickaxe",
              required: 1,
              obtained: 0,
              satisfied: false,
              pending: 1,
              pending_satisfied: true,
            },
          ],
        },
      ],
      contributors: [],
      pending_count: 1,
      pending_complete: true,
    }),
  );
});

// Every config key (incl. seasonal mirrors) must resolve to a field — guards the
// `seasonal_boards` prefix collision (a base key that starts with `seasonal_`).
test("group-config registry resolves all keys", () => {
  for (const key of allConfigKeys()) {
    assert.ok(getConfigField(key), `unresolved config field for key ${key}`);
  }
  assert.equal(getConfigField("seasonal_boards")?.key, "seasonal_boards");
  // An empty patch is always valid (PATCH sends only changed keys).
  assert.doesNotThrow(() => GroupConfigPatchSchema.parse({}));
});

// The vc_to_display_* settings rename a VOICE channel rather than post in it.
// They are the only channel fields that want a non-sendable target, and they
// spent a long time unconfigurable from the picker because voice channels
// weren't offered at all — so pin both which keys are marked and that nothing
// else is, since a stray mark would offer a voice channel as a drops
// destination.
test("only the voice settings ask for a voice channel", () => {
  const voiceKeys = GROUP_CONFIG_FIELDS.filter((f) => f.channelKind === "voice").map((f) => f.key);
  assert.deepEqual(voiceKeys.sort(), [
    "vc_join_to_create",
    "vc_to_display_bank_balance",
    "vc_to_display_droptracker_users",
    "vc_to_display_monthly_loot",
    "voice_excluded_channels",
  ]);
  // Marking a non-channel field would silently do nothing — catch it here.
  for (const f of GROUP_CONFIG_FIELDS) {
    // (a voice "csv" is a list of voice channels: voice_excluded_channels)
    if (f.channelKind) assert.ok(["channel", "csv"].includes(f.type), `${f.key} is not a channel field`);
  }
  // Seasonal mirrors resolve to the base field, so they inherit the kind
  // rather than needing their own mark.
  assert.equal(getConfigField("vc_to_display_monthly_loot")?.channelKind, "voice");
  // And the ordinary notification channels must stay sendable.
  assert.equal(getConfigField("channel_id_to_post_loot")?.channelKind, undefined);
});

// A counter template with no value placeholder renders a static label that the
// bot then rewrites identically forever — it reads as a dead updater, which is
// how it was reported. The editor warns instead of letting an admin find out
// ten minutes later, so both templates must declare their required token.
test("counter name templates declare the placeholder carrying the number", () => {
  for (const [key, token] of [
    ["vc_to_display_monthly_loot_text", "{gp_amount}"],
    ["vc_to_display_droptracker_users_text", "{member_count}"],
    ["vc_to_display_bank_balance_text", "{gp_amount}"],
  ] as const) {
    const field = getConfigField(key);
    const required = field?.templateTokens?.filter((t) => t.required) ?? [];
    assert.deepEqual(
      required.map((t) => t.token),
      [token],
      `${key} must mark ${token} required so the editor previews and warns`,
    );
    // The default must itself be a working template.
    assert.ok(String(field?.default ?? "").includes(token));
  }
});

// `comingSoon` is presentational only: it must never make a field unsaveable,
// or admins would be told to configure something ahead of release and then be
// unable to. So a flagged field still validates and still round-trips a patch.
test("comingSoon fields stay editable", () => {
  const base: ConfigField = {
    key: "test_key",
    label: "Test",
    category: "integration",
    type: "boolean",
    help: "",
    default: false,
  };
  assert.ok(comingSoonNote({ ...base, comingSoon: true }));
  assert.equal(
    comingSoonNote({ ...base, comingSoon: "Needs plugin 1.2.3." }),
    "Needs plugin 1.2.3.",
  );
  // Unflagged fields are the common case and must stay unannotated.
  assert.equal(comingSoonNote(base), null);

  // Any field the registry currently flags must still accept a value.
  for (const field of GROUP_CONFIG_FIELDS.filter((f) => f.comingSoon)) {
    const sample =
      field.type === "boolean"
        ? true
        : field.type === "int"
          ? (field.min ?? 0)
          : String(field.default ?? "");
    assert.doesNotThrow(
      () => GroupConfigPatchSchema.parse({ [field.key]: sample }),
      `coming-soon field ${field.key} rejects a valid value`,
    );
  }
});

// Recap payloads are an ARCHIVE: rows written under an older schema_version are
// kept forever and read by newer code. So the schema must parse both a full
// modern card and a minimal early one, and must never require a field that a
// later version introduced. These two cases are the contract.
test("recap schema parses a full card", () => {
  assert.doesNotThrow(() =>
    RecapSchema.parse({
      scope: "group",
      subject: { id: 14, name: "Pegasus PvM" },
      period: "2026-06",
      schema_version: 1,
      generated_at: "2026-07-29T18:14:20",
      totals: {
        loot: 1620716276,
        loot_rollup: 1415745276,
        drops: 56827,
        unique_items: 1083,
        unique_npcs: null,
        members_active: 29,
        members_total: 269,
        ehb: 412.6,
        previous_ehb: 380.1,
      },
      rank: { position: 34, of: 223, previous_loot: 2324776322, board_loot: 1433473180 },
      top_items: [
        // Sole receiver: the only case where "X got this" is a true statement.
        {
          item_id: 26378,
          name: "Torva platebody (damaged)",
          loot: 168594500,
          drops: 1,
          quantity: 1,
          receiver: { player_id: 795, name: "Chapsz" },
          receivers: 1,
        },
        // Shared: a name IS carried, but receivers > 1 means they didn't get it
        // all, so the renderer must qualify it rather than imply sole ownership.
        {
          item_id: 22446,
          name: "Vial of blood",
          loot: 39031316,
          drops: 60,
          quantity: 240,
          receiver: { player_id: 795, name: "Chapsz" },
          receivers: 11,
        },
        // Unattributable: shared with nobody nameable (an annual fold whose
        // months disagreed, or a pre-attribution row).
        {
          item_id: 20997,
          name: "Twisted bow",
          loot: 1514724889,
          drops: 1,
          quantity: 1,
          receivers: 2,
        },
      ],
      top_npcs: [],
      npc_data_available: false,
      activity: { by_hour: new Array(24).fill(0), by_weekday: new Array(7).fill(0) },
      biggest_drop: {
        drop_id: 1,
        player_id: 2,
        player_name: "Redquaker",
        item_id: 3,
        item_name: "3rd age bow",
        npc_id: 4,
        npc_name: "Clue Scroll (Elite)",
        value: 2089744999,
        quantity: 1,
        total_value: 2089744999,
        date: "2026-06-01T00:00:00",
        image_url: null,
        kill_count: null,
      },
      achievements: { pbs: 63, clog_slots: 141 },
      top_members: [{ player_id: 2, name: "Redquaker", loot: 5, previous_loot: 1 }],
      superlatives: { most_pbs: { player_id: 2, name: "Yew Tree", count: 9 }, most_pets: null },
    }),
  );
});

test("recap schema parses a minimal card and an annual fold", () => {
  // Minimal: everything optional actually optional.
  assert.doesNotThrow(() =>
    RecapSchema.parse({ scope: "player", period: "2026-06", schema_version: 1, totals: {} }),
  );
  // Annual folds carry by_month/peak_month and no rank block.
  assert.doesNotThrow(() =>
    RecapSchema.parse({
      scope: "group",
      period: "2025",
      schema_version: 1,
      totals: { loot: 44428533026, drops: 1517003 },
      by_month: [{ period: "2025-01", loot: 1 }],
      peak_month: { period: "2025-09", loot: 7686194133 },
      months_covered: ["2025-01"],
      npc_data_available: false,
      npc_months_covered: 8,
    }),
  );
  assert.doesNotThrow(() =>
    RecapIndexSchema.parse({
      scope: "group",
      subject_id: 14,
      periods: [{ period: "2025", kind: "year", generated_at: null }],
    }),
  );
});

// The review endpoints all return one shape with per-action extras. Mirrors
// web_api/routes/manual_submissions.py + services/drop_moderation.py, which
// aren't in openapi.json — this is the only guard against the two drifting.
test("manual-submission review results parse", () => {
  assert.doesNotThrow(() =>
    ManualSubmissionReviewResultSchema.parse({
      drop_id: 900001,
      group_id: 14,
      status: "approved",
      credited: 780_000_000,
      notified: true,
    }),
  );
  assert.doesNotThrow(() =>
    ManualSubmissionReviewResultSchema.parse({
      drop_id: 900001,
      group_id: 14,
      status: "rejected",
    }),
  );
  // Undo reports what it took back off the boards and out of Discord.
  const undone = ManualSubmissionReviewResultSchema.parse({
    drop_id: 900001,
    group_id: 14,
    status: "pending",
    previous_status: "approved",
    debited: 780_000_000,
    notification_dequeued: 0,
    notification_deleted: 1,
  });
  assert.equal(undone.previous_status, "approved");
  assert.equal(undone.notification_deleted, 1);
});
