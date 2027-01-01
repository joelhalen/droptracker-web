/**
 * Built-in mock payloads so the front-end is runnable before the Web API v1
 * exists (FRONTEND_PLAN.md Phase 0/1). Gated behind `USE_MOCK_API`; the client
 * falls back to these only when the real API is unreachable.
 */
import { isLootRange, partitionOf } from "./loot-period";
import type {
  GroupFeatures,
  PersonalBestLoadout,
  AccountSettings,
  EventParticipant,
  ChatDelivery,
  ChatMessage,
  ChatThread,
  AdminLookupResponse,
  AnnouncementPage,
  EventChannelConfig,
  EventTeamDiscordConfig,
  EventCompletion,
  EventCompetition,
  EventCompetitionBoard,
  CompetitionPlayerDetail,
  WomCompetitionPreview,
  WomReadiness,
  EventDetail,
  EventTeamDetail,
  EventTeamsResponse,
  EventPlayersResponse,
  EventPlayerRow,
  EventPlayerItem,
  EventPlayerDetail,
  EventEffortReport,
  EventSignup,
  EventSummary,
  EventTaskLibraryItem,
  EventTemplateSummary,
  EventTemplateDetail,
  GroupDiagnostics,
  GroupEmbedsResponse,
  EmbedDefaultsResponse,
  EventLayoutMeta,
  EventLayoutsResponse,
  EventMessagePreview,
  EventLayoutDefaultsResponse,
  EventMessageLayout,
  GroupEventLayoutsResponse,
  GroupNotificationLayoutsResponse,
  NotificationFooters,
  GroupHofLayoutResponse,
  HofLayout,
  HofLayoutMeta,
  NotificationLayout,
  NotificationLayoutDefaultsResponse,
  NotificationLayoutMeta,
  GroupMembersPage,
  GroupProfile,
  PlatformBosses,
  PlatformSummary,
  AuthorizedUsersResponse,
  EventManagersResponse,
  NotificationBlacklist,
  GroupSubscription,
  GroupSubscriptionSummary,
  AdminSubscriptionsOverview,
  UserSubscription,
  BotInvite,
  ClaimPreview,
  ClaimResult,
  GuildStatus,
  ManageableGuild,
  LeaderboardPage,
  Lootboard,
  LootSweepBoard,
  LootSweepGroup,
  LootSweepReceipts,
  LootSweepSet,
  ManualSubmissionQueue,
  Me,
  ItemDetail,
  LootPeriod,
  NpcDetail,
  NpcDropTable,
  PlayerLootTracker,
  PlayerProfile,
  SearchResults,
  ResolveResult,
  AdminClips,
  AdminClipsOverview,
  B2Usage,
  BackupOffsite,
  BackupOverview,
  ServiceLogs,
  ServiceStatus,
  SubscriptionTier,
  SuggestionDetail,
  PbBossBoard,
  PbBossIndex,
  SuggestionPage,
  SuggestionSummary,
  Supporters,
  AdminTicketPage,
  FileTransferPage,
  GroupNotice,
  GroupNoticePage,
  Inbox,
  InboxReadAll,
  StaffChatKind,
  StaffChatsPage,
  StaffUserSearch,
  TicketCreate,
  TicketDetail,
  TicketMessage,
  TicketReplyCreate,
  TicketPage,
  TicketSummary,
  WomGroupPreview,
  WomSyncResult,
  MemberMessageType,
  MyDeathMessages,
  ClipLibrary,
  GroupMemberDeathMessages,
  AdminTesterBuilds,
  TesterBuild,
  TesterBuildChange,
  TesterBuilds,
} from "@droptracker/api-types";
import {
  EMBED_TYPES,
  FOOTER_TYPES,
  GROUP_CONFIG_FIELDS,
  LOOT_ALL_TIME,
} from "@droptracker/api-types";
import { defaultMaxAwards, itemTotal } from "./loot-sweep";
import { slugify } from "./slug";

const fmt = (n: number): string => {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
};

const money = (value: number) => ({ value: Math.floor(value), value_formatted: fmt(value) });

const NAMES = [
  "Zezima",
  "B0aty",
  "Woox",
  "Framed",
  "SkillSpecs",
  "Settled",
  "C Engineer",
  "Faux",
  "Torvesta",
  "Mmorpg",
];

export function mockPlayerLeaderboard(page = 1, limit = 25): LeaderboardPage {
  const entries = Array.from({ length: limit }, (_, i) => {
    const rank = (page - 1) * limit + i + 1;
    const loot = Math.round(2_500_000_000 / rank);
    return {
      rank,
      id: 1000 + rank,
      name: `${NAMES[rank % NAMES.length]}${rank > NAMES.length ? rank : ""}`,
      loot: money(loot),
      delta: rank <= 5 ? Math.round(loot * 0.01) : 0,
    };
  });
  return {
    period: "all",
    scope: "global",
    entries,
    meta: { page, limit, total: 5000 },
  };
}

// A few mock clans carry subscription flair so the leaderboard renders the tier
// treatment in mock mode (USE_MOCK_API=true). Keyed by rank on page 1.
const MOCK_GROUP_FLAIR: Record<number, LeaderboardPage["entries"][number]["flair"]> = {
  1: { tier_key: "premium_plus", tier_name: "Premium+", style: "dragon" },
  2: { tier_key: "premium", tier_name: "Premium", style: "amethyst" },
  3: { tier_key: "premium", tier_name: "Premium", style: "gold" },
  5: { tier_key: "premium", tier_name: "Premium", style: "bronze" },
};

export function mockGroupLeaderboard(page = 1, limit = 25): LeaderboardPage {
  const entries = Array.from({ length: limit }, (_, i) => {
    const rank = (page - 1) * limit + i + 1;
    const loot = Math.round(40_000_000_000 / rank);
    return {
      rank,
      id: 100 + rank,
      name: `Clan ${rank}`,
      loot: money(loot),
      flair: page === 1 ? MOCK_GROUP_FLAIR[rank] : undefined,
    };
  });
  return { period: "all", scope: "global", entries, meta: { page, limit, total: 800 } };
}

export function mockPlayerProfile(id: number): PlayerProfile {
  const name = NAMES[id % NAMES.length] ?? `Player ${id}`;
  return {
    id,
    name,
    canonical_slug: slugify(name),
    global_rank: (id % 500) + 1,
    total_loot: money(1_234_567_890),
    // Cycle modes so mock mode exercises the badge (and its absence).
    account_type: (["ironman", "hardcore_ironman", "group_ironman", "normal"] as const)[id % 4],
    top_npc: "Vorkath",
    previous_month_loot: money(890_000_000),
    ranked_players: 25_000,
    top_bosses: [
      { npc_id: 8061, name: "Vorkath", loot: money(410_000_000), drops: 512 },
      { npc_id: 2042, name: "Zulrah", loot: money(260_000_000), drops: 388 },
      { npc_id: 12214, name: "Araxxor", loot: money(120_000_000), drops: 145 },
    ],
    // >12 entries so the profile's collapsed grid + "Show all" toggle is
    // exercisable in mock mode.
    personal_bests: (
      [
        [12214, "Araxxor", 58800, "0:58.8", "Solo"],
        [8061, "Vorkath", 72400, "1:12.4", "Solo"],
        [2042, "Zulrah", 55200, "0:55.2", "Solo"],
        [13699, "Theatre of Blood", 872400, "14:32.4", "4"],
        [13695, "Tombs of Amascut", 1204800, "20:04.8", "Solo"],
        [7554, "Chambers of Xeric", 1522200, "25:22.2", "3"],
        [9425, "The Nightmare", 1101000, "18:21.0", "5"],
        [11278, "Nex", 291000, "4:51.0", "6+"],
        [318, "Alchemical Hydra", 88200, "1:28.2", "Solo"],
        [9021, "The Gauntlet", 412200, "6:52.2", "Solo"],
        [12849, "Duke Sucellus", 94800, "1:34.8", "Solo"],
        [12166, "The Whisperer", 133200, "2:13.2", "Solo"],
        [12821, "The Leviathan", 105600, "1:45.6", "Solo"],
        [12167, "Vardorvis", 79800, "1:19.8", "Solo"],
      ] as const
    ).map(([npc_id, boss, time_ms, time_display, team_size], i) => ({
      npc_id,
      boss,
      time_ms,
      time_display,
      team_size,
      date_ts: Math.floor(Date.now() / 1000) - 86400 * (i + 1),
    })),
    groups: [{ id: 2, name: "Global" }],
    recent_submissions: [
      {
        id: 1,
        type: "drop",
        label: "Twisted bow",
        value: money(1_100_000_000),
        image_url: "https://www.droptracker.io/img/itemdb/20997.png",
        npc_name: "Alchemical Hydra",
        ts: Math.floor(Date.now() / 1000) - 300,
      },
      {
        id: 2,
        type: "pet",
        label: "Vorki",
        npc_name: "Vorkath",
        ts: Math.floor(Date.now() / 1000) - 3600,
      },
      {
        id: 3,
        type: "clog",
        label: "Zaryte vambraces",
        value: money(28_000_000),
        image_url: "https://www.droptracker.io/img/itemdb/26235.png",
        ts: Math.floor(Date.now() / 1000) - 86400,
      },
    ],
  };
}

export function mockPlayerLoot(id: number, period?: LootPeriod): PlayerLootTracker {
  const now = new Date();
  const current = now.getFullYear() * 100 + now.getMonth() + 1;
  const range = isLootRange(period) ? period : null;
  const allTime = period === LOOT_ALL_TIME;
  const ts = Math.floor(Date.now() / 1000);
  const daysAgo = (d: number) => ts - d * 86400;
  // All-time stacks the same NPCs up over the account's whole history, so the
  // toggle visibly changes the numbers in mock mode too.
  const scale = allTime ? 9 : 1;
  const oldest = allTime ? daysAgo(540) : undefined;
  return {
    player_id: id,
    partition: typeof period === "number" ? period : range ? partitionOf(range.end) : current,
    earliest_partition: 202601,
    all_time: allTime,
    ...range,
    npcs: [
      {
        npc_id: 8061,
        name: "Vorkath",
        kills: 214 * scale,
        loot: money(410_000_000 * scale),
        items: [
          {
            item_id: 22006,
            name: "Vorkath's head",
            quantity: 4 * scale,
            loot: money(120_000_000 * scale),
            drops: 4 * scale,
            first_ts: oldest ?? daysAgo(24),
            last_ts: daysAgo(2),
          },
          {
            item_id: 11286,
            name: "Draconic visage",
            quantity: 2 * scale,
            loot: money(9_800_000 * scale),
            drops: 2 * scale,
            first_ts: oldest ?? daysAgo(18),
            last_ts: daysAgo(6),
          },
          {
            item_id: 1613,
            name: "Dragon bones",
            quantity: 428 * scale,
            loot: money(1_100_000 * scale),
            drops: 214 * scale,
            first_ts: oldest ?? daysAgo(27),
            last_ts: daysAgo(0),
          },
        ],
      },
      {
        npc_id: 2042,
        name: "Zulrah",
        kills: 156 * scale,
        loot: money(260_000_000 * scale),
        items: [
          {
            item_id: 12934,
            name: "Zulrah's scales",
            quantity: 31_200 * scale,
            loot: money(4_600_000 * scale),
            drops: 156 * scale,
            first_ts: oldest ?? daysAgo(25),
            last_ts: daysAgo(1),
          },
          {
            item_id: 12922,
            name: "Tanzanite fang",
            quantity: 1 * scale,
            loot: money(2_400_000 * scale),
            drops: 1 * scale,
            first_ts: oldest ?? daysAgo(9),
            last_ts: daysAgo(9),
          },
        ],
      },
    ],
  };
}

export function mockGroupProfile(id: number): GroupProfile {
  return {
    id,
    name: `Clan ${id}`,
    canonical_slug: slugify(`Clan ${id}`),
    description: "A mock clan profile served while the Web API is unavailable.",
    member_count: 128,
    global_rank: (id % 100) + 1,
    monthly_loot: money(9_870_000_000),
    discord_url: "https://discord.gg/droptracker",
    flair: { tier_key: "premium", tier_name: "Premium", style: "gold" },
    top_player: { id: 1337, name: "Zezima", total_loot: money(2_000_000_000) },
    top_players: [
      { rank: 1, id: 1337, name: "Zezima", loot: money(2_000_000_000) },
      { rank: 2, id: 1338, name: "Woox", loot: money(1_400_000_000) },
      { rank: 3, id: 1339, name: "B0aty", loot: money(950_000_000) },
      { rank: 4, id: 1340, name: "Framed", loot: money(610_000_000) },
      { rank: 5, id: 1341, name: "Torvesta", loot: money(420_000_000) },
    ],
    top_bosses: [
      { npc_id: 10814, name: "Theatre of Blood", loot: money(3_100_000_000), drops: 812 },
      { npc_id: 8061, name: "Vorkath", loot: money(1_900_000_000), drops: 2140 },
      { npc_id: 2042, name: "Zulrah", loot: money(1_100_000_000), drops: 1660 },
      { npc_id: 12214, name: "Araxxor", loot: money(760_000_000), drops: 540 },
      { npc_id: 7554, name: "Corporeal Beast", loot: money(410_000_000), drops: 205 },
    ],
    records: [
      {
        npc_id: 12214,
        boss: "Araxxor",
        time_ms: 58800,
        time_display: "0:58.8",
        team_size: "Solo",
        holder: { id: 1337, name: "Zezima" },
        date_ts: Math.floor(Date.now() / 1000) - 7200,
      },
      {
        npc_id: 10814,
        boss: "Theatre of Blood",
        time_ms: 872000,
        time_display: "14:32.0",
        team_size: "4",
        holder: { id: 1338, name: "Woox" },
        date_ts: Math.floor(Date.now() / 1000) - 86400,
      },
      {
        npc_id: 8061,
        boss: "Vorkath",
        time_ms: 65100,
        time_display: "1:05.1",
        team_size: "Solo",
        holder: { id: 1339, name: "B0aty" },
        date_ts: Math.floor(Date.now() / 1000) - 259200,
      },
    ],
    recent_submissions: [
      {
        id: 10,
        type: "drop",
        label: "Scythe of vitur",
        value: money(750_000_000),
        image_url: "https://www.droptracker.io/img/itemdb/22325.png",
        npc_name: "Theatre of Blood",
        player_id: 1337,
        player_name: "Zezima",
        ts: Math.floor(Date.now() / 1000) - 900,
      },
    ],
  };
}

/** `GET /platform/summary` — the same figures the mock global group reports. */
export function mockPlatformSummary(): PlatformSummary {
  const now = Math.floor(Date.now() / 1000);
  const today = new Date();
  const group = mockGroupProfile(2);
  return {
    partition: today.getUTCFullYear() * 100 + today.getUTCMonth() + 1,
    generated_at: now,
    monthly_loot: group.monthly_loot ?? null,
    member_count: group.member_count,
    top_bosses: group.top_bosses ?? [],
    snapshot_at: now - 60,
  };
}

export function mockPlatformBosses(): PlatformBosses {
  const summary = mockPlatformSummary();
  return {
    partition: summary.partition,
    generated_at: summary.generated_at,
    snapshot_at: summary.snapshot_at,
    bosses: summary.top_bosses.map((b, i) => ({ ...b, players: 400 - i * 37 })),
  };
}

export function mockMe(): Me {
  return {
    user_id: 1,
    discord_id: "207526562331885568",
    display_name: "MockUser",
    avatar_url: null,
    is_superadmin: true,
    is_developer: true,
    is_supporter: true,
    players: [
      { id: 1337, name: "Zezima", global_rank: 1, total_loot: money(2_000_000_000) },
      { id: 1338, name: "Zezima Alt", global_rank: 482, total_loot: money(86_000_000) },
    ],
    groups: [
      { id: 2, name: "Global", role: "member", can_manage_events: false },
      {
        id: 101,
        name: "Clan 1",
        role: "owner",
        can_manage_events: true,
        flair: { tier_key: "premium", tier_name: "Premium", style: "gold" },
      },
      { id: 102, name: "Clan 2", role: "admin", can_manage_events: true },
      // A group where the user is only an event manager (member + the flag).
      { id: 103, name: "Clan 3", role: "member", can_manage_events: true },
    ],
  };
}

export function mockAccountSettings(): AccountSettings {
  return {
    hidden: false,
    global_ping: true,
    group_ping: true,
    never_ping: false,
    dm_account_changes: true,
    dm_monthly_recap: false,
    // Empty in mock mode so the settings page exercises the seed-on-first-visit
    // path rather than the already-configured one.
    recap_timezone: "",
    recap_accounts: "",
    dm_drops: true,
    dm_pbs: true,
    dm_cas: false,
    dm_clogs: true,
    dm_pets: true,
    dm_quests: false,
    dm_deaths: false,
    dm_diaries: false,
    dm_levels: false,
    dm_min_value: 1_000_000,
    dm_delivery_issue: false,
    supporter_entitlements: {
      dm_submissions: true,
      supporter_flair: true,
      custom_profile: true,
      video_submissions: true,
    },
    players: [
      { id: 1, name: "Mock Player", hidden: false },
      { id: 2, name: "Mock Alt", hidden: true },
    ],
  };
}

export function mockSearch(q: string): SearchResults {
  const term = q.toLowerCase();
  return {
    players: NAMES.filter((n) => n.toLowerCase().includes(term))
      .slice(0, 5)
      .map((name, i) => ({
        id: 1000 + i,
        name,
        global_rank: i + 1,
        total_loot: money(500_000_000 / (i + 1)),
      })),
    groups: [
      {
        id: 101,
        name: `Clan matching "${q}"`,
        member_count: 128,
        flair: { tier_key: "premium", tier_name: "Premium", style: "gold" },
      },
    ],
    npcs: [
      { id: 8060, name: "Vorkath", icon_url: "https://www.droptracker.io/img/npcdb/8060.png" },
      { id: 2042, name: "Zulrah", icon_url: "https://www.droptracker.io/img/npcdb/2042.png" },
    ],
    items: [
      {
        id: 20997,
        name: "Twisted bow",
        icon_url: "https://www.droptracker.io/img/itemdb/20997.png",
      },
      {
        id: 22006,
        name: "Skeletal visage",
        icon_url: "https://www.droptracker.io/img/itemdb/22006.png",
      },
    ],
  };
}

/**
 * Mock slug resolution. Derives a deterministic id from the slug so pretty URLs
 * round-trip in mock mode. A slug containing "dup" simulates a name collision
 * (two candidates) so the disambiguation page is testable without a live DB.
 */
export function mockResolve(
  kind: "group" | "player" | "npc" | "item",
  slug: string,
): ResolveResult {
  const cleaned = slugify(slug);
  const title = cleaned
    .split("-")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ");
  const baseId =
    (Math.abs([...cleaned].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)) % 900) + 100;

  if ((kind === "group" || kind === "player") && cleaned.includes("dup")) {
    const candidates =
      kind === "group"
        ? [
            { id: baseId, name: title, member_count: 128, created_ts: 1_700_000_000 },
            { id: baseId + 1, name: title, member_count: 12, created_ts: 1_760_000_000 },
          ]
        : [
            { id: baseId, name: title, total_loot: money(2_000_000_000) },
            { id: baseId + 1, name: title, total_loot: money(50_000_000) },
          ];
    return { kind, slug: cleaned, match: null, candidates };
  }

  if (!cleaned) return { kind, slug: cleaned, match: null, candidates: [] };
  const match = { id: baseId, name: title };
  return { kind, slug: cleaned, match, candidates: [match] };
}

/** Mock config: every key set to its registry default. */
export function mockGroupConfig(): Record<string, string | number | boolean | null> {
  return Object.fromEntries(GROUP_CONFIG_FIELDS.map((f) => [f.key, f.default]));
}

export function mockAnnouncements(scope = "global"): AnnouncementPage {
  const isGroup = scope.startsWith("group:");
  const groupId = isGroup ? Number(scope.split(":")[1]) : null;
  return {
    items: isGroup
      ? [
          {
            id: 100 + (groupId ?? 0),
            scope_type: "group",
            group_id: groupId,
            title: "Clan event this weekend",
            body_md: "We're running a bossing mass on Saturday. Sign up in Discord!",
            pinned: false,
            author_name: "Clan Staff",
            published_at: 1718990000,
          },
        ]
      : [
          {
            id: 1,
            scope_type: "global",
            title: "Welcome to the new DropTracker",
            body_md:
              "The site is being rebuilt on a real-time, Discord-native platform. Leaderboards now update live.",
            pinned: true,
            author_name: "DropTracker Team",
            published_at: 1719000000,
          },
        ],
    next_cursor: null,
  };
}

export function mockGroupMembers(_groupId: number, page = 1, limit = 25): GroupMembersPage {
  const members = Array.from({ length: limit }, (_, i) => {
    const n = (page - 1) * limit + i;
    return {
      id: 2000 + n,
      name: `${NAMES[n % NAMES.length]}${n}`,
      group_rank: i === 0 ? "Owner" : i < 3 ? "Admin" : "Member",
      total_loot: money(Math.round(500_000_000 / (n + 1))),
      hidden: n % 11 === 0,
      discord_linked: n % 3 !== 0,
      not_in_discord: n % 10 === 1,
      plugin: (n % 4 === 0 ? "never" : n % 5 === 0 ? "inactive" : "active") as
        | "active"
        | "inactive"
        | "never",
      plugin_last_seen_ts: n % 4 === 0 ? null : Math.floor(Date.now() / 1000) - n * 3600,
      plugin_version: n % 4 === 0 ? null : "6.1.19",
    };
  });
  return {
    members,
    summary: { total: 128, discord_linked: 85, not_in_discord: 13, plugin: 96, plugin_active: 80, linked_and_plugin: 70 },
    meta: { page, limit, total: 128 },
  };
}

export function mockWomSync(): WomSyncResult {
  return {
    added: 3,
    removed: 1,
    total: 128,
    synced_ts: Math.floor(Date.now() / 1000),
    on_cooldown: false,
    cooldown_remaining_seconds: 0,
    skipped_removals: false,
  };
}

export function mockDiagnostics(days = 30): GroupDiagnostics {
  const today = Math.floor(Date.now() / 86_400_000);
  const now = Math.floor(Date.now() / 1000);
  // Deterministic, not Math.random(): the panel's trend arrows compare this
  // window against the previous one, and a series that reshuffles on every
  // render makes that impossible to eyeball in mock mode.
  const wobble = (n: number) => 0.55 + 0.45 * Math.abs(Math.sin(n * 1.7));
  const daily = Array.from({ length: days }, (_, i) => {
    const date = new Date((today - (days - 1 - i)) * 86_400_000).toISOString().slice(0, 10);
    const drops = Math.round(9_000 * wobble(i));
    return {
      date,
      drops,
      gp: drops * 41_000,
      players: Math.round(40 * wobble(i + 3)),
      announcements: Math.round(12 * wobble(i + 7)),
    };
  });
  const totals = {
    drops: daily.reduce((a, d) => a + d.drops, 0),
    gp: daily.reduce((a, d) => a + d.gp, 0),
    announcements: daily.reduce((a, d) => a + d.announcements, 0),
    active_players: 92,
  };
  return {
    intake_healthy: true,
    last_submission_ts: now - 120,
    members_synced_ts: now - 3600,
    activity_7d: daily.slice(-7).map((d) => ({ date: d.date, submissions: d.announcements })),
    warnings: [],
    channel_problems: [],
    range_days: days,
    generated_ts: now,
    last_announcement_ts: now - 900,
    oversized: false,
    totals,
    previous_totals: {
      drops: Math.round(totals.drops * 0.88),
      gp: Math.round(totals.gp * 0.92),
      active_players: 86,
    },
    daily,
    // Evenings and weekends busier than weekday mornings — the shape the
    // heatmap is there to reveal.
    hour_matrix: Array.from({ length: 7 }, (_, d) =>
      Array.from({ length: 24 }, (_, h) =>
        Math.round(400 * wobble(h + d * 3) * (h >= 17 || h <= 1 ? 2.4 : 1) * (d >= 5 ? 1.5 : 1)),
      ),
    ),
    coverage: {
      roster: 342,
      active_7d: 80,
      active_30d: 92,
      active_window: 92,
      tracked_ever: 104,
      hidden: 2,
      ignored: 1,
    },
    kinds: [
      { key: "drops", label: "Drops", count: totals.drops, last_ts: now - 120 },
      { key: "clogs", label: "Collection log", count: 852, last_ts: now - 1_400 },
      { key: "pbs", label: "Personal bests", count: 742, last_ts: now - 24_000 },
      { key: "cas", label: "Combat achievements", count: 663, last_ts: now - 14_000 },
      { key: "pets", label: "Pets", count: 23, last_ts: now - 56_000 },
      { key: "deaths", label: "Deaths", count: 3_783, last_ts: now - 7_500 },
      { key: "quests", label: "Quests", count: 70, last_ts: now - 16_800 },
    ],
    top_players: [
      { player_id: 5756002, player_name: "Thall Fe", gp: 3_307_201_736, drops: 3_341 },
      { player_id: 5752118, player_name: "f Davy", gp: 2_243_752_166, drops: 8_041 },
      { player_id: 5752124, player_name: "Cronus", gp: 1_739_152_715, drops: 1_379 },
      { player_id: 5760839, player_name: "Lil Mochyy", gp: 1_661_525_250, drops: 1_152 },
    ],
    top_npcs: [
      { npc_id: 14150, npc_name: "Chambers of Xeric Challenge Mode", gp: 8_351_680_205, drops: 2_864 },
      { npc_id: 13696, npc_name: "Chambers of Xeric", gp: 3_526_629_304, drops: 1_242 },
      { npc_id: 13699, npc_name: "Theatre of Blood", gp: 2_914_451_832, drops: 1_987 },
      { npc_id: 9416, npc_name: "Phosani's Nightmare", gp: 1_980_606_180, drops: 2_751 },
    ],
  };
}

export function mockWomLookup(womId: number): WomGroupPreview {
  return {
    wom_id: womId,
    name: `WOM Group ${womId}`,
    member_count: 84,
    already_registered: womId % 7 === 0,
  };
}

/** Guild ids ending in "0" simulate the invite-bot flow: absent for the first
 * two polls, then present — so the wizard's poll-until-present path is
 * exercisable in mock mode. */
const guildStatusPolls = new Map<string, number>();

export function mockGuildStatus(guildId: string): GuildStatus {
  let botPresent = true;
  if (guildId.endsWith("0")) {
    const polls = (guildStatusPolls.get(guildId) ?? 0) + 1;
    guildStatusPolls.set(guildId, polls);
    botPresent = polls > 2;
  }
  return {
    guild_id: guildId,
    bot_present: botPresent,
    owns_group: guildId.endsWith("9"),
    group_id: guildId.endsWith("9") ? 1 : null,
  };
}

export function mockManageableGuilds(): ManageableGuild[] {
  return [
    {
      id: "207526562331885568",
      name: "Mock Clan HQ",
      icon_url: null,
      has_group: false,
      group_id: null,
    },
    {
      id: "207526562331885560",
      name: "Botless Server",
      icon_url: null,
      has_group: false,
      group_id: null,
    },
    {
      id: "207526562331885569",
      name: "Already Registered",
      icon_url: null,
      has_group: true,
      group_id: 1,
    },
  ];
}

/** Mirrors disc/db/group_features.py FEATURES (statuses vary by group id). */
export function mockGroupFeatures(groupId: number): GroupFeatures {
  const p = (path: string) => `/groups/${groupId}${path}`;
  const features: GroupFeatures["features"] = [
    { key: "clan_points", title: "Clan points", blurb: "Members earn points for drops, PBs, pets and logs, with monthly and seasonal leaderboards.", kind: "toggle", status: "off", path: p("/points") },
    { key: "lootboard", title: "Lootboard", blurb: "A live image of the clan's top loot this month, kept up to date in one message.", kind: "channel", status: "on", channel_key: "lootboard_channel_id", path: p("/settings#cfg-board") },
    { key: "clan_log", title: "Clan Log", blurb: "A shared collection log for the whole clan, posted as a live board.", kind: "channel", status: "off", channel_key: "clan_log_channel_id", path: p("/settings#cfg-clan_log") },
    { key: "recaps", title: "Monthly recaps", blurb: "A summary of the clan's month: top loot, PBs, pets and who played most.", kind: "channel", status: "off", channel_key: "channel_id_to_post_recaps", path: p("/settings#cfg-recaps") },
    { key: "deaths", title: "Death announcements", blurb: "Post members' deaths, with your own messages (or theirs) for a laugh.", kind: "channel", status: "off", channel_key: "channel_id_to_post_deaths", path: p("/settings#cfg-deaths") },
    { key: "submit_card", title: "Submit button", blurb: "A card with a button members press to submit a drop the plugin missed.", kind: "channel", status: "off", channel_key: "submit_panel_channel", path: p("/settings#cfg-channels") },
    { key: "activity_launcher", title: "DropTracker Activity", blurb: "Open the clan's boards, events and profiles inside Discord.", kind: "channel", status: "off", channel_key: "activity_launch_channel", path: p("/settings#cfg-channels") },
    { key: "events", title: "Events", blurb: "Bingo, board games, Skill and Boss of the Week: scored automatically from the plugin.", kind: "link", status: "off", path: p("/events/new") },
    { key: "custom_embeds", title: "Custom notification designs", blurb: "Change how every message the bot posts looks.", kind: "link", status: "off", path: p("/embeds") },
    { key: "clan_chat_bridge", title: "Clan chat bridge", blurb: "Relay in-game clan chat to a Discord channel, and back.", kind: "link", status: "off", path: p("/settings#cfg-clan_chat") },
    { key: "voice_counters", title: "Voice channel counters", blurb: "Show the clan's monthly loot or member count as a channel name.", kind: "link", status: "off", path: p("/settings#cfg-voice") },
    { key: "hall_of_fame", title: "Hall of Fame", blurb: "Personal-best boards for the bosses you choose.", kind: "link", status: "locked", tier: "Supporter", path: p("/hall-of-fame") },
    { key: "group_site", title: "Clan website", blurb: "Your clan's own site on osrs.site, built from blocks with live data.", kind: "link", status: "locked", tier: "Supporter", path: p("/website") },
  ];
  return { group_id: groupId, features, summary: { on: features.filter((f) => f.status === "on").length, total: features.length } };
}

export function mockBotInvite(): BotInvite {
  return {
    client_id: "1172933457010245762",
    permissions: null,
    invite_url:
      "https://discord.com/oauth2/authorize?client_id=1172933457010245762&scope=bot+applications.commands",
  };
}

/** Magic RSN prefixes exercise every claim branch in mock mode:
 * "new…" -> not_found, "taken…" -> claimed_by_other, "mine…" -> already_yours,
 * anything else -> claimable (with a clan attach when it starts with "clan"). */
function claimStatusFor(rsn: string): ClaimPreview["status"] {
  const r = rsn.trim().toLowerCase();
  if (r.startsWith("new")) return "not_found";
  if (r.startsWith("taken")) return "claimed_by_other";
  if (r.startsWith("mine")) return "already_yours";
  return "claimable";
}

export function mockClaimPreview(rsn: string): ClaimPreview {
  const status = claimStatusFor(rsn);
  return {
    status,
    player: status === "not_found" ? null : { id: 4242, name: rsn.trim() },
    group:
      status === "claimable" && rsn.trim().toLowerCase().startsWith("clan")
        ? { id: 7, name: "Mock Clan" }
        : null,
  };
}

export function mockClaimResult(rsn: string): ClaimResult {
  const preview = mockClaimPreview(rsn);
  const status = preview.status === "claimable" ? "claimed" : preview.status;
  return {
    status,
    player: preview.player,
    group: status === "claimed" ? preview.group : null,
    players:
      status === "claimed" || status === "already_yours" ? [{ id: 4242, name: rsn.trim() }] : [],
  };
}

export function mockSubscriptionTiers(): SubscriptionTier[] {
  return [
    {
      key: "free",
      name: "Free",
      description: "Core drop tracking for every clan.",
      scope: "group",
      price_cents: 0,
      currency: "USD",
      interval: "month",
      features: ["Live leaderboards", "Drop notifications", "Public group page"],
      entitlements: { events: false, hall_of_fame: false },
      flair: "none",
      recommended: false,
    },
    {
      key: "premium",
      name: "Premium",
      description: "Custom embeds, the Hall of Fame, and more for your clan.",
      scope: "group",
      price_cents: 500,
      currency: "USD",
      interval: "month",
      features: [
        "Everything in Free",
        "Seasonal lootboards",
        "Extended submission history",
        "Custom board themes",
      ],
      entitlements: { events: true, hall_of_fame: true },
      flair: "gold",
      recommended: true,
    },
    {
      key: "premium_plus",
      name: "Premium+",
      description: "For large, competitive clans.",
      scope: "group",
      price_cents: 1500,
      currency: "USD",
      interval: "month",
      features: [
        "Everything in Premium",
        "Unlimited members",
        "Advanced analytics",
        "Early access to new features",
      ],
      entitlements: { events: true, hall_of_fame: true },
      flair: "dragon",
      recommended: false,
    },
  ];
}

export function mockSupporters(): Supporters {
  return {
    groups: [
      {
        id: 267,
        name: "DropTracker Test",
        tier_name: "Patron",
        member_count: 7,
        since: 1783434457,
        flair: { tier_key: "t3", tier_name: "Patron", style: "amethyst" },
      },
      {
        id: 190,
        name: "Frontier",
        tier_name: "Sponsor",
        member_count: 456,
        since: 1783169211,
        flair: { tier_key: "t2", tier_name: "Sponsor", style: "gold" },
      },
    ],
    players: [
      { user_id: 645, player_id: 4782, name: "Nycolas Cage", since: 1783516018 },
      { user_id: 746, player_id: 5126, name: "Dizzied", since: 1783516018 },
    ],
  };
}

export function mockPbBosses(groupId?: number): PbBossIndex {
  return {
    group_id: groupId ?? null,
    ...(groupId != null ? { group_name: "Mock Clan" } : {}),
    bosses: [
      {
        npc_id: 13696,
        name: "Chambers of Xeric",
        entry_count: 7130,
        player_count: 1744,
        featured: true,
        team_sizes: ["Solo", "2", "3", "4", "5"],
        best: {
          time_ms: 232000,
          time_display: "3:52.0",
          team_size: "5",
          player_id: 42,
          player_name: "Zezima",
          pb_id: 4201,
          has_loadout: true,
        },
      },
      {
        npc_id: 2042,
        name: "Zulrah",
        entry_count: 1970,
        player_count: 1954,
        featured: false,
        team_sizes: ["Solo"],
        best: {
          time_ms: 44400,
          time_display: "0:44.4",
          team_size: "Solo",
          player_id: 43,
          player_name: "Woox",
          pb_id: 4301,
          has_loadout: false,
        },
      },
    ],
  };
}

export function mockPbBoard(npcId: number, groupId?: number): PbBossBoard {
  const entry = (rank: number, pid: number, name: string, ms: number, display: string) => ({
    rank,
    player_id: pid,
    player_name: name,
    time_ms: ms,
    time_display: display,
    date_ts: 1783434457,
    // Row ids are fictional; only the record holders have a captured loadout.
    pb_id: pid * 100 + rank,
    has_loadout: rank === 1,
    ...(groupId != null ? { global_rank: rank + 3 } : {}),
  });
  return {
    npc_id: npcId,
    name: "Chambers of Xeric",
    icon_url: `https://www.droptracker.io/img/npcdb/${npcId}.png`,
    entry_count: 7130,
    player_count: 1744,
    group_id: groupId ?? null,
    ...(groupId != null ? { group_name: "Mock Clan" } : {}),
    boards: [
      {
        team_size: "Solo",
        size_label: "Solo",
        total_players: 919,
        entries: [
          entry(1, 42, "Zezima", 557000, "9:17.0"),
          entry(2, 43, "Woox", 561000, "9:21.0"),
          entry(3, 44, "Lynx Titan", 570000, "9:30.0"),
        ],
      },
      {
        team_size: "2",
        size_label: "2 players",
        total_players: 512,
        entries: [entry(1, 45, "B0aty", 495000, "8:15.0")],
      },
    ],
  };
}

export function mockPersonalBestLoadout(pbId: number): PersonalBestLoadout {
  const item = (slot: number, item_id: number, name: string, quantity = 1) => ({
    slot,
    item_id,
    quantity,
    name,
    icon: `https://www.droptracker.io/img/itemdb/${item_id}.png`,
  });
  return {
    pb_id: pbId,
    has_loadout: true,
    boss: "Chambers of Xeric",
    equipment: [
      item(0, 10828, "Helm of neitiznot"),
      item(1, 21295, "Infernal cape"),
      item(2, 19553, "Amulet of torture"),
      item(3, 20997, "Twisted bow"),
      item(4, 13072, "Elite void top"),
      item(7, 13073, "Elite void robe"),
      item(9, 8842, "Void knight gloves"),
      item(10, 13239, "Primordial boots"),
      item(12, 11773, "Berserker ring (i)"),
      item(13, 11212, "Dragon arrow", 500),
    ],
    inventory: [
      item(0, 12695, "Super combat potion(4)"),
      item(1, 2444, "Ranging potion(4)"),
      item(2, 385, "Shark", 1),
      item(3, 385, "Shark", 1),
      item(27, 995, "Coins", 1_250_000),
    ],
    model: null,
  };
}

export function mockNpcDetail(npcId: number): NpcDetail {
  return {
    npc_id: npcId,
    name: "Vorkath",
    canonical_slug: "vorkath",
    icon_url: `https://www.droptracker.io/img/npcdb/${npcId}.png`,
    wiki_url: "https://oldschool.runescape.wiki/w/Vorkath",
    lifetime: {
      loot: money(17_134_824_514),
      drop_count: 391_830,
      unique_players: 1018,
      last_drop_ts: 1783768488,
    },
    month: {
      partition: 202607,
      loot: money(780_516_575),
      drop_count: 20_425,
      unique_players: 160,
    },
    top_players: NAMES.slice(0, 5).map((name, i) => ({
      rank: i + 1,
      player_id: 1000 + i,
      player_name: name,
      loot: money(500_000_000 / (i + 1)),
      drop_count: Math.floor(40_000 / (i + 1)),
    })),
    recent_drops: NAMES.slice(0, 6).map((name, i) => ({
      drop_id: 9_000_000 - i,
      item_id: i % 2 === 0 ? 22006 : 11286,
      item_name: i % 2 === 0 ? "Skeletal visage" : "Draconic visage",
      icon_url: `https://www.droptracker.io/img/itemdb/${i % 2 === 0 ? 22006 : 11286}.png`,
      player_id: 1000 + i,
      player_name: name,
      value: money(14_000_000),
      quantity: 1,
      ts: 1783768488 - i * 3600,
    })),
  };
}

export function mockNpcDropTable(npcId: number): NpcDropTable {
  const row = (
    itemId: number,
    name: string,
    rarity: number,
    lastName: string | null,
  ): NpcDropTable["items"][number] => ({
    item_id: itemId,
    name,
    icon_url: `https://www.droptracker.io/img/itemdb/${itemId}.png`,
    quantity: "1",
    noted: false,
    rarity,
    rolls: 1,
    last_drop:
      lastName == null
        ? null
        : {
            player_id: 4242,
            player_name: lastName,
            ts: 1783768488,
            value: money(14_000_000),
          },
  });
  return {
    npc_id: npcId,
    name: "Vorkath",
    items: [
      row(11943, "Superior dragon bones", 1, "Zezima"),
      row(22106, "Jar of decay", 1 / 3000, "Woox"),
      row(22006, "Skeletal visage", 1 / 5000, "B0aty"),
      row(21992, "Vorki", 1 / 3000, null),
    ],
    last_drops_status: "ready",
  };
}

export function mockItemDetail(itemId: number): ItemDetail {
  return {
    item_id: itemId,
    name: "Skeletal visage",
    canonical_slug: "skeletal-visage",
    icon_url: `https://www.droptracker.io/img/itemdb/${itemId}.png`,
    wiki_url: "https://oldschool.runescape.wiki/w/Skeletal_visage",
    stackable: false,
    ge_value: money(14_101_200),
    lifetime: {
      loot: money(288_236_091),
      quantity: 20,
      drop_count: 20,
      unique_players: 18,
      last_drop_ts: 1753903651,
    },
    month: {
      partition: 202607,
      loot: money(28_000_000),
      quantity: 2,
      drop_count: 2,
      unique_players: 2,
    },
    top_receivers: NAMES.slice(0, 5).map((name, i) => ({
      rank: i + 1,
      player_id: 1000 + i,
      player_name: name,
      loot: money(43_000_000 / (i + 1)),
      quantity: 3 - Math.min(i, 2),
      drop_count: 3 - Math.min(i, 2),
    })),
    stats_status: "ready",
    recent_drops: NAMES.slice(0, 6).map((name, i) => ({
      drop_id: 9_000_000 - i,
      npc_id: 8060,
      npc_name: "Vorkath",
      npc_icon_url: "https://www.droptracker.io/img/npcdb/8060.png",
      player_id: 1000 + i,
      player_name: name,
      value: money(14_000_000),
      quantity: 1,
      ts: 1783768488 - i * 86400,
    })),
    sources: {
      total: 1,
      npcs: [
        {
          npc_id: 8060,
          name: "Vorkath",
          icon_url: "https://www.droptracker.io/img/npcdb/8060.png",
          quantity: "1",
          rarity: 1 / 5000,
          rolls: 1,
        },
      ],
    },
  };
}

export function mockAuthorizedUsers(): AuthorizedUsersResponse {
  return {
    users: [
      {
        user_id: 1,
        discord_id: "207526562331885568",
        username: "mockowner",
        role: "owner",
        sources: ["web", "discord"],
      },
      {
        user_id: 2,
        discord_id: "528746710042804247",
        username: "mockadmin",
        role: "admin",
        sources: ["discord"],
      },
    ],
    owner_user_id: 1,
    can_manage_admins: true,
    discord_perms_grant_admin: true,
    verification_code: { active: false, can_manage: true },
  };
}

export function mockEventManagers(): EventManagersResponse {
  return {
    managers: [{ user_id: 3, discord_id: "339175417668501504", username: "mockeventmgr" }],
  };
}

/** A group's notification blacklist: one entry of each kind, so all three of
 * the editor's lists — and the icon path — are visible in mock mode. The two
 * region rows cover both shapes: an area name spanning several map regions,
 * and a bare id covering exactly one. */
export function mockNotificationBlacklist(): NotificationBlacklist {
  return {
    entries: [
      {
        id: 1,
        entry_type: "item",
        name: "Bones",
        match_key: "bones",
        game_id: 526,
        added_at: "2026-08-01T12:00:00",
        resolved_name: null,
        covers: null,
      },
      {
        id: 2,
        entry_type: "npc",
        name: "Barrows",
        match_key: "barrows",
        game_id: null,
        added_at: "2026-08-02T12:00:00",
        resolved_name: null,
        covers: null,
      },
      {
        id: 3,
        entry_type: "region",
        name: "Castle Wars",
        match_key: "castle-wars",
        game_id: null,
        added_at: "2026-08-03T12:00:00",
        resolved_name: null,
        covers: "area",
      },
      {
        id: 4,
        entry_type: "region",
        name: "9520",
        match_key: "#9520",
        game_id: 9520,
        added_at: "2026-08-03T12:05:00",
        resolved_name: "Castle Wars",
        covers: "region",
      },
    ],
    limit: 250,
  };
}

/** Members' own death messages (GET /me/death-messages): one account with
 * messages that one group posts and another has not switched on, and one with
 * nothing written yet — so every editor state shows in mock mode. */
/** Sample member messages per non-death type, for the mock editor and review. */
const MOCK_MEMBER_MESSAGES: Record<Exclude<MemberMessageType, "death">, {
  tokens: { token: string; help: string; sample: string }[];
  messages: string[];
}> = {
  clog: {
    tokens: [
      { token: "{player_name}", help: "Your name", sample: "Zezima" },
      { token: "{item_name}", help: "The item you logged", sample: "Tanzanite fang" },
      { token: "{source}", help: "Where it came from", sample: "Zulrah" },
      { token: "{kill_count}", help: "Your kill count there", sample: "412" },
      { token: "{slots_unlocked}", help: "Your collection log slots", sample: "1,024" },
      { token: "{slots_total}", help: "Collection log slots in the game", sample: "1,692" },
    ],
    messages: ["{player_name} finally saw a {item_name} after {kill_count} kills"],
  },
  drop: {
    tokens: [
      { token: "{player_name}", help: "Your name", sample: "Zezima" },
      { token: "{item_name}", help: "The item you got", sample: "Twisted bow" },
      { token: "{source}", help: "What dropped it", sample: "Great Olm" },
      { token: "{value}", help: "What it's worth", sample: "1.2B" },
      { token: "{quantity}", help: "How many", sample: "1" },
      { token: "{kill_count}", help: "Your kill count there", sample: "57" },
    ],
    messages: ["{player_name} just made {value} off {source}"],
  },
  pb: {
    tokens: [
      { token: "{player_name}", help: "Your name", sample: "Zezima" },
      { token: "{boss}", help: "The boss or activity", sample: "Vorkath" },
      { token: "{time}", help: "Your new best time", sample: "1:02.40" },
      { token: "{team_size}", help: "Team size", sample: "Solo" },
      { token: "{kill_count}", help: "Your kill count there", sample: "1,204" },
    ],
    messages: ["{player_name} shaved {boss} down to {time}"],
  },
};

export function mockClipLibrary(): ClipLibrary {
  const { players } = mockMe();
  const [main, alt] = [players[0]!, players[1]!];
  return {
    signed_in: true,
    game_account: null,
    custom_max: 25,
    automatic_max: 200,
    accounts: [main, alt].map((p) => ({ player_id: p.id, player_name: p.name })),
    clips: [
      {
        id: "20261228120000-0a1b2c3d",
        player_id: main.id,
        created_at: "2026-12-28T12:00:00Z",
        custom: false,
        moments: [{ type: "DROP", name: "Drop: Eternal crystal" }],
        seconds: 20,
        poster: "waiting",
        can_delete: true,
      },
      {
        id: "20261227200000-4e5f6a7b",
        player_id: alt.id,
        created_at: "2026-12-27T20:00:00Z",
        custom: true,
        moments: [],
        seconds: 95,
        poster: "none",
        can_delete: true,
      },
    ],
  };
}

export function mockMyDeathMessages(type: MemberMessageType = "death"): MyDeathMessages {
  const death = mockMyDeathMessagesForDeaths();
  if (type === "death") return death;
  const sample = MOCK_MEMBER_MESSAGES[type];
  return {
    ...death,
    type,
    tokens: sample.tokens,
    players: death.players.map((p, i) => ({ ...p, messages: i === 0 ? sample.messages : [] })),
  };
}

function mockMyDeathMessagesForDeaths(): MyDeathMessages {
  return {
    type: "death",
    max_messages: 5,
    max_length: 150,
    tokens: [
      { token: "{player_name}", help: "Your name", sample: "Zezima" },
      { token: "{killer}", help: "What killed you", sample: "Vorkath" },
      { token: "{location}", help: "Where you died", sample: "Ungael" },
      { token: "{value_lost}", help: "GP value of the items you lost", sample: "4.2M" },
      { token: "{value_kept}", help: "GP value of the items you kept", sample: "18.9M" },
      { token: "{killer_combat_level}", help: "Your killer's combat level", sample: "392" },
    ],
    players: [
      {
        id: 1,
        name: "RuneLite Ron",
        messages: ["{player_name} forgot to pray against {killer}", "{player_name} planked at {location}"],
        updated_at: "2026-09-14T12:00:00",
        groups: [
          { id: 101, name: "Clan 1", allowed: true, blocked: false },
          { id: 102, name: "Clan 2", allowed: false, blocked: false },
        ],
      },
      {
        id: 2,
        name: "Iron Ron",
        messages: [],
        updated_at: null,
        groups: [{ id: 101, name: "Clan 1", allowed: true, blocked: false }],
      },
    ],
  };
}

/** A group's review of members' own death messages: one member writing, one
 * blocked. */
export function mockGroupMemberDeathMessages(
  type: MemberMessageType = "death",
): GroupMemberDeathMessages {
  if (type !== "death") {
    const death = mockGroupMemberDeathMessages("death");
    return {
      ...death,
      type,
      enabled: false,
      members: death.members.map((m) => ({ ...m, messages: MOCK_MEMBER_MESSAGES[type].messages })),
    };
  }
  return {
    type: "death",
    enabled: true,
    members: [
      {
        id: 1,
        name: "RuneLite Ron",
        messages: ["{player_name} forgot to pray against {killer}"],
        updated_at: "2026-09-14T12:00:00",
        blocked: false,
        blocked_at: null,
      },
      {
        id: 3,
        name: "Troll Tom",
        messages: ["{player_name} is bad at the game"],
        updated_at: "2026-09-13T20:00:00",
        blocked: true,
        blocked_at: "2026-09-14T09:30:00",
      },
    ],
  };
}

/** Sign-up pool for a `signup_pool` event, enriched with the ability fields the
 * admin sorts on (EHB / total level / monthly loot). Half unassigned, a spread
 * of EHB so sorting/filtering is visible; a couple of `null` EHB rows exercise
 * the "unknown" ("—") rendering. */
export function mockEventSignups(): EventSignup[] {
  const now = Math.floor(Date.now() / 1000);
  const ehbs: (number | null)[] = [1842.5, 934.2, 2610, null, 512.8, 88.4, 1420, 305.1, null, 61.7];
  const levels = [2277, 2201, 2154, 1983, 2050, 1621, 2277, 1875, 1402, 1290];
  const loot = [
    412_000_000, 88_500_000, 1_240_000_000, 0, 26_400_000, 4_100_000, 305_000_000, 12_900_000, 0,
    780_000,
  ];
  return NAMES.map((name, i) => ({
    player_id: 1000 + i,
    player_name: name,
    group_id: i % 3 === 0 ? 2 : 1,
    group_name: i % 3 === 0 ? "Rivals" : "Mock Clan",
    team_id: i % 2 === 0 ? null : i % 4 === 1 ? 101 : 102,
    source: i % 4 === 0 ? ("discord" as const) : ("web" as const),
    signed_up_at: now - i * 3600,
    ehb: ehbs[i] ?? null,
    total_level: levels[i] ?? null,
    monthly_loot: money(loot[i] ?? 0),
  }));
}

export function mockGroupSubscription(groupId: number): GroupSubscription {
  const renews = Math.floor(Date.now() / 1000) + 18 * 86400;
  // Pool model: a legacy PayPal base leg + a member's Stripe difference leg
  // together cover Premium+ ($15/mo).
  return {
    group_id: groupId,
    tier_key: "premium_plus",
    status: "active",
    provider: null,
    current_period_end: renews,
    cancel_at_period_end: false,
    total_monthly_cents: 1500,
    legs: [
      {
        id: 1,
        user_id: null,
        user_name: null,
        tier_key: "premium",
        amount_cents: 500,
        provider: "paypal",
        status: "active",
        current_period_end: renews,
        cancel_at_period_end: false,
        mine: false,
      },
      {
        id: 2,
        user_id: 1,
        user_name: "MockUser",
        tier_key: "premium_plus",
        amount_cents: 1000,
        provider: "stripe",
        status: "active",
        current_period_end: renews + 5 * 86400,
        cancel_at_period_end: false,
        mine: true,
      },
    ],
    entitlements: {
      events: true,
      events_max_active: 3,
      hall_of_fame: true,
      custom_embeds: true,
      video_submissions: true,
      video_daily_limit: 100,
      lootboard_refresh_minutes: 5,
      lootboard_instant: true,
      custom_points: true,
      ai_task_gen_daily: 75,
      custom_site: true,
      event_site: true,
      event_sites_max_live: 5,
      custom_bot_profile: true,
      custom_footer: true,
    },
  };
}

export function mockGroupSubscriptionSummary(groupId: number): GroupSubscriptionSummary {
  return {
    group_id: groupId,
    tier_key: "premium",
    tier_name: "Premium",
    total_monthly_cents: 500,
    next_tier: { key: "premium_plus", name: "Premium+", price_cents: 1500, delta_cents: 1000 },
  };
}

export function mockAdminSubscriptionsOverview(): AdminSubscriptionsOverview {
  const now = Math.floor(Date.now() / 1000);
  const month = (offset: number) => {
    const d = new Date();
    d.setMonth(d.getMonth() - offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  };
  return {
    kpis: {
      mrr_cents: 6500,
      group_mrr_cents: 5500,
      user_mrr_cents: 1000,
      paying_groups: 4,
      active_user_subscriptions: 2,
      past_due: 1,
      lifetime_cents: 84500,
    },
    tier_distribution: [
      { tier_key: "premium", tier_name: "Premium", groups: 3 },
      { tier_key: "premium_plus", tier_name: "Premium+", groups: 1 },
    ],
    income_by_month: Array.from({ length: 12 }, (_, i) => ({
      month: month(11 - i),
      amount_cents: 4500 + ((i * 733) % 3000),
    })),
    subscriptions: [
      {
        scope: "group",
        id: 1,
        group_id: 101,
        group_name: "Clan 1",
        user_id: null,
        user_name: null,
        tier_key: "premium",
        amount_cents: 500,
        provider: "paypal",
        status: "active",
        live: true,
        current_period_end: now + 12 * 86400,
        cancel_at_period_end: false,
      },
      {
        scope: "group",
        id: 2,
        group_id: 101,
        group_name: "Clan 1",
        user_id: 1,
        user_name: "MockUser",
        tier_key: "premium_plus",
        amount_cents: 1000,
        provider: "stripe",
        status: "active",
        live: true,
        current_period_end: now + 20 * 86400,
        cancel_at_period_end: false,
      },
      {
        scope: "user",
        id: 5,
        group_id: null,
        group_name: null,
        user_id: 1098,
        user_name: "wimi.",
        tier_key: "supporter",
        amount_cents: 1000,
        provider: "stripe",
        status: "active",
        live: true,
        current_period_end: now + 28 * 86400,
        cancel_at_period_end: false,
      },
      {
        scope: "group",
        id: 3,
        group_id: 102,
        group_name: "Clan 2",
        user_id: null,
        user_name: null,
        tier_key: "premium",
        amount_cents: 500,
        provider: "paypal",
        status: "expired",
        live: false,
        current_period_end: now - 40 * 86400,
        cancel_at_period_end: true,
      },
    ],
    recent_payments: [
      {
        id: 3,
        scope: "user",
        group_id: null,
        group_name: null,
        user_id: 1098,
        user_name: "wimi.",
        tier_key: "supporter",
        provider: "stripe",
        amount_cents: 1000,
        currency: "USD",
        kind: "payment",
        paid_at: now - 3600,
      },
      {
        id: 2,
        scope: "group",
        group_id: 101,
        group_name: "Clan 1",
        user_id: 1,
        user_name: "MockUser",
        tier_key: "premium_plus",
        provider: "stripe",
        amount_cents: 1000,
        currency: "USD",
        kind: "payment",
        paid_at: now - 86400,
      },
      {
        id: 1,
        scope: "group",
        group_id: 101,
        group_name: "Clan 1",
        user_id: null,
        user_name: null,
        tier_key: "premium",
        provider: "paypal",
        amount_cents: 500,
        currency: "USD",
        kind: "payment",
        paid_at: now - 3 * 86400,
      },
    ],
    generated_at: now,
  };
}

export function mockUserSubscription(): UserSubscription {
  return {
    user_id: 1,
    tier_key: "supporter",
    status: "active",
    provider: "stripe",
    amount_cents: 750,
    current_period_end: Math.floor(Date.now() / 1000) + 18 * 86400,
    cancel_at_period_end: false,
    entitlements: { dm_submissions: true, supporter_flair: true, custom_profile: true, video_submissions: true },
  };
}

export function mockGroupEmbeds(): GroupEmbedsResponse {
  return {
    embeds: EMBED_TYPES.map((embed_type) => ({
      embed_type,
      custom:
        embed_type === "drop"
          ? {
              embed_type,
              // Titles are plain text in Discord; `url` is what links them, and
              // markdown belongs in the description/fields. Keep the mocks
              // demonstrating that, since they double as the worked example.
              title: "{item_name} — nice drop!",
              url: "https://www.droptracker.io/items/{item_id}",
              description: "**{player_name}** just received **{item_name}** from {npc_name}!",
              color: "#ffb83f",
              thumbnail: "https://static.runelite.net/cache/item/icon/{item_id}.png",
              image: null,
              timestamp: true,
              fields: [
                { name: "Value", value: "{total_value} gp", inline: true },
                { name: "Group rank", value: "#{group_rank}", inline: true },
              ],
              content: "{player_mention} just got {item_name}!",
            }
          : null,
      default: {
        embed_type,
        title: "{item_name}",
        url: null,
        description: "Default DropTracker notification for {player_name}.",
        color: "#7a5a32",
        thumbnail: null,
        image: null,
        timestamp: false,
        fields: [{ name: "Player", value: "{player_name}", inline: true }],
        content: null,
      },
      default_content: embed_type === "lb" ? null : "{player_mention} received a drop:",
      plain_default_content:
        embed_type === "lb" ? null : "{player_mention} received **{item_name}** ({item_value})",
    })),
  };
}

export function mockNotificationFooters(): NotificationFooters {
  return {
    entitled: true,
    default_footer: "Powered by the DropTracker | https://www.droptracker.io/",
    footer_types: [...FOOTER_TYPES],
    fallback_types: { pet_dupe: "pet", xp_milestone: "level_up" },
    all: { mode: "custom", text: "Clan Example | {month_name}" },
    types: { pb: { mode: "none", text: null } },
  };
}

const MOCK_LAYOUT_TYPES = ["event_started", "event_ended", "event_completion"] as const;

function mockLayoutBlocks(messageType: string): EventMessageLayout {
  return {
    message_type: messageType,
    accent_color: "#FFD700",
    blocks: [
      { type: "text", content: `## 🏁 {event_name} — ${messageType.replace(/_/g, " ")}` },
      { type: "separator" },
      { type: "text", content: "{description}" },
      {
        type: "buttons",
        buttons: [{ label: "View event", url: "{event_url}" }],
      },
    ],
  };
}

export function mockEventLayoutMeta(): EventLayoutMeta {
  return {
    types: MOCK_LAYOUT_TYPES.map((key) => ({
      key,
      label: key.replace(/^event_/, "").replace(/_/g, " "),
      group: "Lifecycle",
      description: "Mock event message type.",
      supports_standings: key === "event_ended",
      tokens: [
        { token: "event_name", help: "The event's name", sample: "Summer Loot Sweep" },
        {
          token: "event_url",
          help: "Event page URL",
          sample: "https://www.droptracker.io/events/42",
        },
        { token: "description", help: "Event description", sample: "Six weeks of loot." },
      ],
    })),
    limits: { max_blocks: 15, max_text_len: 2000, max_buttons: 5 },
    sample_standings: [
      { name: "Team Bandos", score: 120 },
      { name: "Team Zamorak", score: 95 },
    ],
    schema_version: 1,
  };
}

export function mockGroupEventLayouts(): GroupEventLayoutsResponse {
  return {
    layouts: MOCK_LAYOUT_TYPES.map((message_type) => ({
      message_type,
      custom: message_type === "event_started" ? mockLayoutBlocks(message_type) : null,
      default: mockLayoutBlocks(message_type),
    })),
  };
}

export function mockEventLayouts(): EventLayoutsResponse {
  return {
    layouts: MOCK_LAYOUT_TYPES.map((message_type) => ({
      message_type,
      override: null,
      effective: mockLayoutBlocks(message_type),
    })),
  };
}

export function mockEventMessagePreview(): EventMessagePreview {
  const values = {
    event_name: "Boss of the Week: Sarachnis",
    event_url: "https://www.droptracker.io/events/1",
    description: null,
  };
  return {
    types: {
      event_started: { values, example: [], standings: null },
      event_ended: {
        values,
        example: [],
        standings: { text: "🥇 **Zezima** — `412 pts`", example: true, limit: null },
      },
    },
    footer: "-# Boss of the Week: Sarachnis - Starts: <t:1799013600:R>",
    banner_url: null,
  };
}

/* Notification component layouts (mirrors services/component_layout.py). */
const MOCK_NOTIFICATION_TYPES = ["drop", "clog", "pb"] as const;

function mockNotificationLayout(): NotificationLayout {
  return {
    accent_color: "#c8aa6e",
    blocks: [
      { type: "text", content: "**{player_name}** has achieved a new personal best" },
      { type: "separator", divider: true, spacing: "small" },
      {
        type: "section",
        content: "### {npc_name}\n# {personal_best}",
        thumbnail: "{gear_image_url}",
      },
      { type: "media", urls: ["{image_url}"] },
    ],
  };
}

export function mockNotificationLayoutMeta(): NotificationLayoutMeta {
  return {
    types: MOCK_NOTIFICATION_TYPES.map((key) => ({
      key,
      label: key,
      group: "Notifications",
      description: "Mock notification type.",
      tokens: [
        {
          token: "player_name",
          help: "The player, as a link",
          sample: "[RuneLite Ron](https://www.droptracker.io/players/1)",
          optional: false,
        },
        {
          token: "image_url",
          help: "Screenshot, when there is one",
          sample: "https://www.droptracker.io/img/proofs/sample.png",
          optional: true,
        },
      ],
    })),
    limits: { max_blocks: 30, max_text_len: 3500, max_media_items: 10, max_buttons: 5 },
  };
}

const MOCK_HOF_LAYOUT: HofLayout = {
  accent_color: null,
  blocks: [
    {
      type: "section",
      content: "## {boss_emoji} {boss_link} 🏆\n-# • Highest KC: `{top_kc}` kc by {top_kc_player}",
      thumbnail: "{boss_image_url}",
    },
    { type: "separator", divider: true },
    { type: "text", each_mode: true, content: "### {mode_name}" },
    { type: "leaderboard", each_mode: true, board: "pb", count: null },
  ],
};

export function mockHofLayoutMeta(): HofLayoutMeta {
  return {
    block_types: ["text", "section", "separator", "media", "buttons", "leaderboard"],
    boards: [
      { key: "pb", label: "Personal bests", help: "Fastest times.", value: "the time", default_line: "-# {medal} `{value}` - {player}" },
      { key: "kc", label: "Kill count", help: "Highest kill counts.", value: "the kill count", default_line: "-# {medal} {player} - `{value}` kc" },
      { key: "loot_month", label: "Loot this month", help: "Most loot this month.", value: "GP", default_line: "-# {medal} {player} - `{value}` gp" },
      { key: "loot_all", label: "Loot, all time", help: "Most loot ever.", value: "GP", default_line: "-# {medal} {player} - `{value}` gp" },
      { key: "delve", label: "Deepest delve", help: "Doom of Mokhaiotl only.", value: "the delve level", default_line: "-# {medal} {player} - level `{value}`" },
    ],
    token_groups: [
      { label: "Boss", tokens: [{ token: "boss_name", help: "The boss's name" }] },
      { label: "Top of each ranking", tokens: [{ token: "top_kc_player", help: "Highest KC" }] },
    ],
    row_tokens: [
      { token: "medal", help: "Medal" },
      { token: "player", help: "The member" },
      { token: "value", help: "The value" },
    ],
    default_bracket: "-# **{team_size}**",
    limits: { max_blocks: 30, max_rows: 10, max_text_len: 3500 },
    emojis: [],
    default_layout: MOCK_HOF_LAYOUT,
  };
}

export function mockGroupHofLayout(): GroupHofLayoutResponse {
  return {
    enabled: true,
    custom: null,
    active: false,
    default: MOCK_HOF_LAYOUT,
    updated_at: null,
    bosses: ["Chambers of Xeric", "Vorkath", "Zulrah"],
    emoji_supported: true,
  };
}

export function mockGroupNotificationLayouts(): GroupNotificationLayoutsResponse {
  return {
    enabled: true,
    layouts: MOCK_NOTIFICATION_TYPES.map((notification_type) => ({
      notification_type,
      custom: notification_type === "pb" ? mockNotificationLayout() : null,
      active: notification_type === "pb",
      default: mockNotificationLayout(),
      updated_at: notification_type === "pb" ? "2026-08-14T12:00:00" : null,
    })),
  };
}

/* Staff defaults (mirrors web_api/routes/notification_defaults.py). */
const MOCK_BUILTIN_EMBED_TYPES: readonly string[] = [
  "quest", "death", "diary", "slayer", "pvp_kill", "pvp_death", "pet_dupe",
];

export function mockEmbedDefaults(): EmbedDefaultsResponse {
  return {
    embeds: mockGroupEmbeds().embeds.map(({ embed_type, default: embed }) => {
      // The row-less types are sent an embed built in code; the rest have a
      // stored default and nothing behind it.
      const builtin = MOCK_BUILTIN_EMBED_TYPES.includes(embed_type);
      return {
        embed_type,
        template: builtin ? null : embed,
        builtin: builtin ? embed : null,
        builtin_content: embed_type === "lb" ? null : "{player_mention} received a drop:",
        custom_count: embed_type === "drop" ? 3 : 0,
        override_count: embed_type === "drop" ? 1 : 0,
      };
    }),
  };
}

export function mockEventLayoutDefaults(): EventLayoutDefaultsResponse {
  return {
    layouts: MOCK_LAYOUT_TYPES.map((message_type) => ({
      message_type,
      template: message_type === "event_started" ? mockLayoutBlocks(message_type) : null,
      builtin: mockLayoutBlocks(message_type),
      custom_count: message_type === "event_started" ? 2 : 0,
      override_count: message_type === "event_started" ? 1 : 0,
    })),
  };
}

export function mockNotificationLayoutDefaults(): NotificationLayoutDefaultsResponse {
  return {
    layouts: MOCK_NOTIFICATION_TYPES.map((notification_type) => ({
      notification_type,
      template: notification_type === "drop" ? mockNotificationLayout() : null,
      builtin: mockNotificationLayout(),
      custom_count: notification_type === "pb" ? 1 : 0,
      live_count: notification_type === "pb" ? 1 : 0,
    })),
  };
}

export function mockServices(): ServiceStatus[] {
  const now = Math.floor(Date.now() / 1000);
  // Mirrors the backend SERVICE_REGISTRY (web_api/routes/admin.py): every app
  // unit grouped by tier, plus read-only infrastructure rows.
  const svc = (
    unit: string,
    name: string,
    category: string,
    description: string,
    over: Partial<ServiceStatus> = {},
  ): ServiceStatus => ({
    unit,
    name,
    status: "running",
    active: true,
    since: now - 86400 * 3,
    description,
    category,
    kind: "service",
    port: null,
    sub_state: "running",
    memory_mb: 180,
    n_restarts: 0,
    enabled: true,
    last_result: "success",
    actions: ["start", "stop", "restart"],
    confirm_stop: false,
    confirm_restart: false,
    ...over,
  });
  return [
    svc("droptracker-api", "RuneLite intake API", "Web & APIs", "Receives plugin submissions", {
      port: 31323,
      confirm_stop: true,
    }),
    svc(
      "droptracker-webapi",
      "Web API (this backend)",
      "Web & APIs",
      "Serves /api/v1 for the website",
      {
        port: 31325,
        confirm_stop: true,
      },
    ),
    svc(
      "droptracker-node",
      "Website deploy (blue-green)",
      "Web & APIs",
      "Restart = zero-downtime deploy (~2 min)",
      {
        kind: "deploy",
        sub_state: "exited",
        memory_mb: null,
        actions: ["restart"],
      },
    ),
    svc(
      "droptracker-node-blue",
      "Website front-end — blue",
      "Web & APIs",
      "Next.js instance; one colour serves live traffic",
      {
        kind: "web",
        port: 31380,
        actions: ["restart"],
        confirm_stop: true,
        confirm_restart: true,
      },
    ),
    svc(
      "droptracker-node-green",
      "Website front-end — green",
      "Web & APIs",
      "Next.js instance; one colour serves live traffic",
      {
        kind: "web",
        port: 31381,
        actions: ["restart"],
        confirm_stop: true,
        confirm_restart: true,
      },
    ),
    svc(
      "droptracker-core",
      "Discord bot (core)",
      "Discord bots",
      "Slash commands, notifications, lootboard posting",
    ),
    svc(
      "droptracker-webhooks",
      "Webhook reader bot",
      "Discord bots",
      "Reads webhook-channel messages",
      {
        since: now - 3600,
        n_restarts: 2,
      },
    ),
    svc("droptracker-heartbeat", "Heartbeat bot", "Discord bots", "Uptime heartbeat"),
    svc(
      "droptracker-hof",
      "Hall of Fame bot (legacy)",
      "Discord bots",
      "Being retired — the core bot takes each group over as the old bot is removed",
    ),
    svc(
      "droptracker-webhook-consumer",
      "Intake queue consumer",
      "Processing & workers",
      "Drains webhook:queue",
      {
        confirm_stop: true,
      },
    ),
    svc(
      "droptracker-events",
      "Events consumer",
      "Processing & workers",
      "Applies submissions to active events",
    ),
    svc(
      "droptracker-lootboards",
      "Lootboard generator",
      "Processing & workers",
      "Regenerates lootboard images",
      {
        status: "failed",
        active: false,
        sub_state: "failed",
        memory_mb: null,
        last_result: "exit-code",
      },
    ),
    svc(
      "droptracker-player-updates",
      "Player updater",
      "Processing & workers",
      "WOM sync + leaderboards",
    ),
    svc(
      "droptracker-video-worker",
      "Video worker",
      "Processing & workers",
      "MJPEG→MP4 conversion + B2 upload",
    ),
    svc("nginx", "nginx", "Infrastructure", "Reverse proxy fronting every HTTP service", {
      kind: "infra",
      port: 80,
      actions: [],
    }),
    svc("mariadb", "MariaDB", "Infrastructure", "Primary database", {
      kind: "infra",
      port: 3306,
      actions: [],
    }),
    svc("redis-server", "Redis", "Infrastructure", "Leaderboards, queues, realtime pub/sub", {
      kind: "infra",
      port: 6379,
      actions: [],
    }),
  ];
}

export function mockServiceLogs(unit: string): ServiceLogs {
  const now = new Date();
  const lines = Array.from({ length: 20 }, (_, i) => {
    const t = new Date(now.getTime() - (20 - i) * 1000).toISOString().slice(11, 19);
    return `${t} ${unit}[1234]: processed batch ${1000 + i} ok`;
  });
  return { unit, lines };
}

export function mockBackupOverview(): BackupOverview {
  const now = Math.floor(Date.now() / 1000);
  const day = (offset: number) =>
    new Date((now - offset * 86400) * 1000).toISOString().slice(0, 10);
  const files = (date: string) => [
    { name: `data-${date}.sql.gz`, size: 3_150_000_000, modified: now - 3600 },
    { name: `data-schema-${date}.sql.gz`, size: 12_500, modified: now - 3500 },
    { name: `xenforo-${date}.sql.gz`, size: 223_000_000, modified: now - 3400 },
    { name: `redis-${date}.rdb.gz`, size: 400_000_000, modified: now - 3300 },
  ];
  return {
    unit: "droptracker-db-backup",
    running: false,
    timer: { enabled: true, active: true, next_run: now + 43200, last_trigger: now - 43200 },
    last_run: {
      started: now - 44400,
      finished: now - 43200,
      duration_seconds: 1200,
      success: true,
      result: "success",
      exit_status: 0,
    },
    sets: [0, 1, 2].map((i) => ({
      date: day(i),
      status: "complete" as const,
      total_bytes: 3_773_012_500,
      files: files(day(i)),
    })),
    disk: { free_bytes: 76_000_000_000, total_bytes: 440_000_000_000 },
    retention: { local_days: 7, remote_days: 30 },
  };
}

export function mockBackupOffsite(): BackupOffsite {
  const overview = mockBackupOverview();
  return {
    bucket: "droptracker-videos",
    prefix: "dt_backups/",
    total_bytes: overview.sets.reduce((sum, s) => sum + s.total_bytes, 0),
    days: overview.sets.map((s) => ({
      date: s.date,
      objects: s.files.length,
      total_bytes: s.total_bytes,
      files: s.files,
    })),
  };
}

export function mockAdminClips(): AdminClips {
  const { clips, accounts } = mockClipLibrary();
  const player_name = accounts[0]!.player_name;
  return {
    page: 1,
    limit: 50,
    total: clips.length,
    clips: clips.map((c, i) => ({
      ...c,
      player_name,
      bytes: 71_830,
      state: "stored",
      videos: i ? [] : [{ reason: "post", status: "done", error: null }],
    })),
  };
}

export function mockAdminClipsOverview(): AdminClipsOverview {
  return {
    clips: { total: 2, players: 1, bytes: 143_660, custom: 1 },
    disk: { recordings: 143_660, playable: 5_639_072, videos: 0, free: 210_000_000_000, converting: 0 },
    days: Array.from({ length: 30 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 10, 29 + i)).toISOString().slice(0, 10),
      clips: i > 27 ? 1 : 0,
      bytes: i > 27 ? 71_830 : 0,
      videos: i === 29 ? 1 : 0,
    })),
    top_players: [{ player_id: 1, player_name: "Zezima", clips: 2, bytes: 143_660 }],
    videos: {
      enabled: true,
      statuses: { preparing: 0, queued: 0, rendering: 0, done: 1, failed: 1 },
      reasons: { post: 1, request: 1, tester: 0 },
      average_seconds: 12,
      average_bytes: 6_900_000,
      recent: [
        {
          id: 2,
          clip_id: "20261227200000-4e5f6a7b",
          player_id: 1,
          player_name: "Zezima",
          names: false,
          reason: "request",
          status: "failed",
          tries: 2,
          created_at: "2026-12-28T12:05:00Z",
          finished_at: "2026-12-28T12:08:00Z",
          seconds: null,
          bytes: null,
          error: "the machine never answered",
        },
        {
          id: 1,
          clip_id: "20261228120000-0a1b2c3d",
          player_id: 1,
          player_name: "Zezima",
          names: true,
          reason: "post",
          status: "done",
          tries: 1,
          created_at: "2026-12-28T12:00:20Z",
          finished_at: "2026-12-28T12:01:10Z",
          seconds: 12,
          bytes: 6_900_000,
          error: null,
        },
      ],
    },
    posts: { waiting: 0, matched: 0, sent: 1, expired: 3, failed: 0 },
    fly: {
      app: "render",
      checked_at: "2026-12-28T12:10:00Z",
      machines: [
        { id: "a", name: "render-1", state: "stopped", region: "iad", cpus: 4, memory_mb: 8192 },
        { id: "b", name: "render-2", state: "stopped", region: "iad", cpus: 4, memory_mb: 8192 },
      ],
      hourly_usd: 0.183,
      idle_usd_month: 0.38,
      months: [
        { month: "2026-12", runs: 4, seconds: 640, usd: 0.0325 },
        { month: "2026-11", runs: 0, seconds: 0, usd: 0 },
      ],
    },
  };
}

export function mockB2Usage(): B2Usage {
  const now = Math.floor(Date.now() / 1000);
  return {
    bucket: "droptracker-video",
    generated_at: now,
    objects: 213,
    total_bytes: 7_806_710_062,
    prefixes: [
      { prefix: "dt_backups", objects: 8, total_bytes: 7_552_805_071 },
      { prefix: "dt_videos", objects: 205, total_bytes: 253_904_991 },
    ],
    largest: [
      {
        key: "dt_backups/mysql/2026-07-13/data-2026-07-13.sql.gz",
        size: 3_154_800_806,
        modified: now - 3600,
      },
      {
        key: "dt_backups/mysql/2026-07-12/data-2026-07-12.sql.gz",
        size: 3_145_368_292,
        modified: now - 90000,
      },
      {
        key: "dt_backups/mysql/2026-07-13/redis-2026-07-13.rdb.gz",
        size: 409_077_275,
        modified: now - 3500,
      },
    ],
    estimate: {
      storage_rate_usd_per_gb_month: 0.006,
      free_storage_bytes: 10_000_000_000,
      storage_usd_per_month: 0,
      free_egress_bytes_per_month: 23_420_130_186,
    },
  };
}

export function mockLootboard(groupId: number, period: string): Lootboard {
  const ITEMS: [number, string, number][] = [
    [20997, "Twisted bow", 1_100_000_000],
    [22486, "Scythe of vitur", 750_000_000],
    [27277, "Tumeken's shadow", 1_050_000_000],
    [11802, "Armadyl godsword", 18_000_000],
    [12924, "Toxic blowpipe", 4_500_000],
    [4151, "Abyssal whip", 1_800_000],
    [11785, "Armadyl crossbow", 32_000_000],
    [21006, "Dragon hunter lance", 60_000_000],
    [13652, "Dragon claws", 95_000_000],
    [11926, "Occult necklace", 600_000],
    [25738, "Masori body", 60_000_000],
    [19481, "Hydra leather", 18_000],
  ];
  const icon = (id: number) => `https://www.droptracker.io/img/itemdb/${id}.png`;

  const PLAYERS = [
    "Zezima",
    "B0aty",
    "Woox",
    "Framed",
    "SkillSpecs",
    "Odablock",
    "Torvesta",
    "Faux",
    "Settled",
    "Mr Mammal",
    "A Friend",
    "Solomission",
  ];

  const nowMs = Date.now();
  const stamp = (minsAgo: number) =>
    new Date(nowMs - minsAgo * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");

  const items = ITEMS.map(([item_id, name, unit], i) => {
    const quantity = 1 + ((i * 7) % 11);
    const total = unit * quantity;
    // Per-player tooltip breakdown: split the stack across a few recipients.
    const recipients = 1 + ((i * 3) % 3);
    let remainingQty = quantity;
    let remainingVal = total;
    const contributors = Array.from({ length: recipients }, (_, j) => {
      const last = j === recipients - 1;
      const q = last ? remainingQty : Math.max(1, Math.floor(quantity / recipients));
      const v = last ? remainingVal : Math.floor(total / recipients);
      remainingQty -= q;
      remainingVal -= v;
      return {
        player_id: 1000 + ((i + j) % PLAYERS.length),
        player_name: PLAYERS[(i + j) % PLAYERS.length] ?? "Unknown",
        quantity: q,
        value: money(v),
        last_at: stamp(30 + i * 90 + j * 45),
      };
    });
    return {
      item_id,
      name,
      quantity,
      value: money(total),
      icon_url: icon(item_id),
      is_coin: false,
      contributors,
      contributor_count: recipients,
    };
  });
  const total = items.reduce((s, it) => s + it.value.value, 0);
  const leaderboard = PLAYERS.map((player_name, i) => ({
    rank: i + 1,
    player_id: 1000 + i,
    player_name,
    total: money(Math.round(total / (i + 2))),
  }));

  const recent_drops = items.slice(0, 12).map((it, i) => ({
    item_id: it.item_id,
    name: it.name,
    icon_url: it.icon_url,
    player_id: 1000 + (i % PLAYERS.length),
    player_name: PLAYERS[i % PLAYERS.length] ?? "Unknown",
    quantity: 1,
    value: money(it.value.value),
    date_added: stamp(i * 47),
  }));

  return {
    group_id: groupId,
    period,
    total: money(total),
    items,
    background_url: "https://www.droptracker.io/img/lootboard/bank-new-clean-dark.png",
    canvas: { width: 1074, height: 795 },
    header: `Mock Clan's Tracked Drops for ${period === "all" ? "All Time" : period} - `,
    use_gp_colors: true,
    use_dynamic_colors: false,
    recent_drops,
    leaderboard,
  };
}

const DAY = 86400;

export function mockEvents(groupId?: number, status?: string): EventSummary[] {
  const now = Math.floor(Date.now() / 1000);
  const eventDefaults = {
    mode: "standard" as const,
    visibility: "public" as const,
    formation_mode: "self_join" as const,
    requires_confirmation: false,
    allow_live_edits: false,
    effort_visibility: "public" as const,
    hide_until_start: false,
    tasks_visibility: "public" as const,
    // web70a: mock events keep sign-ups open so the join panel stays
    // exercisable in mock mode (a started event closes them otherwise).
    allow_late_signups: true,
    roster_clan_sync: false,
    team_chat_tags: true,
    partial_points: false,
    partial_points_display: "folded" as const,
    signups_open: true,
    submission_policy: "all" as const,
    board_size: 5,
    bonus_line_points: 10,
    bonus_blackout_points: 100,
    leadership: { enabled: false, co_leaders: false, selection: "admin" as const },
    per_group_discord: false,
    // Recurring schedules (web82a) are opt-in; the mock events run continuously.
    has_schedule: false,
    schedule_summary: null,
  };
  const all: EventSummary[] = [
    {
      id: 1,
      group_id: groupId ?? 101,
      name: "Summer Bingo 2026",
      description: "A 5×5 bingo of bossing and skilling tasks.",
      status: "active",
      starts_at: now - 3 * DAY,
      ends_at: now + 11 * DAY,
      has_bingo: true,
      kind: "bingo" as const,
      activated_at: now - 3 * DAY,
      ...eventDefaults,
    },
    {
      id: 2,
      group_id: groupId ?? 101,
      name: "Spring Boss Race",
      description: "Most KC across the GWD bosses wins.",
      status: "past",
      starts_at: now - 40 * DAY,
      ends_at: now - 26 * DAY,
      has_bingo: false,
      kind: "standard" as const,
      activated_at: now - 40 * DAY,
      ended_at: now - 26 * DAY,
      ...eventDefaults,
    },
    {
      id: 3,
      group_id: groupId ?? 101,
      name: "GWD Loot Sweep",
      description: "Race to sweep the God Wars and Barrows collection logs.",
      status: "active",
      starts_at: now - 5 * DAY,
      ends_at: now + 9 * DAY,
      has_bingo: false,
      kind: "loot_sweep" as const,
      activated_at: now - 5 * DAY,
      ...eventDefaults,
    },
    {
      id: 4,
      group_id: groupId ?? 101,
      name: "Loot Sweep Duos",
      description: "A small-field sweep — three duos racing the same logs.",
      status: "active",
      starts_at: now - 2 * DAY,
      ends_at: now + 12 * DAY,
      has_bingo: false,
      kind: "loot_sweep" as const,
      activated_at: now - 2 * DAY,
      ...eventDefaults,
    },
    {
      id: 5,
      group_id: groupId ?? 101,
      name: "Autumn Ladder",
      description: "A ranked ladder of weekly boss targets — sign up before kickoff.",
      status: "draft",
      starts_at: now + 4 * DAY,
      ends_at: now + 18 * DAY,
      has_bingo: false,
      kind: "standard" as const,
      activated_at: null,
      ...eventDefaults,
    },
    {
      id: 6,
      group_id: groupId ?? 101,
      name: "Zulrah Blitz",
      description: "Boss of the Week: most Zulrah KC gained wins — bonus points for pets and sub-1:00 kills.",
      status: "active",
      starts_at: now - 2 * DAY,
      ends_at: now + 5 * DAY,
      has_bingo: false,
      kind: "botw" as const,
      activated_at: now - 2 * DAY,
      ...eventDefaults,
      formation_mode: "auto_assign" as const,
    },
    {
      id: 7,
      group_id: groupId ?? 101,
      name: "Mining Mayhem",
      description:
        "Skill of the Week in teams — the squad with the most Mining XP per member wins.",
      status: "active",
      starts_at: now - DAY,
      ends_at: now + 6 * DAY,
      has_bingo: false,
      kind: "sotw" as const,
      activated_at: now - DAY,
      ...eventDefaults,
      formation_mode: "self_join" as const,
    },
  ];
  return all.filter((e) => (status ? e.status === status : true));
}

/** Mock "mine" scope (GET /events?mine=true): the viewer's clan events —
 * two live, one upcoming draft, one past — so mock mode exercises every
 * glow-button state (multiple live, upcoming fallback, past excluded). */
export function mockEventsMine(status?: string): EventSummary[] {
  const MINE_IDS = new Set([1, 3, 5, 2]);
  return mockEvents(undefined, status).filter((e) => MINE_IDS.has(e.id));
}

export function mockEvent(id: number): EventDetail {
  const now = Math.floor(Date.now() / 1000);
  const summary = mockEvents().find((e) => e.id === id) ?? mockEvents()[0]!;
  if (summary.kind === "loot_sweep") {
    const board = mockEventLootSweep(id);
    return {
      ...summary,
      id,
      tasks: [],
      tasks_hidden: false,
      teams: board.teams.map((t) => ({
        id: t.id,
        name: t.name,
        score: t.score,
        coins: 0,
        ...(t.color ? { color: t.color } : {}),
        member_count: 2,
        members: [],
      })),
      progress: [],
      bingo: null,
      viewer: { player_ids_on_event: [1337], team_id: 31, signed_up_player_ids: [] },
      join_requires_code: false,
      join_code: null,
      starts_at: summary.starts_at ?? now,
      ends_at: summary.ends_at ?? now + 7 * DAY,
    };
  }
  if (summary.kind === "sotw" || summary.kind === "botw") {
    const teamRace = id === MOCK_TEAM_RACE_ID;
    return {
      ...summary,
      id,
      tasks_hidden: false,
      tasks: [
        {
          id: 901,
          type: "competition" as const,
          label: "Boss race: Zulrah",
          target: "Zulrah",
          target_value: 0,
          points: 0,
          requires_confirmation: false,
          visibility: "private" as const,
          difficulty: null,
          config: null,
          managed: true,
        },
      ],
      teams: teamRace
        ? MOCK_TEAM_RACE_TEAMS.map((t) => ({
            id: t.team_id,
            name: t.name,
            score: t.score,
            coins: 0,
            ...(t.color ? { color: t.color } : {}),
            member_count: t.members,
            members: [],
          }))
        : [{ id: 61, name: "Participants", score: 812, coins: 0, member_count: 24, members: [] }],
      progress: [],
      bingo: null,
      viewer: teamRace
        ? { player_ids_on_event: [1337], team_id: 71, signed_up_player_ids: [] }
        : { player_ids_on_event: [1337], team_id: 61, signed_up_player_ids: [1337] },
      join_requires_code: false,
      join_code: null,
      starts_at: summary.starts_at ?? now - 2 * DAY,
      ends_at: summary.ends_at ?? now + 5 * DAY,
      competition: mockEventCompetitionBlock(id),
    };
  }
  const cells = Array.from({ length: 25 }, (_, i) => ({
    index: i,
    label: ["Twisted bow", "Free space", "99 Slayer", "Vorkath 50kc", "Any 2 hilts"][i % 5]!,
    task_id: [12, null, 13, 11, 15][i % 5] ?? null,
    completed_by: i % 4 === 0 ? ["Team Red"] : i % 7 === 0 ? ["Team Blue"] : [],
    completions:
      i % 4 === 0
        ? [
            {
              team_id: 21,
              team_name: "Team Red",
              player_id: 1337,
              player_name: "Zezima",
              completed_at: now - i * 3600,
            },
          ]
        : i % 7 === 0
          ? [
              {
                team_id: 22,
                team_name: "Team Blue",
                player_id: 2003,
                player_name: "Framed",
                completed_at: now - 7200,
              },
            ]
          : [],
  }));
  return {
    ...summary,
    id,
    tasks_hidden: false,
    tasks: [
      {
        id: 11,
        type: "kc_target",
        label: "Vorkath 50 KC",
        target: "Vorkath",
        target_value: 50,
        points: 10,
        requires_confirmation: false,
        visibility: "public",
        tile: {
          badge: "KC TARGET",
          value: "50 KC",
          icons: [{ type: "npc", id: 8060, name: "Vorkath" }],
          icon_overflow: 0,
        },
      },
      {
        id: 12,
        type: "item_collection",
        label: "Obtain a Twisted bow",
        target: "Twisted bow",
        points: 50,
        requires_confirmation: true,
        visibility: "private",
        tile: {
          badge: "COLLECT",
          value: null,
          icons: [{ type: "item", id: 20997, name: "Twisted bow" }],
          icon_overflow: 0,
        },
      },
      {
        id: 13,
        type: "skill_target",
        label: "Reach 99 Slayer",
        target: "Slayer",
        target_value: 99,
        points: 25,
        requires_confirmation: false,
        visibility: "public",
        tile: {
          badge: "SKILL LEVEL",
          value: "Lvl 99",
          icons: [{ type: "skill", id: null, name: "slayer" }],
          icon_overflow: 0,
        },
      },
      {
        id: 14,
        type: "xp_target",
        label: "Gain 10M Ranged XP",
        target: "Ranged",
        target_value: 10_000_000,
        points: 15,
        requires_confirmation: false,
        visibility: "public",
        tile: {
          badge: "XP TARGET",
          value: "10.00M XP",
          icons: [{ type: "skill", id: null, name: "ranged" }],
          icon_overflow: 0,
        },
      },
      {
        id: 15,
        type: "item_collection",
        label: "Collect any 2 godsword hilts",
        target: null,
        target_value: 2,
        points: 30,
        requires_confirmation: false,
        visibility: "public",
        config: JSON.stringify({
          kind: "any_of",
          items: ["Bandos hilt", "Armadyl hilt", "Zamorak hilt", "Saradomin hilt"],
        }),
        tile: {
          badge: "ANY 2",
          value: null,
          icons: [
            { type: "item", id: 11812, name: "Bandos hilt" },
            { type: "item", id: 11810, name: "Armadyl hilt" },
            { type: "item", id: 11816, name: "Zamorak hilt" },
            { type: "item", id: 11814, name: "Saradomin hilt" },
          ],
          icon_overflow: 0,
        },
      },
    ],
    teams: [
      {
        id: 21,
        name: "Team Red",
        score: 120,
        coins: 0,
        color: "#e05c4c",
        member_count: 3,
        members: [
          { player_id: 1337, player_name: "Zezima", joined_at: now - 3 * DAY, effort_ehb: 3.2 },
          { player_id: 2001, player_name: "Woox", joined_at: now - 2 * DAY, effort_ehb: 3.2 },
          { player_id: 2002, player_name: "B0aty", joined_at: now - 2 * DAY, effort_ehb: 12.4 },
        ],
      },
      {
        id: 22,
        name: "Team Blue",
        score: 95,
        coins: 0,
        color: "#38bdf8", // custom (not in the default palette)
        member_count: 2,
        members: [
          { player_id: 2003, player_name: "Framed", joined_at: now - 3 * DAY, effort_ehb: 0.0 },
          { player_id: 2004, player_name: "Settled", joined_at: now - DAY, effort_ehb: 0 },
        ],
      },
      { id: 23, name: "Team Green", score: 60, coins: 0, member_count: 0, members: [] },
    ],
    progress: [
      { task_id: 11, team_id: 21, progress: 35, completed: false, completed_at: null },
      { task_id: 11, team_id: 22, progress: 50, completed: true, completed_at: now - 5400 },
      { task_id: 12, team_id: 21, progress: 1, completed: true, completed_at: now - 3600 },
      { task_id: 14, team_id: 22, progress: 4_250_000, completed: false, completed_at: null },
      { task_id: 15, team_id: 21, progress: 1, completed: false, completed_at: null },
      { task_id: 15, team_id: 22, progress: 2, completed: true, completed_at: now - 900 },
    ],
    bingo: summary.has_bingo ? { size: 5, cells } : null,
    viewer: { player_ids_on_event: [1337], team_id: 21, signed_up_player_ids: [] },
    join_requires_code: false,
    join_code: null,
    starts_at: summary.starts_at ?? now,
    ends_at: summary.ends_at ?? now + 7 * DAY,
  };
}

/** Loot Sweep mock roster: 8 teams so the matrix exercises ranking, the
 * pinned viewer column (team 31), palette fallbacks, and quiet tail teams.
 * `intensity` drives how far along each team's collection is (1 = leader). */
const LOOT_SWEEP_TEAMS: { id: number; name: string; color: string | null; intensity: number }[] = [
  { id: 31, name: "Whiteclaw", color: "#8db255", intensity: 0.8 },
  { id: 32, name: "Ironveil", color: "#d4537e", intensity: 1 },
  { id: 33, name: "Duskfall", color: null, intensity: 0.9 },
  { id: 34, name: "Emberkin", color: null, intensity: 0.65 },
  { id: 35, name: "Tidecall", color: null, intensity: 0.5 },
  { id: 36, name: "Stonewrit", color: null, intensity: 0.35 },
  { id: 37, name: "Ashenvow", color: null, intensity: 0.15 },
  { id: 38, name: "Palefang", color: null, intensity: 0 },
];

const LS_DECAY = 20;

function lsItem(
  item_name: string,
  item_id: number | null,
  points: number,
  extra: Partial<LootSweepGroup["items"][number]> = {},
): LootSweepGroup["items"][number] {
  // The board endpoint resolves icon_ids in prod; mirror it here so the mock
  // exercises the icon cluster (primary first unless virtual).
  const icon_ids = extra.icon_ids ?? (item_id != null && !extra.virtual ? [item_id] : []);
  return { item_name, item_id, points, icon_ids, ...extra };
}

/** Deterministic per-team progress for one set: `intensity` scales receipt
 * counts (with a small per-item wobble so columns don't look uniform), and
 * bonus/pet items only land for the two leading teams. Totals reuse the real
 * decay math so tooltips and sums match what the engine would award. */
function lsTeamEntry(
  teamId: number,
  intensity: number,
  set: Pick<LootSweepSet, "groups" | "set_bonus_points" | "set_bonus_max">,
): LootSweepSet["teams"][number] {
  const groups = set.groups.map((g, gi) => {
    let itemTotalSum = 0;
    let gatingComplete = true;
    const items = g.items.map((it, ii) => {
      const max = it.max_awards ?? defaultMaxAwards(it.awards_per_tier ?? 1);
      const gates = it.counts_for_group !== false;
      const wobble = (ii + gi + teamId) % 3;
      let count = Math.max(0, Math.round(intensity * max) - wobble);
      if (!gates) count = intensity >= 0.9 ? 1 : 0;
      count = Math.min(count, max);
      const scored = count;
      const points = itemTotal(it.points, count, max, LS_DECAY, it.awards_per_tier ?? 1, "linear");
      itemTotalSum = Math.round((itemTotalSum + points) * 100) / 100;
      if (gates && count < (it.required ?? 1)) gatingComplete = false;
      return { count, scored, points };
    });
    const awarded = gatingComplete ? Math.min(1, g.bonus_max) : 0;
    return {
      completions: awarded,
      awarded,
      bonus_total: awarded * g.bonus_points,
      item_total: itemTotalSum,
      items,
    };
  });
  const allDone = groups.every((g) => g.awarded > 0);
  const set_awarded = allDone ? Math.min(1, set.set_bonus_max) : 0;
  const set_total = set_awarded * set.set_bonus_points;
  return {
    team_id: teamId,
    total: groups.reduce((s, g) => s + g.item_total + g.bonus_total, 0) + set_total,
    set_completions: set_awarded,
    set_awarded,
    set_total,
    groups,
  };
}

function lsSet(
  roster: typeof LOOT_SWEEP_TEAMS,
  task_id: number,
  label: string,
  cfg: {
    set_bonus_points?: number;
    set_bonus_max?: number;
    category?: string;
    groups: LootSweepGroup[];
  },
): LootSweepSet {
  const base = {
    task_id,
    label,
    category: cfg.category,
    decay_percent: LS_DECAY,
    decay_mode: "linear" as const,
    set_bonus_points: cfg.set_bonus_points ?? 0,
    set_bonus_max: cfg.set_bonus_max ?? 1,
    groups: cfg.groups,
  };
  return {
    ...base,
    teams: roster.map((t) => lsTeamEntry(t.id, t.intensity, base)),
  };
}

/** Loot Sweep live board (GET /events/{id}/loot-sweep): three sets covering
 * the matrix's shapes — a plain boss, high-cap batched items (progress bars),
 * and a multi-group meta-set. Event 4 runs a 3-team field so dev exercises
 * the ≤4-team icon-tab mode. */
export function mockEventLootSweep(eventId: number): LootSweepBoard {
  const roster = eventId === 4 ? LOOT_SWEEP_TEAMS.slice(0, 3) : LOOT_SWEEP_TEAMS;
  const sets: LootSweepSet[] = [
    lsSet(roster, 41, "Kree'arra", {
      category: "gwd",
      groups: [
        {
          npcs: ["Kree'arra"],
          npc_id: 3162,
          bonus_points: 40,
          bonus_max: 1,
          items: [
            lsItem("Armadyl helmet", 11826, 9),
            lsItem("Armadyl chestplate", 11828, 9),
            lsItem("Armadyl chainskirt", 11830, 9),
            lsItem("Armadyl hilt", 11810, 13),
            lsItem("Pet kree'arra", null, 60, { counts_for_group: false, source: "pet" }),
          ],
        },
      ],
    }),
    lsSet(roster, 42, "K'ril Tsutsaroth", {
      category: "gwd",
      groups: [
        {
          npcs: ["K'ril Tsutsaroth"],
          npc_id: 3129,
          bonus_points: 35,
          bonus_max: 1,
          items: [
            lsItem("Steam battlestaff", 11787, 2, { awards_per_tier: 2 }),
            lsItem("Zamorakian spear", 11824, 2, {
              awards_per_tier: 2,
              match_names: ["Zamorakian hasta"],
            }),
            lsItem("Staff of the dead", 11791, 7),
            lsItem("Zamorak hilt", 11816, 7),
          ],
        },
      ],
    }),
    lsSet(roster, 43, "Barrows Brothers", {
      category: "group",
      set_bonus_points: 40,
      set_bonus_max: 1,
      groups: [
        {
          label: "Ahrim",
          npcs: ["Ahrim the Blighted"],
          npc_id: 1672,
          bonus_points: 4,
          bonus_max: 1,
          items: [
            lsItem("Ahrim's hood", 4708, 2, { required: 2 }),
            lsItem("Ahrim's robetop", 4712, 2),
            lsItem("Ahrim's robeskirt", 4714, 2),
            lsItem("Ahrim's staff", 4710, 2),
          ],
        },
        {
          label: "Dharok",
          npcs: ["Dharok the Wretched"],
          npc_id: 1673,
          bonus_points: 4,
          bonus_max: 1,
          items: [
            lsItem("Dharok's helm", 4716, 2),
            lsItem("Dharok's platebody", 4720, 2),
            lsItem("Dharok's platelegs", 4722, 2),
            lsItem("Dharok's greataxe", 4718, 2),
          ],
        },
      ],
    }),
    lsSet(roster, 44, "Chambers of Xeric", {
      category: "raids",
      set_bonus_points: 30,
      set_bonus_max: 1,
      groups: [
        {
          npcs: ["Great Olm"],
          npc_id: 7551,
          bonus_points: 25,
          bonus_max: 3,
          items: [
            // A virtual, pooled entry: any 3 ancestral pieces complete the slot.
            lsItem("Any ancestral piece", null, 3, {
              virtual: true,
              required: 3,
              match_names: ["Ancestral hat", "Ancestral robe top", "Ancestral robe bottom"],
              icon_ids: [21018, 21021, 21024],
            }),
            lsItem("Dragon claws", 13652, 6),
            lsItem("Twisted bow", 20997, 40, { max_awards: 3 }),
            lsItem("Olmlet", null, 45, { counts_for_group: false, source: "pet" }),
          ],
        },
      ],
    }),
  ];
  const totals = new Map<number, number>();
  for (const s of sets) {
    for (const t of s.teams) totals.set(t.team_id, (totals.get(t.team_id) ?? 0) + t.total);
  }
  return {
    event_id: eventId,
    kind: "loot_sweep",
    teams: roster.map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      score: totals.get(t.id) ?? 0,
    })),
    sets,
  };
}

const LS_MOCK_PLAYERS = ["Zezima", "Woox", "B0aty", "Framed", "Settled", "Sick Nerd"];

/** Receipt ledger for one item (the hover card): fabricated from the same
 * counts the board mock reports, with the exact per-receipt decay points so
 * card totals always match the cell. Every third receipt carries a fake
 * proof screenshot to exercise the thumbnail. */
export function mockEventLootSweepReceipts(
  eventId: number,
  taskId: number,
  item: string,
): LootSweepReceipts {
  const now = Math.floor(Date.now() / 1000);
  const board = mockEventLootSweep(eventId);
  const set = board.sets.find((s) => s.task_id === taskId) ?? board.sets[0]!;
  const wanted = item.trim().toLowerCase();
  let groupIdx = 0;
  let itemIdx = 0;
  let def = set.groups[0]!.items[0]!;
  set.groups.forEach((g, gi) =>
    g.items.forEach((it, ii) => {
      if (it.item_name.toLowerCase() === wanted) {
        groupIdx = gi;
        itemIdx = ii;
        def = it;
      }
    }),
  );
  const max = def.max_awards ?? defaultMaxAwards(def.awards_per_tier ?? 1);
  // A pooled entry's receipts cycle through its real piece names.
  const pieceNames = def.match_names?.length ? def.match_names : [def.item_name];
  return {
    event_id: eventId,
    task_id: set.task_id,
    item_name: def.item_name,
    item_id: def.item_id ?? null,
    virtual: def.virtual,
    required: def.required,
    match_names: def.match_names,
    icon_ids: def.icon_ids,
    teams: set.teams.map((t, ti) => {
      const count = t.groups[groupIdx]?.items[itemIdx]?.count ?? 0;
      return {
        team_id: t.team_id,
        receipts: Array.from({ length: count }, (_, k) => ({
          n: k + 1,
          quantity: 1,
          player_id: 1000 + ti * 10 + k,
          player_name: LS_MOCK_PLAYERS[(ti + k) % LS_MOCK_PLAYERS.length]!,
          received_at: now - (count - k) * 5400 * (ti + 1),
          points:
            itemTotal(def.points, k + 1, max, LS_DECAY, def.awards_per_tier ?? 1, "linear") -
            itemTotal(def.points, k, max, LS_DECAY, def.awards_per_tier ?? 1, "linear"),
          matched_name: pieceNames[k % pieceNames.length],
          proof_url: k % 3 === 0 ? "/img/npcdb/3162.png" : null,
          source_type: def.source === "pet" ? "pet" : "drop",
        })),
      };
    }),
  };
}

/** Public team page payload (standings context + roster + progress + feed). */
export function mockEventTeam(eventId: number, teamId: number): EventTeamDetail {
  const now = Math.floor(Date.now() / 1000);
  const event = mockEvent(eventId);
  const team = event.teams.find((t) => t.id === teamId) ?? event.teams[0]!;
  const rank =
    [...event.teams].sort((a, b) => b.score - a.score).findIndex((t) => t.id === team.id) + 1;
  return {
    event: mockEvents().find((e) => e.id === eventId) ?? mockEvents()[0]!,
    tasks_hidden: false,
    team: {
      id: team.id,
      name: team.name,
      score: team.score,
      rank,
      team_count: event.teams.length,
      member_count: team.member_count,
      coins: 0,
      loot_gp: money(312_500_000),
    },
    // Third member of each trio has never scored — exercises the empty state,
    // so every contribution field on that row must read zero together.
    members: (team.members ?? []).map((m, i) => ({
      ...m,
      completions: i % 3 === 2 ? 0 : 3 - (i % 3),
      quantity: i % 3 === 2 ? 0 : 40 - i * 12,
      tasks_contributed: i % 3 === 2 ? 0 : 1 + (i % 2),
      points: [7.5, 2.33, 0][i % 3]!,
      loot_gp: money([120_000_000, 88_400_000, 12_000_000][i % 3]!),
      last_contribution:
        i % 3 === 2
          ? null
          : {
              task_id: i % 2 === 0 ? 12 : 11,
              task_label: i % 2 === 0 ? "Obtain a Twisted bow" : "Vorkath 50 KC",
              task_type: i % 2 === 0 ? "item_collection" : "kc_target",
              quantity: i % 2 === 0 ? 1 : 14,
              source_type: i % 2 === 0 ? "drop" : "kc",
              matched_target: i % 2 === 0 ? "Twisted bow" : null,
              created_at: now - 900 * (i + 1),
            },
      // Bingo EHB. The i%3===2 member is the case the feature exists for:
      // no contributions at all, but 240 Vorkath kills behind them.
      effort:
        i % 3 === 2
          ? {
              ehb_hours: 11.35,
              ehb_estimated_hours: 0,
              skill_hours: 4.29,
              skills: [
                { skill: "agility", xp: 437_600, hours: 4.29, full_hours: 4.29, frozen: false },
                { skill: "slayer", xp: 88_000, hours: 0, full_hours: 0.83, frozen: false },
              ],
              rates_known: true,
              kills: 240,
              bosses: [
                {
                  npc_id: 8061,
                  name: "Vorkath",
                  metric: "vorkath",
                  kills: 240,
                  ehb_hours: 7.06,
                  estimated: false,
                  frozen: false,
                  rolled: null,
                  paired: null,
                },
              ],
              boss_count: 1,
              last_at: now - 3600,
              frozen: 0,
            }
          : {
              ehb_hours: i % 2 === 0 ? 2.17 : 0.41,
              // Odd members demo the derived-rate estimate ("~25m").
              ehb_estimated_hours: i % 2 === 0 ? 0 : 0.41,
              rates_known: true,
              kills: i % 2 === 0 ? 100 : 14,
              bosses: [
                {
                  npc_id: i % 2 === 0 ? 12821 : 15742,
                  name: i % 2 === 0 ? "Chambers of Xeric" : "The Maggot King",
                  metric: i % 2 === 0 ? "chambers_of_xeric" : "maggot_king",
                  kills: i % 2 === 0 ? 100 : 14,
                  ehb_hours: i % 2 === 0 ? 2.17 : 0.41,
                  estimated: i % 2 !== 0,
                  frozen: i % 2 !== 0,
                  rolled: null,
                  paired: null,
                },
              ],
              boss_count: 1,
              last_at: now - 900 * (i + 1),
              frozen: i % 2 === 0 ? 0 : 1,
            },
      items:
        i % 3 === 0
          ? [{ name: "Twisted bow", item_id: 20997, quantity: 1, drops: 1 }]
          : i % 3 === 1
            ? [{ name: "Dragon claws", item_id: 13652, quantity: 3, drops: 2 }]
            : [],
      tasks:
        i % 3 === 2
          ? []
          : [
              {
                task_id: i % 2 === 0 ? 12 : 11,
                task_label: i % 2 === 0 ? "Obtain a Twisted bow" : "Vorkath 50 KC",
                task_type: i % 2 === 0 ? "item_collection" : "kc_target",
                // 14 kills, one contribution — the folding this page fixes.
                contributions: 1,
                quantity: i % 2 === 0 ? 1 : 14,
              },
            ],
    })),
    items: [
      { name: "Twisted bow", item_id: 20997, quantity: 1, drops: 1 },
      { name: "Dragon claws", item_id: 13652, quantity: 3, drops: 2 },
      { name: "Bandos chestplate", item_id: 11832, quantity: 1, drops: 1 },
    ],
    tasks: event.tasks.map((t, i) => ({
      ...t,
      progress: [35, 1, 0, 4_250_000][i] ?? 0,
      completed: i === 1,
      completed_at: i === 1 ? now - 3600 : null,
    })),
    activity: [
      {
        id: 901,
        task_id: 11,
        task_label: "Vorkath 50 KC",
        player_id: 1337,
        player_name: "Zezima",
        quantity: 1,
        source_type: "kc",
        created_at: now - 900,
      },
      {
        id: 900,
        task_id: 12,
        task_label: "Obtain a Twisted bow",
        player_id: 2001,
        player_name: "Woox",
        quantity: 1,
        source_type: "drop",
        created_at: now - 3600,
      },
      {
        id: 899,
        task_id: 11,
        task_label: "Vorkath 50 KC",
        player_id: 2002,
        player_name: "B0aty",
        quantity: 1,
        source_type: "kc",
        created_at: now - 5400,
      },
    ],
  };
}

/** Event-wide player contribution leaderboard (Players tab). */
export function mockEventPlayers(eventId: number): EventPlayersResponse {
  const event = mockEvents().find((e) => e.id === eventId) ?? mockEvents()[0]!;
  const players: EventPlayerRow[] = [
    {
      player_id: 2001,
      player_name: "Woox",
      team_id: 1,
      team_name: "Team Alpha",
      team_color: "#c0392b",
      role: "leader",
      points: 42.5,
      completions: 8,
      quantity: 190,
      tasks_contributed: 5,
      loot_gp: money(184_000_000),
      effort: {
        ehb_hours: 16.9,
        ehb_estimated_hours: 4.5,
        rates_known: true,
        kills: 650,
        bosses: [
          {
            npc_id: 12821,
            name: "Chambers of Xeric",
            metric: "chambers_of_xeric",
            kills: 320,
            ehb_hours: 9.14,
            estimated: false,
            frozen: false,
            rolled: null,
            paired: null,
          },
          {
            npc_id: 8061,
            name: "Vorkath",
            metric: "vorkath",
            kills: 200,
            ehb_hours: 5.88,
            estimated: false,
            frozen: true,
            rolled: null,
            paired: null,
          },
          // WOM publishes no rate — priced with our derived rate, tilde'd.
          {
            npc_id: 15742,
            name: "The Maggot King",
            metric: "maggot_king",
            kills: 130,
            ehb_hours: 4.5,
            estimated: true,
            frozen: false,
            rolled: null,
            paired: null,
          },
        ],
        boss_count: 3,
        frozen: 1,
      },
      items: [
        { name: "Twisted bow", item_id: 20997, quantity: 1, drops: 1 },
        { name: "Dragon claws", item_id: 13652, quantity: 3, drops: 2 },
      ],
    },
    {
      player_id: 1337,
      player_name: "Zezima",
      team_id: 1,
      team_name: "Team Alpha",
      team_color: "#c0392b",
      role: null,
      points: 21,
      completions: 5,
      quantity: 88,
      tasks_contributed: 3,
      loot_gp: money(96_500_000),
      effort: {
        ehb_hours: 3.2,
        ehb_estimated_hours: 0,
        rates_known: true,
        kills: 110,
        bosses: [
          {
            npc_id: 8061,
            name: "Vorkath",
            metric: "vorkath",
            kills: 110,
            ehb_hours: 3.24,
            estimated: false,
            frozen: false,
            rolled: null,
            paired: null,
          },
        ],
        boss_count: 1,
        frozen: 0,
      },
      items: [{ name: "Bandos chestplate", item_id: 11832, quantity: 1, drops: 1 }],
    },
    {
      player_id: 2002,
      player_name: "B0aty",
      team_id: 2,
      team_name: "Team Bravo",
      team_color: "#2980b9",
      role: "leader",
      points: 12.33,
      completions: 3,
      quantity: 40,
      tasks_contributed: 2,
      loot_gp: money(41_200_000),
      effort: {
        ehb_hours: 0,
        ehb_estimated_hours: 0,
        rates_known: true,
        kills: 0,
        bosses: [],
        boss_count: 0,
        last_at: null,
        frozen: 0,
      },
      items: [],
    },
  ];
  return {
    event,
    players,
    totals: {
      contributors: players.length,
      participants: 6,
      completions: 16,
      points: 75.83,
      tasks: 4,
      loot_gp: money(321_700_000),
      ehb_hours: 15.6,
    },
  };
}

/** Teams-tab standings rollup (GET /events/{id}/teams). */
export function mockEventTeams(eventId: number): EventTeamsResponse {
  const event = mockEvents().find((e) => e.id === eventId) ?? mockEvents()[0]!;
  const detail = mockEvent(eventId);
  const ranked = [...detail.teams].sort((a, b) => b.score - a.score);
  const itemSets: EventPlayerItem[][] = [
    [
      { name: "Twisted bow", item_id: 20997, quantity: 1, drops: 1 },
      { name: "Dragon claws", item_id: 13652, quantity: 3, drops: 2 },
    ],
    [{ name: "Bandos chestplate", item_id: 11832, quantity: 1, drops: 1 }],
  ];
  const contributors = [
    [
      { player_id: 2001, player_name: "Woox", points: 42.5 },
      { player_id: 1337, player_name: "Zezima", points: 21 },
    ],
    [{ player_id: 2002, player_name: "B0aty", points: 12.33 }],
  ];
  return {
    event,
    teams: ranked.map((t, i) => ({
      id: t.id,
      name: t.name,
      score: t.score,
      rank: i + 1,
      group_id: t.group_id ?? null,
      color: t.color ?? null,
      coins: t.coins ?? 0,
      piece_item_id: t.piece_item_id ?? null,
      member_count: t.member_count,
      tasks_done: [3, 1][i] ?? 0,
      loot_gp: money([312_500_000, 41_200_000][i] ?? 0),
      pot_total: t.pot_total ?? money(0),
      items: itemSets[i] ?? [],
      top_contributors: contributors[i] ?? [],
    })),
    totals: {
      teams: ranked.length,
      players: ranked.reduce((n, t) => n + t.member_count, 0),
      tasks: detail.tasks.length,
      loot_gp: money(353_700_000),
    },
  };
}

/** Bingo EHB participation report (event-manager view). The last row is the
 * case the report exists for: on the roster, never seen at a relevant boss. */
export function mockEventEffortReport(eventId: number): EventEffortReport {
  const event = mockEvents().find((e) => e.id === eventId) ?? mockEvents()[0]!;
  const now = Math.floor(Date.now() / 1000);
  const players = mockEventPlayers(eventId).players.map((p, i) => ({
    ...(p.effort ?? {
      ehb_hours: 0,
      ehb_estimated_hours: 0,
      rates_known: true,
      kills: 0,
      bosses: [],
      boss_count: 0,
      frozen: 0,
    }),
    player_id: p.player_id ?? 0,
    player_name: p.player_name,
    team_id: p.team_id ?? null,
    team_name: p.team_name ?? null,
    last_at: i === 2 ? null : now - 86_400 * (i + 1),
    days_idle: i === 2 ? 5.2 : i + 1,
    never_active: i === 2,
  }));
  return {
    event,
    players,
    totals: {
      participants: players.length,
      active: players.filter((p) => !p.never_active).length,
      ehb_hours: 15.6,
      ehb_estimated_hours: 0.8,
      kills: 630,
    },
    rates_known: true,
  };
}

/** One player's contribution drill-down (Players tab row expand). */
export function mockEventPlayerDetail(eventId: number, playerId: number): EventPlayerDetail {
  const now = Math.floor(Date.now() / 1000);
  const event = mockEvents().find((e) => e.id === eventId) ?? mockEvents()[0]!;
  const roster = mockEventPlayers(eventId).players;
  const p = roster.find((x) => x.player_id === playerId) ?? roster[0]!;
  return {
    event,
    tasks_hidden: false,
    player: {
      player_id: p.player_id ?? playerId,
      player_name: p.player_name,
      team_id: p.team_id,
      team_name: p.team_name,
      team_color: p.team_color,
      role: p.role,
      points: p.points,
      completions: p.completions,
      quantity: p.quantity,
      tasks_contributed: p.tasks_contributed,
      loot_gp: p.loot_gp ?? money(96_500_000),
    },
    items: p.items.length
      ? p.items
      : [{ name: "Twisted bow", item_id: 20997, quantity: 1, drops: 1 }],
    tasks: [
      {
        task_id: 12,
        task_label: "Obtain a Twisted bow",
        task_type: "item_collection",
        completions: 1,
        quantity: 1,
        points: 20,
      },
      {
        task_id: 11,
        task_label: "Vorkath 50 KC",
        task_type: "kc_target",
        completions: 4,
        quantity: 4,
        points: 22.5,
      },
    ],
    activity: [
      {
        id: 900,
        task_id: 12,
        task_label: "Obtain a Twisted bow",
        quantity: 1,
        source_type: "drop",
        matched_target: "Twisted bow",
        created_at: now - 3600,
      },
      {
        id: 899,
        task_id: 11,
        task_label: "Vorkath 50 KC",
        quantity: 1,
        source_type: "kc",
        matched_target: null,
        created_at: now - 5400,
      },
    ],
  };
}

/** Admin-only completion ledger (Task 18 verification queue). */
export function mockEventCompletions(eventId: number, status?: string): EventCompletion[] {
  const now = Math.floor(Date.now() / 1000);
  const all: EventCompletion[] = [
    {
      id: 501,
      event_id: eventId,
      task_id: 12,
      task_label: "Obtain a Twisted bow",
      team_id: 21,
      team_name: "Team Red",
      player_id: 1337,
      player_name: "Zezima",
      status: "pending",
      quantity: 1,
      source_type: "drop",
      submission_guid: "mock-guid-501",
      proof_url: "https://www.droptracker.io/img/itemdb/20997.png",
      created_at: now - 1800,
    },
    {
      id: 502,
      event_id: eventId,
      task_id: 11,
      task_label: "Vorkath 50 KC",
      team_id: 22,
      team_name: "Team Blue",
      player_id: 1338,
      player_name: "Zezima Alt",
      status: "auto",
      quantity: 1,
      source_type: "drop",
      submission_guid: "mock-guid-502",
      created_at: now - 7200,
    },
    {
      id: 503,
      event_id: eventId,
      task_id: 13,
      task_label: "Reach 99 Slayer",
      team_id: 21,
      team_name: "Team Red",
      player_id: null,
      status: "manual",
      quantity: 1,
      source_type: "manual",
      note: "Awarded after screenshot proof in Discord",
      created_at: now - 86400,
    },
  ];
  return status && status !== "all" ? all.filter((c) => c.status === status) : all;
}

/** Curated task presets for the bingo designer picker (Task 20). */
export function mockEventTaskLibrary(
  query?: string,
  type?: string,
  difficulty?: string,
): EventTaskLibraryItem[] {
  const all: EventTaskLibraryItem[] = [
    {
      id: 1,
      name: "Abyssal whip",
      description: "Obtain an Abyssal whip",
      type: "item_collection",
      target: "Abyssal whip",
      target_value: 1,
      default_points: 5,
      difficulty: "air",
      source: "legacy_v1",
      group_id: null,
      visibility: "public",
      config: null,
    },
    {
      id: 2,
      name: "Full Barrows set",
      description: "Collect any complete Barrows set",
      type: "item_collection",
      target: null,
      target_value: null,
      default_points: 25,
      difficulty: "earth",
      source: "legacy_v1",
      group_id: null,
      visibility: "public",
      config: '{"kind":"any_of","items":["Dharok\'s helm","Dharok\'s platebody"]}',
    },
    {
      id: 3,
      name: "Zulrah 50 KC",
      description: "Kill Zulrah 50 times",
      type: "kc_target",
      target: "Zulrah",
      target_value: 50,
      default_points: 15,
      difficulty: "water",
      source: "group",
      group_id: 1,
      visibility: "public",
      config: null,
    },
    {
      id: 4,
      name: "Sub-20 Grotesque Guardians",
      description: "Beat the Guardians in under 20 minutes",
      type: "pb_target",
      target: "Grotesque Guardians",
      target_value: 1200,
      default_points: 30,
      difficulty: "fire",
      source: "group",
      group_id: 1,
      visibility: "private",
      config: null,
    },
    {
      id: 5,
      name: "Twisted bow",
      description: "Obtain a Twisted bow",
      type: "item_collection",
      target: "Twisted bow",
      target_value: 1,
      default_points: 100,
      difficulty: "fire",
      source: "legacy_v1",
      group_id: null,
      visibility: "public",
      config: null,
    },
  ];
  const q = (query ?? "").trim().toLowerCase();
  return all.filter(
    (i) =>
      (!q || i.name.toLowerCase().includes(q) || (i.description ?? "").toLowerCase().includes(q)) &&
      (!type || i.type === type) &&
      (!difficulty || i.difficulty === difficulty),
  );
}

/** Saved event templates for the "start from a template" picker. */
export function mockEventTemplates(query?: string): EventTemplateSummary[] {
  const now = Math.floor(Date.now() / 1000);
  const all: EventTemplateSummary[] = [
    {
      id: 1,
      name: "Classic 5x5 Bingo",
      description: "A balanced 5x5 board for 2-4 teams — the standard clan bingo.",
      source_event_id: 1,
      group_id: null,
      visibility: "public",
      mode: "standard",
      has_bingo: true,
      board_size: 5,
      task_count: 25,
      team_count: 2,
      times_used: 14,
      created_at: now - 30 * 86400,
      updated_at: now - 7 * 86400,
    },
    {
      id: 2,
      name: "Winter Skilling Race",
      description: "XP-target sprint across six skills, no board.",
      source_event_id: 2,
      group_id: 1,
      visibility: "private",
      mode: "standard",
      has_bingo: false,
      board_size: 5,
      task_count: 6,
      team_count: 3,
      times_used: 2,
      created_at: now - 14 * 86400,
      updated_at: now - 14 * 86400,
    },
  ];
  const q = (query ?? "").trim().toLowerCase();
  return all.filter(
    (t) =>
      !q || t.name.toLowerCase().includes(q) || (t.description ?? "").toLowerCase().includes(q),
  );
}

export function mockEventTemplateDetail(id: number): EventTemplateDetail {
  const summary = mockEventTemplates().find((t) => t.id === id) ?? mockEventTemplates()[0]!;
  return {
    ...summary,
    preview: {
      description: summary.description,
      formation_mode: "self_join",
      requires_confirmation: false,
      submission_policy: "all",
      bonus_line_points: 5,
      bonus_blackout_points: 25,
      tasks: [
        {
          type: "item_collection",
          label: "Abyssal whip",
          target: "Abyssal whip",
          target_value: 1,
          points: 5,
        },
        {
          type: "kc_target",
          label: "Zulrah 50 KC",
          target: "Zulrah",
          target_value: 50,
          points: 15,
        },
        {
          type: "pb_target",
          label: "Sub-20 Grotesque Guardians",
          target: "Grotesque Guardians",
          target_value: 1200,
          points: 30,
        },
      ],
      teams: ["Team Red", "Team Blue"],
    },
  };
}

/** Per-event Discord destinations (Task 19). */
export function mockEventDiscord(_eventId: number): EventChannelConfig {
  return {
    guild_id: "444444444444444444",
    guild_name: "Mock Clan Server",
    channels: {
      announcements: "333333333333333333",
      completions: "111111111111111111",
    },
    scheduled_event: {
      id: "777777777777777777",
      status: "synced",
      last_error: null,
    },
    discord_event_policy: "on_activate",
    discord_event_lead: 10,
    pings: {
      event_created: ["888888888888888888"],
    },
    // Mirrors the backend defaults (services/event_notifications.py).
    messages: {
      toggles: {
        event_started: true,
        event_ended: true,
        event_completion: true,
        event_task_progress: true,
        event_line: true,
        event_blackout: true,
        event_lead_change: true,
        event_pending: true,
        event_activation_failed: true,
      },
      task_progress: "off",
      item_details: true,
      leaderboard: { live: true, top_n: 10, show_tasks: true, lootboard: true, board_image: true },
    },
    per_group_discord: false,
    group_id: null,
  };
}

/** Per-team Discord channels & roles (web53a). */
export function mockEventTeamDiscord(
  _eventId: number,
  groupId: number | null,
): EventTeamDiscordConfig {
  return {
    group_id: groupId,
    guild_id: "444444444444444444",
    channels_enabled: true,
    roles_enabled: true,
    voice_enabled: true,
    forum_channel_id: null,
    category_channel_id: null,
    retention: "delete_48h",
    captain_config: true,
    teams: [
      {
        team_id: 1,
        name: "Team Red",
        role_enabled: true,
        channel_enabled: true,
        voice_enabled: true,
        toggles: {},
        pings: {},
        task_progress: "all",
        role_id: "999999999999999901",
        channel_id: "999999999999999902",
        voice_channel_id: "999999999999999903",
        channel_kind: "text",
        sync_status: "synced",
        last_error: null,
      },
      {
        team_id: 2,
        name: "Team Blue",
        role_enabled: true,
        channel_enabled: false,
        voice_enabled: true,
        toggles: { event_board_turn: false },
        pings: { event_completion: false },
        task_progress: "milestones",
        role_id: null,
        channel_id: null,
        voice_channel_id: null,
        channel_kind: null,
        sync_status: "pending",
        last_error: null,
      },
    ],
    default_toggles: {
      event_completion: true,
      event_task_progress: true,
      event_line: true,
      event_blackout: true,
      event_lead_change: true,
      event_board_turn: true,
      event_board_roll_prompt: true,
    },
    default_pings: {
      event_completion: true,
      event_task_progress: false,
      event_line: true,
      event_blackout: true,
      event_lead_change: true,
      event_board_turn: false,
      event_board_roll_prompt: true,
    },
    default_task_progress: "milestones",
  };
}

export function mockEventDiscordGuilds() {
  return {
    guilds: [
      { id: "444444444444444444", name: "Mock Clan Server", icon: null },
      { id: "555555555555555555", name: "Mock Event Server", icon: null },
    ],
    stale: false,
  };
}

export function mockEventDiscordChannels(_guildId: string) {
  return {
    channels: [
      { id: "111111111111111111", name: "drops", position: 0, type: "text" as const },
      { id: "222222222222222222", name: "leaderboard", position: 1, type: "text" as const },
      { id: "333333333333333333", name: "announcements", position: 2, type: "text" as const },
      { id: "666666666666666666", name: "event-hub", position: 3, type: "forum" as const },
      {
        id: "777777777777777777",
        name: "completions",
        position: 3,
        type: "thread" as const,
        parent_id: "666666666666666666",
      },
      { id: "888888888888888888", name: "Event Teams", position: 4, type: "category" as const },
    ],
    stale: false,
  };
}

export function mockLookup(q: string): AdminLookupResponse {
  return {
    results: [
      {
        category: "player",
        id: "1337",
        label: `Zezima (matches "${q}")`,
        detail: "rank #1",
        href: "/players/1337",
      },
      { category: "group", id: "101", label: `Clan 1`, detail: "128 members", href: "/groups/101" },
      { category: "item", id: "20997", label: "Twisted bow", detail: "item #20997" },
      { category: "npc", id: "8061", label: "Vorkath", detail: "npc #8061" },
      { category: "drop", id: "55012", label: "Tumeken's shadow", detail: "by Zezima · 1.1B" },
    ],
  };
}

// --- Support tickets (web21a) ----------------------------------------------

const MOCK_NOW = 1_751_900_000; // stable seed so contract tests are deterministic

function mockTicketSummary(id: number, status: "open" | "closed" = "open"): TicketSummary {
  return {
    ticket_id: id,
    type: id % 2 ? "players" : "support",
    status,
    subject: `My drops stopped tracking after a name change (#${id})`,
    created_by: 42,
    created_by_name: "zezima",
    claimed_by: status === "open" ? null : 1,
    claimed_by_name: status === "open" ? null : "joelhalen",
    closed_by: status === "closed" ? 1 : null,
    closed_by_name: status === "closed" ? "joelhalen" : null,
    message_count: 6,
    date_added: MOCK_NOW - 86_400 * id,
    date_updated: MOCK_NOW - 3_600 * id,
    date_closed: status === "closed" ? MOCK_NOW - 1_800 * id : null,
  };
}

export function mockMyTickets(page = 1): TicketPage {
  return {
    items: [mockTicketSummary(3, "open"), mockTicketSummary(2, "closed")],
    meta: { page, limit: 25, total: 2 },
  };
}

export function mockTicket(ticketId: number): TicketDetail {
  return {
    ...mockTicketSummary(ticketId, "closed"),
    messages: [
      {
        id: 1,
        author_name: "DropTracker",
        author_user_id: null,
        is_staff: true,
        is_bot: true,
        kind: "message",
        content: "Hey! The support team will be with you shortly.",
        attachments: [],
        date_sent: MOCK_NOW - 90_000,
        date_edited: null,
      },
      {
        id: 2,
        author_name: "zezima",
        author_user_id: 42,
        is_staff: false,
        is_bot: false,
        kind: "message",
        content:
          "I changed my RSN yesterday and my drops stopped tracking. <@100000000000000001> can you help?",
        attachments: [
          {
            filename: "screenshot.png",
            url: "/img/tickets/1/screenshot.png",
            content_type: "image/png",
            size: 12345,
          },
        ],
        date_sent: MOCK_NOW - 89_000,
        date_edited: null,
      },
      {
        id: 3,
        author_name: "joelhalen",
        author_user_id: 1,
        is_staff: true,
        is_bot: false,
        kind: "message",
        content: "On it <@100000000000000002> — your accounts are linked again. Give it a minute!",
        attachments: [],
        date_sent: MOCK_NOW - 80_000,
        date_edited: null,
      },
      {
        id: 4,
        author_name: "DropTracker",
        author_user_id: null,
        is_staff: true,
        is_bot: true,
        kind: "system",
        content: "Ticket closed by joelhalen",
        attachments: [],
        date_sent: MOCK_NOW - 79_000,
        date_edited: null,
      },
    ],
    mentions: { "100000000000000001": "joelhalen", "100000000000000002": "zezima" },
  };
}

export function mockSuggestionSummary(
  id: number,
  status: SuggestionSummary["status"] = "posted",
): SuggestionSummary {
  const bug = id % 2 === 0;
  return {
    id,
    type: bug ? "bug" : "suggestion",
    title: bug ? "Lootboard skips seasonal drops" : "Add a dark theme for lootboards",
    status,
    origin: id % 3 === 0 ? "discord" : "web",
    is_open: true,
    author_name: id % 3 === 0 ? "zezima" : "joelhalen",
    author_user_id: id % 3 === 0 ? null : 1,
    excerpt: bug
      ? "My seasonal drops stopped showing on the lootboard. Step 1 Step 2"
      : "A darker board theme would fit the site better at night.",
    message_count: id % 3,
    discord_thread_url: status === "posted" ? `https://discord.com/channels/1/${1000 + id}` : null,
    created_at: MOCK_NOW - 86_400 * id,
    last_activity_at: MOCK_NOW - 3_600 * id,
  };
}

export function mockSuggestions(page = 1): SuggestionPage {
  return {
    items: [
      mockSuggestionSummary(3, "pending"),
      mockSuggestionSummary(2),
      mockSuggestionSummary(1),
    ],
    meta: { page, limit: 25, total: 3 },
  };
}

export function mockSuggestionDetail(id: number): SuggestionDetail {
  return {
    ...mockSuggestionSummary(id),
    body_md:
      "**What happened**\n\nMy seasonal drops stopped showing on the lootboard.\n\n- Step 1\n- Step 2",
    messages: [
      {
        id: 1,
        author_name: "zezima",
        author_user_id: null,
        source: "discord",
        content: "Seeing the same thing since Tuesday.",
        created_at: MOCK_NOW - 7_200,
        edited_at: null,
      },
      {
        id: 2,
        author_name: "joelhalen",
        author_user_id: 1,
        source: "web",
        content: "Thanks <@100000000000000002> — reproduced, fix incoming.",
        created_at: MOCK_NOW - 3_600,
        edited_at: null,
      },
    ],
    mentions: { "100000000000000002": "zezima" },
  };
}

export function mockAdminTickets(page = 1): AdminTicketPage {
  return {
    ...mockMyTickets(page),
    stats: {
      open: 3,
      unclaimed: 2,
      closed: 311,
      total: 314,
      open_by_type: { players: 2, support: 1 },
    },
  };
}

/** One transfer with a staff reply already on it, so the versions list has
 *  something to render in mock mode (the whole point of the feature). */
export function mockFileTransfers(page = 1): FileTransferPage {
  return {
    items: [
      {
        id: 41,
        title: "loot-export.csv",
        note: "Here's the export you asked for.",
        owner_user_id: 1337,
        owner_name: "zezima",
        latest_version: 2,
        created_at: MOCK_NOW - 86_400,
        updated_at: MOCK_NOW - 3_600,
        expires_at: MOCK_NOW + 29 * 86_400,
        versions: [
          {
            id: 91,
            version: 1,
            filename: "loot-export.csv",
            content_type: "text/plain",
            size_bytes: 244_129,
            uploaded_by: 1337,
            uploaded_by_name: "zezima",
            uploaded_by_role: "user",
            can_preview: true,
            created_at: MOCK_NOW - 86_400,
          },
          {
            id: 92,
            version: 2,
            filename: "loot-export-fixed.csv",
            content_type: "text/plain",
            size_bytes: 251_004,
            uploaded_by: 1,
            uploaded_by_name: "joelhalen",
            uploaded_by_role: "staff",
            can_preview: true,
            created_at: MOCK_NOW - 3_600,
          },
        ],
      },
    ],
    meta: { page, limit: 25, total: 1 },
    max_bytes: 25 * 1024 * 1024,
    retention_days: 30,
  };
}

// --- Plugin test builds (/bug-testing, /admin/testers) ----------------------

const MOCK_PLUGIN_REPO = "https://github.com/joelhalen/droptracker-plugin";

/** Everything the mock build carries since the Plugin Hub release, newest
 *  first. The first entry is what is new in the current build itself. */
const MOCK_TESTER_CHANGES: TesterBuildChange[] = [
  {
    commit: "2cd73bee12d03228b65e76543e2a82f187720d28",
    short: "2cd73be",
    version: "6.0.19",
    title: "Clan chat sync works without the API",
    points: [
      "Clan chat messages are sent even when the DropTracker API setting is off.",
      "Fixed a short freeze when the Events panel refreshed behind a pop-up.",
    ],
    date: MOCK_NOW - 3 * 3_600,
    pr: 59,
  },
  {
    commit: "8e41a0c7da9c273f7337f71d85c1b04ac0aefe99",
    short: "8e41a0c",
    version: "6.0.18",
    title: "Smaller screenshots and a clan chat sync switch",
    points: [
      "New setting to cap screenshot size before upload.",
      "Clan chat sync can be turned off per account.",
    ],
    date: MOCK_NOW - 2 * 86_400,
    pr: 58,
  },
  {
    commit: "c3f9d27c116a5d620b179b31328dc9d6b844d1e5",
    short: "c3f9d27",
    version: "6.0.16",
    title: "Plugin settings can be shared with staff",
    points: ["Support can see which settings are on when you open a ticket."],
    date: MOCK_NOW - 6 * 86_400,
    pr: null,
  },
  {
    commit: "d3be224e648936aa923f63c483a69429dd5a9f1c",
    short: "d3be224",
    version: "6.0.14",
    title: "New event pop-up styles",
    points: [
      "Showcase and Banner pop-ups with richer cards.",
      "Chat colours follow a transparent chatbox.",
    ],
    date: MOCK_NOW - 9 * 86_400,
    pr: 57,
  },
];

function mockTesterBuild(): TesterBuild {
  return {
    build_id: "6.0.19-2cd73be-rl1.13.1",
    version: "6.0.19",
    commit: "2cd73bee12d03228b65e76543e2a82f187720d28",
    short: "2cd73be",
    ref: "master",
    runelite_version: "1.13.1",
    built_at: MOCK_NOW - 2 * 3_600,
    size_bytes: 28_563_998,
    sha256: "35b46c05b7026e0f3ba800ce767c3888d3fe06ddca6f0516d1bc5173d93589a7",
    reason: "plugin",
    repo_url: MOCK_PLUGIN_REPO,
    release: {
      commit: "577fa890b62cfde1f008adf60f79d7c80ffbf8bf",
      short: "577fa89",
      version: "6.0.12",
      is_ancestor: true,
    },
    changes: MOCK_TESTER_CHANGES.slice(0, 1),
    since_release: MOCK_TESTER_CHANGES,
  };
}

/** The builds before the current one. One of each shape the page words
 *  differently: a RuneLite rebuild with no plugin changes, and a plugin build. */
function mockEarlierTesterBuilds(): TesterBuild[] {
  const base = mockTesterBuild();
  return [
    {
      ...base,
      build_id: "6.0.18-8e41a0c-rl1.13.1",
      version: "6.0.18",
      commit: "8e41a0c7da9c273f7337f71d85c1b04ac0aefe99",
      short: "8e41a0c",
      built_at: MOCK_NOW - 86_400,
      size_bytes: 28_551_204,
      sha256: null,
      reason: "runelite",
      changes: [],
      since_release: [],
    },
    {
      ...base,
      build_id: "6.0.18-8e41a0c-rl1.13.0",
      version: "6.0.18",
      commit: "8e41a0c7da9c273f7337f71d85c1b04ac0aefe99",
      short: "8e41a0c",
      runelite_version: "1.13.0",
      built_at: MOCK_NOW - 2 * 86_400 + 900,
      size_bytes: 28_490_776,
      sha256: null,
      reason: "plugin",
      changes: MOCK_TESTER_CHANGES.slice(1, 2),
      since_release: [],
    },
  ];
}

/** GET /tester-builds, as a tester who has an older build but not this one. */
export function mockTesterBuilds(): TesterBuilds {
  return {
    current: mockTesterBuild(),
    recent: mockEarlierTesterBuilds(),
    my_downloads: [
      {
        build_id: "6.0.18-8e41a0c-rl1.13.0",
        version: "6.0.18",
        downloaded_at: MOCK_NOW - 2 * 86_400 + 5_400,
      },
    ],
    has_current: false,
    is_staff: false,
  };
}

/** GET /admin/tester-builds. The three testers cover the rows staff need to
 *  tell apart: up to date, downloaded an older build, and never downloaded. */
export function mockAdminTesterBuilds(): AdminTesterBuilds {
  return {
    status: {
      state: "ok",
      checked_at: MOCK_NOW - 600,
      ref: "master",
      head_commit: "2cd73bee12d03228b65e76543e2a82f187720d28",
      runelite_version: "1.13.1",
      error: null,
      current_build_id: "6.0.19-2cd73be-rl1.13.1",
    },
    current: mockTesterBuild(),
    release_version: "6.0.12",
    builds: [
      {
        build_id: "6.0.19-2cd73be-rl1.13.1",
        version: "6.0.19",
        runelite_version: "1.13.1",
        built_at: MOCK_NOW - 2 * 3_600,
        reason: "plugin",
        downloads: 1,
        testers: 1,
      },
      {
        build_id: "6.0.18-8e41a0c-rl1.13.1",
        version: "6.0.18",
        runelite_version: "1.13.1",
        built_at: MOCK_NOW - 86_400,
        reason: "runelite",
        downloads: 2,
        testers: 2,
      },
      {
        build_id: "6.0.18-8e41a0c-rl1.13.0",
        version: "6.0.18",
        runelite_version: "1.13.0",
        built_at: MOCK_NOW - 2 * 86_400 + 900,
        reason: "plugin",
        downloads: 2,
        testers: 2,
      },
    ],
    testers: [
      {
        user_id: 1337,
        discord_id: "148293847561234567",
        username: "zezima",
        players: [
          { player_id: 1, name: "Zezima" },
          { player_id: 2, name: "Zezima Iron" },
        ],
        download_count: 3,
        last_download: {
          build_id: "6.0.19-2cd73be-rl1.13.1",
          version: "6.0.19",
          downloaded_at: MOCK_NOW - 3_600,
        },
        has_current: true,
        seen: {
          version: "6.0.19",
          first_seen: MOCK_NOW - 3_000,
          last_seen: MOCK_NOW - 300,
          prerelease: true,
          player_name: "Zezima",
        },
        tested_versions: ["6.0.19", "6.0.18", "6.0.16"],
      },
      {
        user_id: 2048,
        discord_id: "203948571029384756",
        username: "woox",
        players: [{ player_id: 3, name: "Woox" }],
        download_count: 2,
        last_download: {
          build_id: "6.0.18-8e41a0c-rl1.13.1",
          version: "6.0.18",
          downloaded_at: MOCK_NOW - 80_000,
        },
        has_current: false,
        seen: {
          version: "6.0.18",
          first_seen: MOCK_NOW - 79_000,
          last_seen: MOCK_NOW - 7_200,
          prerelease: true,
          player_name: "Woox",
        },
        tested_versions: ["6.0.18"],
      },
      {
        user_id: 4096,
        discord_id: null,
        username: "b0aty",
        players: [],
        download_count: 0,
        last_download: null,
        has_current: false,
        seen: {
          version: "6.0.12",
          first_seen: MOCK_NOW - 20 * 86_400,
          last_seen: MOCK_NOW - 86_400,
          prerelease: false,
          player_name: null,
        },
        tested_versions: [],
      },
    ],
    recent_downloads: [
      {
        user_id: 1337,
        username: "zezima",
        build_id: "6.0.19-2cd73be-rl1.13.1",
        version: "6.0.19",
        downloaded_at: MOCK_NOW - 3_600,
      },
      {
        user_id: 2048,
        username: "woox",
        build_id: "6.0.18-8e41a0c-rl1.13.1",
        version: "6.0.18",
        downloaded_at: MOCK_NOW - 80_000,
      },
      {
        user_id: 1337,
        username: "zezima",
        build_id: "6.0.18-8e41a0c-rl1.13.1",
        version: "6.0.18",
        downloaded_at: MOCK_NOW - 82_000,
      },
    ],
  };
}

export function mockManualSubmissions(): ManualSubmissionQueue {
  const now = Math.floor(Date.now() / 1000);
  return {
    pending: [
      {
        drop_id: 900001,
        status: "pending",
        player_id: 1337,
        player_name: "Zezima",
        item_id: 20997,
        item_name: "Twisted bow",
        npc_name: "Chambers of Xeric",
        quantity: 1,
        value: money(1_100_000_000),
        image_url: "https://www.droptracker.io/img/itemdb/20997.png",
        submitted_ts: now - 1800,
        reviewed_ts: null,
        reason: "policy:confirm",
      },
    ],
    recent: [
      {
        drop_id: 900000,
        status: "approved",
        player_id: 1338,
        player_name: "Woox",
        item_id: 22486,
        item_name: "Scythe of vitur",
        npc_name: "Theatre of Blood",
        quantity: 1,
        value: money(780_000_000),
        image_url: null,
        submitted_ts: now - 90_000,
        reviewed_ts: now - 86_000,
        reason: "policy:confirm",
      },
    ],
    pending_entries: [
      {
        kind: "notification",
        notification_id: 3270001,
        type: "pet",
        player_id: 1337,
        player_name: "Zezima",
        summary: "a pet: Yami",
        image_url: null,
        created_at: new Date((now - 600) * 1000).toISOString(),
      },
    ],
    pending_count: 1,
  };
}

/* -------------------------------------------------------------------------- */
/* Chat (web96a)                                                              */
/* -------------------------------------------------------------------------- */

/** Thread 1: a clan-vs-clan negotiation — the viewer is an admin of Clan 1
 *  (the challenged side), which is the case the invitation page renders.
 *  Threads 2 and 3 are the web102a kinds (staff DM, group notice) so the
 *  support widget renders every inbox row shape under USE_MOCK_API. */
export const mockChatThreads: ChatThread[] = [
  {
    id: 1,
    kind: "event_invite",
    subject_type: "event_group",
    subject_id: 55,
    title: "Iron Wolves vs Clan 1",
    status: "open",
    created_at: MOCK_NOW - 7_200,
    last_message_at: MOCK_NOW - 600,
    unread: 1,
    participants: [
      { party_type: "group", party_id: 10, role: "owner", name: "Iron Wolves" },
      { party_type: "group", party_id: 101, role: "member", name: "Clan 1" },
    ],
    my_parties: [{ party_type: "group", party_id: 101, name: "Clan 1" }],
    can_post: true,
    is_moderator: false,
    last_read_message_id: 2,
  },
  {
    id: 2,
    kind: "staff_dm",
    subject_type: "user",
    subject_id: 1337,
    title: null,
    status: "open",
    created_at: MOCK_NOW - 86_400,
    last_message_at: MOCK_NOW - 1_800,
    unread: 2,
    participants: [{ party_type: "user", party_id: 1337, role: "member", name: "zezima" }],
    my_parties: [{ party_type: "user", party_id: 1337, name: "zezima" }],
    can_post: true,
    is_moderator: false,
    last_read_message_id: 10,
  },
  {
    id: 3,
    kind: "group_notice",
    subject_type: "group_notice",
    subject_id: 1,
    title: "Notification channel unreachable",
    status: "open",
    created_at: MOCK_NOW - 43_200,
    last_message_at: MOCK_NOW - 7_000,
    unread: 0,
    participants: [{ party_type: "group", party_id: 101, role: "member", name: "Clan 1" }],
    my_parties: [{ party_type: "group", party_id: 101, name: "Clan 1" }],
    can_post: true,
    is_moderator: false,
    last_read_message_id: 21,
  },
  /* Thread 4: a clan-vs-clan negotiation between two OTHER clans — the shape
   * the staff clan-chats console lists. Membership fields are deliberately
   * empty/false because `GET /staff/chats` doesn't resolve the viewer's
   * membership; fetching the thread by id seats a staffer properly, which is
   * exactly what a row click does. Mocking the honest list shape keeps the
   * "don't gate the composer off list rows" trap visible in mock mode. */
  {
    id: 4,
    kind: "event_invite",
    subject_type: "event_group",
    subject_id: 56,
    title: "Iron Wolves vs Sunset Syndicate",
    status: "open",
    created_at: MOCK_NOW - 21_600,
    last_message_at: MOCK_NOW - 5_400,
    unread: 0,
    participants: [
      { party_type: "group", party_id: 10, role: "owner", name: "Iron Wolves" },
      { party_type: "group", party_id: 202, role: "member", name: "Sunset Syndicate" },
    ],
    my_parties: [],
    can_post: false,
    is_moderator: false,
  },
];

/** A timeline that exercises every renderer: a system entry, a message from
 *  each side, and a tombstoned row. */
export const mockChatMessages: ChatMessage[] = [
  {
    id: 1,
    thread_id: 1,
    kind: "system",
    author_user_id: 501,
    author_name: "wolfleader",
    party_type: "group",
    party_id: 10,
    created_at: MOCK_NOW - 7_200,
    deleted: false,
    body: null,
    attachments: [],
    system_code: "invite_sent",
    system_data: {
      event_id: 7,
      event_name: "Autumn Clash",
      host_group_name: "Iron Wolves",
      invited_group_name: "Clan 1",
    },
  },
  {
    id: 2,
    thread_id: 1,
    kind: "message",
    author_user_id: 501,
    author_name: "wolfleader",
    party_type: "group",
    party_id: 10,
    created_at: MOCK_NOW - 7_100,
    deleted: false,
    body: "Hey! Up for a week-long clash starting the 1st? We're thinking 2 teams a side.",
    attachments: [],
    system_code: null,
    system_data: null,
  },
  {
    id: 3,
    thread_id: 1,
    kind: "message",
    author_user_id: 1337,
    author_name: "zezima",
    party_type: "group",
    party_id: 101,
    created_at: MOCK_NOW - 3_600,
    deleted: false,
    body: "Interested. Can we push the start to the 3rd? Half our roster is away that weekend.",
    attachments: [],
    system_code: null,
    system_data: null,
  },
  {
    id: 4,
    thread_id: 1,
    kind: "message",
    author_user_id: 501,
    author_name: "wolfleader",
    party_type: "group",
    party_id: 10,
    created_at: MOCK_NOW - 1_200,
    deleted: true,
    body: null,
    attachments: [],
    system_code: null,
    system_data: null,
  },
  {
    id: 5,
    thread_id: 1,
    kind: "message",
    author_user_id: 501,
    author_name: "wolfleader",
    party_type: "group",
    party_id: 10,
    created_at: MOCK_NOW - 600,
    deleted: false,
    body: "The 3rd works. Here's the task list we had in mind:",
    attachments: [
      {
        key: "dt_uploads/mock-tasklist.png",
        url: "https://www.droptracker.io/img/itemdb/20997.png",
      },
    ],
    system_code: null,
    system_data: null,
  },
  // Thread 2 (staff_dm): opener system entry + a staff message.
  {
    id: 10,
    thread_id: 2,
    kind: "system",
    author_user_id: 1,
    author_name: "joelhalen",
    party_type: null,
    party_id: null,
    created_at: MOCK_NOW - 86_400,
    deleted: false,
    body: null,
    attachments: [],
    system_code: "staff_dm_opened",
    system_data: null,
  },
  {
    id: 11,
    thread_id: 2,
    kind: "message",
    author_user_id: 1,
    author_name: "joelhalen",
    party_type: "user",
    party_id: 1,
    created_at: MOCK_NOW - 1_800,
    deleted: false,
    body: "Hey! Quick question about your account — got a minute?",
    attachments: [],
    system_code: null,
    system_data: null,
  },
  {
    // The bot couldn't DM them, so the site is the only channel left. Authorless
    // by design (the backend posts it with no actor and no system_data), which
    // is also why it counts as unread for everyone on the thread.
    id: 12,
    thread_id: 2,
    kind: "system",
    author_user_id: null,
    author_name: null,
    party_type: null,
    party_id: null,
    created_at: MOCK_NOW - 1_790,
    deleted: false,
    body: null,
    attachments: [],
    system_code: "dm_bounced",
    system_data: null,
  },
  // Thread 3 (group_notice): the raised notice + a group admin's reply.
  {
    id: 20,
    thread_id: 3,
    kind: "system",
    author_user_id: null,
    author_name: null,
    party_type: null,
    party_id: null,
    created_at: MOCK_NOW - 43_200,
    deleted: false,
    body: null,
    attachments: [],
    system_code: "notice_raised",
    system_data: {
      title: "Notification channel unreachable",
      body: "The bot can no longer post in your configured notification channel.",
      code: "notify_channel_forbidden",
      severity: "major",
    },
  },
  {
    id: 21,
    thread_id: 3,
    kind: "message",
    author_user_id: 1337,
    author_name: "zezima",
    party_type: "group",
    party_id: 101,
    created_at: MOCK_NOW - 7_000,
    deleted: false,
    body: "Thanks for the heads up — checking the channel permissions now.",
    attachments: [],
    system_code: null,
    system_data: null,
  },
];

/** Thread delivery (web103a).
 *
 *  Deliberately shows every state the panel has to render: a delivered DM, a
 *  bounced one, somebody reached on the site who was never DM-able
 *  (MANAGE_GUILD-only), and — on the clan-vs-clan thread — a redacted party
 *  the viewer may see counts for but not names. */
export function mockChatDelivery(threadId: number): ChatDelivery {
  if (threadId === 1 || threadId === 4) {
    return {
      thread_id: threadId,
      kind: "event_invite",
      dm_expected: true,
      parties: [
        {
          party_type: "group",
          party_id: 10,
          name: "Iron Wolves",
          role: "owner",
          visible: false,
          dm_target: false,
          counts: { reached: 3, sent: 0, failed: 0, pending: 0, missed: 0 },
          recipients: [],
          hidden: 0,
        },
        {
          party_type: "group",
          party_id: 101,
          name: "Clan 1",
          role: "member",
          visible: true,
          dm_target: true,
          counts: { reached: 3, sent: 1, failed: 1, pending: 0, missed: 1 },
          recipients: [
            {
              user_id: 1337,
              name: "zezima",
              discord_id: "100000000000000001",
              role: "owner",
              delivery: "sent",
              at: MOCK_NOW - 7_100,
              error: null,
              attempts: 1,
            },
            {
              user_id: 1338,
              name: "durial321",
              discord_id: "100000000000000002",
              role: "admin",
              delivery: "failed",
              at: MOCK_NOW - 7_100,
              error: "Cannot send messages to this user",
              attempts: 2,
            },
            {
              user_id: 1339,
              name: "cursed you",
              discord_id: null,
              role: "event_manager",
              delivery: "none",
              at: null,
              error: null,
              attempts: 0,
            },
          ],
          hidden: 0,
        },
      ],
      others: [],
      others_count: 0,
      counts: { reached: 6, sent: 1, failed: 1, pending: 0, missed: 1 },
    };
  }
  if (threadId === 3) {
    return {
      thread_id: 3,
      kind: "group_notice",
      dm_expected: true,
      parties: [
        {
          party_type: "group",
          party_id: 101,
          name: "Clan 1",
          role: "member",
          visible: true,
          dm_target: true,
          counts: { reached: 2, sent: 2, failed: 0, pending: 0, missed: 0 },
          recipients: [
            {
              user_id: 1337,
              name: "zezima",
              discord_id: "100000000000000001",
              role: "owner",
              delivery: "sent",
              at: MOCK_NOW - 43_100,
              error: null,
              attempts: 1,
            },
            {
              user_id: 1338,
              name: "durial321",
              discord_id: "100000000000000002",
              role: "admin",
              delivery: "sent",
              at: MOCK_NOW - 43_100,
              error: null,
              attempts: 1,
            },
          ],
          hidden: 0,
        },
      ],
      others: [],
      others_count: 0,
      counts: { reached: 2, sent: 2, failed: 0, pending: 0, missed: 0 },
    };
  }
  // staff_dm and anything else: no fan-out contract at all.
  return {
    thread_id: threadId,
    kind: "staff_dm",
    dm_expected: false,
    parties: [
      {
        party_type: "user",
        party_id: 1337,
        name: "zezima",
        role: "member",
        visible: true,
        dm_target: true,
        counts: { reached: 1, sent: 1, failed: 0, pending: 0, missed: 0 },
        recipients: [
          {
            user_id: 1337,
            name: "zezima",
            discord_id: "100000000000000001",
            role: "member",
            delivery: "sent",
            at: MOCK_NOW - 1_800,
            error: null,
            attempts: 1,
          },
        ],
        hidden: 0,
      },
    ],
    others: [],
    others_count: 0,
    counts: { reached: 1, sent: 1, failed: 0, pending: 0, missed: 0 },
  };
}

/* -------------------------------------------------------------------------- */
/* Support widget (web102a)                                                   */
/* -------------------------------------------------------------------------- */

/** One inbox item of every shape — an event-invite thread, a staff DM, a
 *  group-notice thread, a ticket and a suggestion — with a mix of unread
 *  counts so the badge math and row pills are all exercised in mock mode. */
export function mockInbox(): Inbox {
  return {
    items: [
      {
        kind: "chat",
        thread: mockChatThreads[1]!,
        preview: "Hey! Quick question about your account — got a minute?",
      },
      {
        kind: "ticket",
        ticket: mockTicketSummary(3, "open"),
        unread: 1,
        preview: "On it — your accounts are linked again. Give it a minute!",
      },
      {
        kind: "chat",
        thread: mockChatThreads[2]!,
        preview: "Thanks for the heads up — checking the channel permissions now.",
        notice: {
          code: "notify_channel_forbidden",
          severity: "major",
          status: "open",
          group_id: 101,
          group_name: "Clan 1",
        },
      },
      {
        kind: "chat",
        thread: mockChatThreads[0]!,
        preview: "The 3rd works. Here's the task list we had in mind:",
      },
      { kind: "suggestion", suggestion: mockSuggestionSummary(3, "pending"), unread: 0 },
    ],
    total_unread: 4, // staff DM 2 + ticket 1 + event invite 1
    open_ticket_id: 3,
  };
}

/** POST /me/tickets fallback: the just-created ticket, `pending` until the bot
 *  provisions its Discord channel — exactly the contract shape. */
export function mockCreatedTicket(input: TicketCreate): TicketDetail {
  return {
    ...mockTicketSummary(901, "open"),
    type: input.type,
    status: "pending",
    subject: input.body.slice(0, 255),
    claimed_by: null,
    claimed_by_name: null,
    message_count: 1,
    date_added: MOCK_NOW,
    date_updated: MOCK_NOW,
    messages: [
      {
        id: 1,
        author_name: "zezima",
        author_user_id: 42,
        is_staff: false,
        is_bot: false,
        kind: "message",
        content: input.body,
        attachments: [],
        date_sent: MOCK_NOW,
        date_edited: null,
      },
    ],
    mentions: {},
  };
}

/** POST /tickets/{id}/messages fallback. Wall-clock id so repeated mock
 *  replies don't collide in an id-keyed list. Posted attachment KEYS come back
 *  resolved — filename, URL, type, size — exactly as the backend re-derives
 *  them, so the transcript renders the same in mock mode as in production. */
export function mockTicketReply(input: TicketReplyCreate): TicketMessage {
  const now = Math.floor(Date.now() / 1000);
  return {
    id: now,
    author_name: "zezima",
    author_user_id: 42,
    is_staff: false,
    is_bot: false,
    kind: "message",
    content: input.content,
    attachments: (input.attachments ?? []).map((att) => ({
      filename: att.key.split("/").pop() || att.key,
      url: `https://www.droptracker.io/img/${att.key}`,
      content_type: "image/png",
      size: 51_200,
    })),
    date_sent: now,
    date_edited: null,
  };
}

/** GET /staff/users/search fallback — the backend returns empty below two
 *  characters, and so does the mock so the UI's hint states are exercised. */
export function mockStaffUserHits(q: string): StaffUserSearch {
  if (q.trim().length < 2) return { items: [] };
  return {
    items: [
      { user_id: 42, discord_id: "100000000000000002", display_name: "zezima", avatar_url: null },
      { user_id: 7, discord_id: "100000000000000003", display_name: "Woox", avatar_url: null },
      { user_id: 9, discord_id: "100000000000000004", display_name: null, avatar_url: null },
    ],
  };
}

/**
 * GET /staff/chats?kind= fallback: every mock thread of that kind, in the
 * shape the real list endpoint returns — membership fields blanked, because
 * it doesn't resolve the viewer's seat. `event_invite` is the clan-chats
 * console (two threads, one of which the mock user isn't a party to).
 */
export function mockStaffChats(kind: StaffChatKind = "staff_dm"): StaffChatsPage {
  const items: ChatThread[] = mockChatThreads
    .filter((thread) => thread.kind === kind)
    .map((thread) => ({ ...thread, my_parties: [], can_post: false, is_moderator: false }));
  return { items, meta: { page: 1, limit: 25, total: items.length } };
}

/** POST /me/inbox/read-all fallback: everything the mock inbox knows about. */
export function mockInboxReadAll(): InboxReadAll {
  return { marked: mockInbox().items.length, total_unread: 0 };
}

/** GET /admin/group-notices fallback: one open notice (backed by mock chat
 *  thread 3) and one resolved, so both filter tabs render. */
export function mockGroupNotices(): GroupNoticePage {
  return {
    items: [
      {
        id: 1,
        group_id: 101,
        group_name: "Clan 1",
        code: "notify_channel_forbidden",
        severity: "major",
        title: "Notification channel unreachable",
        notice_status: "open",
        thread_id: 3,
        first_raised_at: MOCK_NOW - 43_200,
        last_raised_at: MOCK_NOW - 10_800,
        raise_count: 3,
        resolved_at: null,
        data: { channel_id: "111111111111111111" },
        unread: 1,
        latest_reply: "Thanks for the heads up — checking the channel permissions now.",
        last_message_at: MOCK_NOW - 7_000,
      },
      {
        id: 2,
        group_id: 10,
        group_name: "Iron Wolves",
        code: "event_alert_no_channel",
        severity: "info",
        title: "Event alerts had nowhere to go",
        notice_status: "resolved",
        thread_id: null,
        first_raised_at: MOCK_NOW - 172_800,
        last_raised_at: MOCK_NOW - 172_800,
        raise_count: 1,
        resolved_at: MOCK_NOW - 86_400,
        data: null,
        unread: 0,
        latest_reply: null,
        last_message_at: null,
      },
    ],
    meta: { page: 1, limit: 25, total: 2 },
    stats: { open: 1 },
  };
}

/** PATCH /admin/group-notices/{id} fallback: the open mock notice, resolved. */
export function mockResolvedGroupNotice(id: number): GroupNotice {
  const open = mockGroupNotices().items[0]!;
  return { ...open, id, notice_status: "resolved", resolved_at: MOCK_NOW };
}

/** The roster behind the mock thread: the challenger and the mock user's own
 *  clan, so the invitation page renders end to end under USE_MOCK_API. */
export function mockEventParticipants(): EventParticipant[] {
  return [
    {
      group_id: 10,
      group_name: "Iron Wolves",
      role: "host",
      status: "accepted",
      invited_at: MOCK_NOW - 7_200,
      responded_at: MOCK_NOW - 7_200,
      thread_id: null,
      unread: 0,
    },
    {
      group_id: 101,
      group_name: "Clan 1",
      role: "opponent",
      status: "invited",
      invited_at: MOCK_NOW - 7_200,
      responded_at: null,
      thread_id: 1,
      unread: 1,
    },
  ];
}

/* ── SOTW/BOTW competition mocks (web105a) ─────────────────────────────────── */

/** The mock team race (a sotw run in teams, averaged per member). */
export const MOCK_TEAM_RACE_ID = 7;

const MOCK_TEAM_RACE_TEAMS = [
  {
    team_id: 71, name: "Rune Rocks", color: "#4fb3ff", rank: 1, members: 4, active: 4,
    gained: 2_840_000, bonus_points: 50, points: 334, total: 2_840_000, average: 710_000,
    score: 710_000, score_text: "710K XP per member",
    top_player: { player_id: 1337, player_name: "Zezima", value: 1_210_000 },
  },
  {
    team_id: 72, name: "Gem Grinders", color: "#b86bff", rank: 2, members: 6, active: 5,
    gained: 3_310_000, bonus_points: 0, points: 331, total: 3_310_000, average: 551_666.67,
    score: 551_666.67, score_text: "551.7K XP per member",
    top_player: { player_id: 1338, player_name: "B0aty", value: 980_000 },
  },
  {
    team_id: 73, name: "Pickaxe Posse", color: null, rank: 3, members: 3, active: 2,
    gained: 640_000, bonus_points: 0, points: 64, total: 640_000, average: 213_333.33,
    score: 213_333.33, score_text: "213.3K XP per member",
    top_player: { player_id: 1340, player_name: "Framed", value: 420_000 },
  },
];

/** The competition block on the mock competition events' detail payloads —
 * the botw (event 6, individual, WOM-linked) or the team race (event 7). */
export function mockEventCompetitionBlock(eventId = 6): EventCompetition {
  if (eventId === MOCK_TEAM_RACE_ID) {
    return {
      metric: { kind: "skill", skill: "mining", display: "Mining" },
      ranking: { mode: "gained" },
      bonus_rules: [
        { id: 1, type: "pet", points: 50, max_awards: 1, label: "New pet: Rock golem", pets: ["Rock golem"] },
      ],
      source_mode: "hosted",
      wom: null,
      format: "teams",
      team_scoring: "average",
      configured: true,
    };
  }
  return {
    metric: {
      kind: "boss",
      npcs: ["Zulrah"],
      npc_ids: { Zulrah: 2042 },
      display: "Zulrah",
    },
    ranking: { mode: "gained" },
    bonus_rules: [
      { id: 1, type: "pet", points: 100, max_awards: 1, label: "New pet: Pet Snakeling", pets: ["Pet snakeling"] },
      { id: 2, type: "time_under", points: 5, max_awards: 3, label: "Zulrah kill under 1:00", npc: "Zulrah", threshold_ms: 60_000 },
    ],
    source_mode: "linked",
    wom: {
      competition_id: 90210,
      url: "https://wiseoldman.net/competitions/90210",
      title: "Zulrah Blitz",
      starts_at: Math.floor(Date.now() / 1000) - 2 * DAY,
      ends_at: Math.floor(Date.now() / 1000) + 5 * DAY,
      synced_at: Math.floor(Date.now() / 1000) - 120,
      sync_error: null,
    },
    participation: "signup",
    format: "individual",
    team_scoring: "total",
    configured: true,
  };
}

/** GET /events/{id}/competition — a live botw leaderboard with a WOM-only
 * greyed row and bonus detail on the leaders; event 7 is a team race. */
export function mockEventCompetition(eventId: number): EventCompetitionBoard {
  const now = Math.floor(Date.now() / 1000);
  if (eventId === MOCK_TEAM_RACE_ID) {
    return {
      event_id: eventId,
      kind: "sotw",
      status: "active",
      competition: mockEventCompetitionBlock(eventId),
      totals: { participants: 5, gained: 6_790_000, bonus_points: 50 },
      standings: [
        { rank: 1, player_id: 1337, player_name: "Zezima", registered: true, gained: 1_210_000,
          bonus_points: 50, points: 171, team_id: 71, team_name: "Rune Rocks",
          bonus: { "1": { type: "pet", count: 1, awarded: 1, points: 50 } } },
        { rank: 2, player_id: 1338, player_name: "B0aty", registered: true, gained: 980_000,
          bonus_points: 0, points: 98, team_id: 72, team_name: "Gem Grinders", bonus: {} },
        { rank: 3, player_id: 1341, player_name: "Lynx Titan", registered: true, gained: 910_000,
          bonus_points: 0, points: 91, team_id: 71, team_name: "Rune Rocks", bonus: {} },
        { rank: 4, player_id: 1340, player_name: "Framed", registered: true, gained: 420_000,
          bonus_points: 0, points: 42, team_id: 73, team_name: "Pickaxe Posse", bonus: {} },
        { rank: 5, player_id: null, wom_player_id: 777002, player_name: "Placeholder Pete",
          registered: false, gained: 120_000, bonus_points: 0, points: 12, team_id: 72,
          team_name: "Gem Grinders", bonus: {} },
      ],
      teams: MOCK_TEAM_RACE_TEAMS,
      finalized: false,
      updated_at: now,
    };
  }
  return {
    event_id: eventId,
    kind: "botw",
    status: "active",
    competition: mockEventCompetitionBlock(),
    totals: { participants: 4, gained: 812, bonus_points: 115 },
    standings: [
      {
        rank: 1, player_id: 1337, wom_player_id: 2188996, player_name: "Zezima",
        registered: true, gained: 291, bonus_points: 110, points: 401,
        bonus: {
          "1": { type: "pet", count: 1, awarded: 1, points: 100 },
          "2": { type: "time_under", count: 2, awarded: 2, points: 10 },
        },
      },
      {
        rank: 2, player_id: 1338, wom_player_id: 399504, player_name: "B0aty",
        registered: true, gained: 260, bonus_points: 5, points: 265,
        bonus: { "2": { type: "time_under", count: 1, awarded: 1, points: 5 } },
      },
      {
        rank: 3, player_id: null, wom_player_id: 777001, player_name: "Total Stranger",
        registered: false, gained: 181, bonus_points: 0, points: 181, bonus: {},
      },
      {
        rank: 4, player_id: 1340, wom_player_id: null, player_name: "Framed",
        registered: true, gained: 80, bonus_points: 0, points: 80, bonus: {},
      },
    ],
    finalized: false,
    updated_at: now,
  };
}

/** GET /events/{id}/competition/players/{playerId} — the leader's award log. */
export function mockCompetitionPlayerDetail(eventId: number, playerId: number): CompetitionPlayerDetail {
  const now = Math.floor(Date.now() / 1000);
  const board = mockEventCompetition(eventId);
  const row = board.standings.find((r) => r.player_id === playerId) ?? board.standings[0]!;
  return {
    event_id: eventId,
    player_id: playerId,
    row,
    awards:
      row.rank === 1
        ? [
            {
              rule_id: 1, type: "pet", points: 100,
              label: "New pet: Pet snakeling",
              matched_target: "Pet snakeling",
              proof_url: null, awarded_at: now - DAY, counted: true,
            },
            {
              rule_id: 2, type: "time_under", points: 5,
              label: "Zulrah in 0:55.8 (under 1:00)",
              matched_target: "Zulrah",
              proof_url: null, awarded_at: now - 2 * 3600, counted: true,
            },
            {
              rule_id: 2, type: "time_under", points: 5,
              label: "Zulrah in 0:58.2 (under 1:00)",
              matched_target: "Zulrah",
              proof_url: null, awarded_at: now - 3600, counted: true,
            },
          ]
        : [],
  };
}

/** GET /events/meta/wom-competition — the wizard's link preview. */
export function mockWomCompetitionPreview(query: string): WomCompetitionPreview {
  const now = Math.floor(Date.now() / 1000);
  const id = /\d+/.exec(query)?.[0];
  return {
    id: id ? parseInt(id, 10) : 90210,
    title: "Zulrah Blitz",
    url: `https://wiseoldman.net/competitions/${id ?? 90210}`,
    metric: "zulrah",
    metrics: ["zulrah"],
    metric_kind: "boss",
    multi_metric: false,
    type: "classic",
    starts_at: now - 2 * DAY,
    ends_at: now + 5 * DAY,
    wom_group_id: 141,
    group_matches: true,
    participant_count: 61,
    teams: [],
    linkable: true,
    problems: [],
    linked_event_id: null,
    mappable: { event_kind: "botw", npc: "Zulrah", npc_id: 2042, display: "Zulrah" },
  };
}

/** GET /events/meta/wom-readiness — mock groups can create on WOM. */
export function mockWomReadiness(_groupId: number): WomReadiness {
  return { wom_group_id: 141, has_verification_code: true, can_create: true, reason: null };
}

/** /tools directory: the four listings the web146a migration seeded. */
export function mockToolDirectory() {
  const base = {
    details: null,
    logo_url: null,
    visible: true,
    can_edit: true,
    updated_at: "2026-12-01T00:00:00Z",
    maintainers: [],
  };
  return {
    can_admin: true,
    sections: [
      { id: 2, slug: "progress", title: "Tracking progress", blurb: "See how you and your clan are doing over time.", sort_order: 20 },
      { id: 3, slug: "clans", title: "Finding a clan", blurb: "Places to find a clan, meet other players, or get involved.", sort_order: 30 },
      { id: 4, slug: "foundations", title: "What we build on", blurb: "Projects The DropTracker relies on every day.", sort_order: 40 },
    ],
    listings: [
      {
        ...base,
        id: 1,
        slug: "wise-old-man",
        name: "Wise Old Man",
        section: "progress",
        summary:
          "Open-source progress tracker for Old School RuneScape. Tracks XP, boss kills and activity over time, and runs clan competitions.",
        fit_label: "Syncs rosters",
        fit_note:
          "Group rosters sync from Wise Old Man, and Skill and Boss of the Week results use its XP and kill-count gains.",
        tags: ["Progress tracking", "Competitions", "Open source"],
        links: [
          { label: "wiseoldman.net", href: "https://wiseoldman.net" },
          { label: "GitHub", href: "https://github.com/wise-old-man/wise-old-man" },
        ],
        accent: "#3b82f6",
        sort_order: 10,
      },
      {
        ...base,
        id: 2,
        slug: "osrs-wiki",
        name: "Old School RuneScape Wiki",
        section: "foundations",
        summary: "The community wiki. Item, NPC and drop data across the site comes from it.",
        fit_label: null,
        fit_note: null,
        tags: ["Game data"],
        links: [{ label: "oldschool.runescape.wiki", href: "https://oldschool.runescape.wiki" }],
        accent: "#c8a24a",
        sort_order: 10,
      },
      {
        ...base,
        id: 3,
        slug: "runelite",
        name: "RuneLite",
        section: "foundations",
        summary: "The open-source game client our plugin runs in.",
        fit_label: null,
        fit_note: null,
        tags: ["Client", "Open source"],
        links: [{ label: "runelite.net", href: "https://runelite.net" }],
        accent: "#ec7a2c",
        sort_order: 20,
      },
      {
        ...base,
        id: 4,
        slug: "osrs-clans",
        name: "OSRS Clans",
        section: "clans",
        summary: "A directory for finding a clan that suits how you play.",
        fit_label: null,
        fit_note: null,
        tags: ["Clans"],
        links: [{ label: "osrsclans.com", href: "https://osrsclans.com" }],
        accent: "#16a34a",
        sort_order: 10,
      },
    ],
  };
}
