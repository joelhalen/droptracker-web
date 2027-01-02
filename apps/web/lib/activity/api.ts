"use client";

/**
 * Client-side fetcher for the Discord Activity.
 *
 * Only ever talks to the same-origin /api/activity/* BFF routes (rule #1:
 * browser → BFF only) — same-origin is also what keeps every request inside
 * the activity's CSP, which blocks all non-mapped hosts. Responses are
 * Zod-parsed with the shared api-types schemas so the activity gets the same
 * contract guarantees as the rest of the site.
 */
import {
  BoardDetailSchema,
  BoardRollResultSchema,
  BoardShopStateSchema,
  BotInviteSchema,
  ClaimPreviewSchema,
  ClaimDisputeSchema,
  ClaimResultSchema,
  CreateGroupResultSchema,
  TestPostQueuedSchema,
  TestPostSchema,
  type TestPostStatus,
  GuildStatusSchema,
  MyGuildsSchema,
  WomGroupPreviewSchema,
  EventCompletionSchema,
  EventDetailSchema,
  EventPlayerDetailSchema,
  EventPlayersResponseSchema,
  EventPrizePotSchema,
  EventClanPointsSchema,
  EventCompetitionBoardSchema,
  CompetitionPlayerDetailSchema,
  EventRecruitingItemSchema,
  EventSummarySchema,
  EventTeamContributionsSchema,
  EventTeamDetailSchema,
  EventTeamsResponseSchema,
  GroupProfileSchema,
  AnnouncementPageSchema,
  RecapIndexSchema,
  RecapSchema,
  ClanLogSchema,
  ConquestBattlesPageSchema,
  ConquestMapSchema,
  ConquestTroopBoardSchema,
  ItemDetailSchema,
  LootboardSchema,
  NpcDetailSchema,
  NpcDropTableSchema,
  PointsLeaderboardSchema,
  LeaderboardPageSchema,
  LootSweepBoardSchema,
  LootSweepReceiptsSchema,
  MeSchema,
  PbBossBoardSchema,
  PbBossIndexSchema,
  PendingReviewEventSchema,
  PlayerProfileSchema,
  PlayerGroupPointsSchema,
  PlayerAchievementsSchema,
  PlayerCollectionLogSchema,
  PlayerLootTrackerSchema,
  SearchResultsSchema,
  TaskBreakdownSchema,
  TaskRequirementsSchema,
  type BoardDetail,
  type BoardRollResult,
  type BoardShopState,
  type EventCompletion,
  type EventDetail,
  type EventPlayerDetail,
  type EventPlayersResponse,
  type EventPrizePot,
  type EventClanPoints,
  type EventCompetitionBoard,
  type CompetitionPlayerDetail,
  type EventRecruitingItem,
  type EventTeamContributions,
  type EventTeamDetail,
  type EventTeamsResponse,
  type TaskBreakdown,
  type TaskRequirements,
  type EventSummary,
  type GroupProfile,
  type AnnouncementPage,
  type ConquestBattlesPage,
  type ConquestMap,
  type ConquestTroopBoard,
  type ItemDetail,
  type Lootboard,
  type PointsLeaderboard,
  type LeaderboardPage,
  type LootSweepBoard,
  type LootSweepReceipts,
  type Me,
  type PbBossBoard,
  type PbBossIndex,
  type PendingReviewEvent,
  type PlayerProfile,
  type PlayerGroupPoints,
  type SearchResults,
  type BotInvite,
  type ClaimPreview,
  type ClaimDispute,
  type ClaimResult,
  type CreateGroupInput,
  type CreateGroupResult,
  type GuildStatus,
  type MyGuilds,
  type WomGroupPreview,
} from "@droptracker/api-types";
import type { ConfigPatch } from "@/lib/group-setup-presets";
import type { EventMetaEntry, ManualPolicyNotice } from "@droptracker/api-types";
import type { SubmitTransport } from "@/components/submit-form";
import { z } from "zod";
import { CompletionHistorySchema, type CompletionHistory } from "@/lib/api/types";

/** Feed history envelope (matches lib/api.ts's local FeedEventSchema). */
const FeedEventSchema = z.object({
  type: z.string(),
  data: z.record(z.string(), z.unknown()),
});
export type FeedEvent = z.infer<typeof FeedEventSchema>;

export class ActivityApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function get(path: string, sessionToken: string | null): Promise<unknown> {
  const res = await fetch(path, {
    headers: {
      accept: "application/json",
      ...(sessionToken ? { authorization: `Bearer ${sessionToken}` } : {}),
    },
  });
  if (!res.ok) throw new ActivityApiError(res.status, `GET ${path} → ${res.status}`);
  return res.json();
}

export type ActivityAuthResult = {
  access_token: string;
  session_token: string | null;
  user: {
    id: string;
    username: string;
    global_name: string | null;
    avatar: string | null;
  };
};

/** Exchange the SDK's OAuth code for a Discord access token + our session. */
export async function exchangeAuthCode(
  clientId: string,
  code: string,
): Promise<ActivityAuthResult> {
  const res = await fetch("/api/activity/auth", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: clientId, code }),
  });
  if (!res.ok) throw new ActivityApiError(res.status, `auth exchange → ${res.status}`);
  return (await res.json()) as ActivityAuthResult;
}

/** Active (or otherwise) events for the guild the activity was launched in.
 * "draft" surfaces upcoming (pre-publication) events — the backend only
 * returns those the session user may see. */
export async function guildEvents(
  guildId: string,
  status: "draft" | "active" | "past" | undefined,
  sessionToken: string | null,
): Promise<EventSummary[]> {
  const q = new URLSearchParams({ guildId });
  if (status) q.set("status", status);
  return EventSummarySchema.array().parse(
    await get(`/api/activity/events?${q.toString()}`, sessionToken),
  );
}

/**
 * The session user's events across every group they belong to. Powers the
 * guild-less launch context (Activity Links opened from a DM), where there's
 * no guildId to scope by but the user's identity finds their clans anyway.
 */
export async function myEvents(
  status: "draft" | "active" | "past" | undefined,
  sessionToken: string,
): Promise<EventSummary[]> {
  const q = new URLSearchParams({ mine: "1" });
  if (status) q.set("status", status);
  return EventSummarySchema.array().parse(
    await get(`/api/activity/events?${q.toString()}`, sessionToken),
  );
}

/** SOTW/BOTW race board: standings (and the ranked teams on a team race). */
export async function competitionBoard(
  eventId: number,
  sessionToken: string | null,
): Promise<EventCompetitionBoard> {
  return EventCompetitionBoardSchema.parse(
    await get(`/api/activity/events/${eventId}/competition`, sessionToken),
  );
}

/** One race participant's bonus-award log (the standings row drill-in). */
export async function competitionPlayer(
  eventId: number,
  playerId: number,
  sessionToken: string | null,
): Promise<CompetitionPlayerDetail> {
  return CompetitionPlayerDetailSchema.parse(
    await get(`/api/activity/events/${eventId}/competition/players/${playerId}`, sessionToken),
  );
}

/** The event's public completion history page (filters as the site's). */
export async function eventCompletionHistory(
  eventId: number,
  query: URLSearchParams,
  sessionToken: string | null,
): Promise<CompletionHistory> {
  return CompletionHistorySchema.parse(
    await get(`/api/activity/events/${eventId}/completions/history?${query}`, sessionToken),
  );
}

/** Clan-vs-clan events the session user's clans are recruiting for (the site's
 * "Your clans are recruiting" banner, `api.eventRecruiting`). */
export async function eventRecruiting(sessionToken: string): Promise<EventRecruitingItem[]> {
  return EventRecruitingItemSchema.array().parse(
    await get("/api/activity/events/recruiting", sessionToken),
  );
}

/** Full event detail; includes the viewer block when a session is presented. */
export async function eventDetail(
  eventId: number,
  sessionToken: string | null,
): Promise<EventDetail> {
  return EventDetailSchema.parse(await get(`/api/activity/events/${eventId}`, sessionToken));
}

/** Per-(task, team) item-level breakdown: what a team has obtained vs still
 * needs, plus contributors. `teamId` omitted ⇒ the viewer's own team. */
export async function taskBreakdown(
  eventId: number,
  taskId: number,
  teamId: number | undefined,
  sessionToken: string | null,
): Promise<TaskBreakdown> {
  const q = teamId != null ? `?team_id=${teamId}` : "";
  return TaskBreakdownSchema.parse(
    await get(`/api/activity/events/${eventId}/tasks/${taskId}/breakdown${q}`, sessionToken),
  );
}

/** What actually counts for a task — every qualifying item/pet/NPC, named and
 * icon-resolved. Team-independent, so it renders before teams exist. */
export async function taskRequirements(
  eventId: number,
  taskId: number,
  sessionToken: string | null,
): Promise<TaskRequirements> {
  return TaskRequirementsSchema.parse(
    await get(`/api/activity/events/${eventId}/tasks/${taskId}/requirements`, sessionToken),
  );
}

/** Event-wide player contribution leaderboard (mirror of the site's Players
 * tab): split points, event-window loot GP, item strips per player. */
export async function eventPlayers(
  eventId: number,
  sessionToken: string | null,
): Promise<EventPlayersResponse> {
  return EventPlayersResponseSchema.parse(
    await get(`/api/activity/events/${eventId}/players`, sessionToken),
  );
}

/** One player's event drill-down: full items + per-task + activity + GP. */
export async function eventPlayerDetail(
  eventId: number,
  playerId: number,
  sessionToken: string | null,
): Promise<EventPlayerDetail> {
  return EventPlayerDetailSchema.parse(
    await get(`/api/activity/events/${eventId}/players/${playerId}`, sessionToken),
  );
}

/** Teams-tab standings rollup (mirror of the site's Teams tab). */
export async function eventTeams(
  eventId: number,
  sessionToken: string | null,
): Promise<EventTeamsResponse> {
  return EventTeamsResponseSchema.parse(
    await get(`/api/activity/events/${eventId}/teams`, sessionToken),
  );
}

/** Full team detail: roster + loot GP + items + task progress + activity. */
export async function eventTeam(
  eventId: number,
  teamId: number,
  sessionToken: string | null,
): Promise<EventTeamDetail> {
  return EventTeamDetailSchema.parse(
    await get(`/api/activity/events/${eventId}/teams/${teamId}`, sessionToken),
  );
}

/** One team's submission log (t62): who contributed what, when, with proof. */
export async function eventTeamContributions(
  eventId: number,
  teamId: number,
  page: number,
  sessionToken: string | null,
): Promise<EventTeamContributions> {
  const q = new URLSearchParams({ page: String(page) });
  return EventTeamContributionsSchema.parse(
    await get(`/api/activity/events/${eventId}/teams/${teamId}/contributions?${q}`, sessionToken),
  );
}

/** Signed-in profile (linked players + groups) — powers the join panel. */
export async function activityMe(sessionToken: string): Promise<Me> {
  return MeSchema.parse(await get("/api/activity/me", sessionToken));
}

async function sendMethod(
  method: "POST" | "PATCH" | "DELETE",
  path: string,
  sessionToken: string,
  body: unknown,
): Promise<unknown> {
  const res = await fetch(path, {
    method,
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      authorization: `Bearer ${sessionToken}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    // Surface the upstream RFC-7807 detail so the caller shows the real reason
    // ("wrong join code", "team is full", …) instead of a generic one.
    const detail = await res
      .json()
      .then((b: { detail?: string }) => b?.detail)
      .catch(() => undefined);
    throw new ActivityApiError(res.status, detail ?? `Request failed (${res.status}).`);
  }
  return res.json().catch(() => ({}));
}

function send(path: string, sessionToken: string, body: unknown): Promise<unknown> {
  return sendMethod("POST", path, sessionToken, body);
}

// --- Clan-point awards (web114a) — read-only twin of api.eventClanPoints ----

/** What the event pays in clan points and, once paid, who got what. */
export async function eventClanPoints(
  eventId: number,
  sessionToken: string | null,
): Promise<EventClanPoints> {
  return EventClanPointsSchema.parse(
    await get(`/api/activity/events/${eventId}/clan-points`, sessionToken),
  );
}

// --- Prize pot (web52a) — bearer twins of the site pot methods ---------------

/** The event's prize pot (public read; admins get every row + can_manage). */
export async function eventPot(
  eventId: number,
  sessionToken: string | null,
): Promise<EventPrizePot> {
  return EventPrizePotSchema.parse(
    await get(`/api/activity/events/${eventId}/pot`, sessionToken),
  );
}

/** Record a buy-in or donation. */
export async function recordBuyin(
  eventId: number,
  input: {
    player_id?: number | null;
    rsn?: string | null;
    team_id?: number | null;
    kind?: "buyin" | "donation";
    amount: number;
    status?: "pledged" | "paid";
    note?: string | null;
    proof_key?: string | null;
  },
  sessionToken: string,
): Promise<{ id: number }> {
  return (await send(`/api/activity/events/${eventId}/buyins`, sessionToken, input)) as {
    id: number;
  };
}

/** Flip a buy-in's paid state (the roster tick). */
export async function markBuyinPaid(
  eventId: number,
  buyinId: number,
  paid: boolean,
  sessionToken: string,
): Promise<void> {
  await sendMethod("PATCH", `/api/activity/events/${eventId}/buyins/${buyinId}`, sessionToken, {
    status: paid ? "paid" : "pledged",
  });
}

/** Attach (`key`) or detach (`null`) a contribution's screenshot (web75a). */
export async function setBuyinProof(
  eventId: number,
  buyinId: number,
  key: string | null,
  sessionToken: string,
): Promise<void> {
  await sendMethod("PATCH", `/api/activity/events/${eventId}/buyins/${buyinId}`, sessionToken, {
    proof_key: key,
  });
}

/** Upload a proof screenshot from inside the Activity (web75a) — the bearer
 * twin of the site's `uploadProofViaBff`. Multipart, so it can't reuse
 * `sendMethod` (which is JSON-only); the returned `key` is what gets saved on
 * the contribution. */
export async function uploadProof(
  file: File,
  sessionToken: string,
): Promise<{ key: string; public_url: string }> {
  const form = new FormData();
  form.set("file", file);
  const res = await fetch("/api/activity/uploads/proof", {
    method: "POST",
    headers: { authorization: `Bearer ${sessionToken}` },
    body: form,
  });
  if (!res.ok) {
    const detail = await res
      .json()
      .then((b: { detail?: string }) => b?.detail)
      .catch(() => undefined);
    throw new ActivityApiError(res.status, detail ?? `Upload failed (${res.status}).`);
  }
  return (await res.json()) as { key: string; public_url: string };
}

export async function joinEvent(
  eventId: number,
  input: { player_id: number; team_id?: number; join_code?: string },
  sessionToken: string,
): Promise<unknown> {
  return send(`/api/activity/events/${eventId}/join`, sessionToken, input);
}

export async function leaveEvent(
  eventId: number,
  playerId: number,
  sessionToken: string,
): Promise<unknown> {
  return send(`/api/activity/events/${eventId}/leave`, sessionToken, { player_id: playerId });
}

// --- Board game (board_game events) — bearer twins of the site server actions,
// --- shaped to satisfy the shared EventBoardView `BoardActions` transport. ---

/** The live board (tiles + positions). Anonymous viewers see active/past
 * boards; the background is proxied to same-origin by the BFF. */
export async function boardDetail(
  eventId: number,
  sessionToken: string | null,
): Promise<BoardDetail> {
  return BoardDetailSchema.parse(await get(`/api/activity/events/${eventId}/board`, sessionToken));
}

/** Loot Sweep board (sets + per-team receipt counts). Icons come back
 * same-origin (the BFF rewrites www/img → /img for the discordsays CSP). */
/** The live Conquest map (bearer twin of the site's server action). */
export async function eventConquest(id: number, sessionToken: string | null): Promise<ConquestMap> {
  return ConquestMapSchema.parse(await get(`/api/activity/events/${id}/conquest`, sessionToken));
}

export async function eventConquestBattles(
  id: number,
  before: number,
  sessionToken: string | null,
): Promise<ConquestBattlesPage> {
  return ConquestBattlesPageSchema.parse(
    await get(`/api/activity/events/${id}/conquest/battles?before=${before}`, sessionToken),
  );
}

export async function eventConquestTroops(
  id: number,
  sessionToken: string | null,
): Promise<ConquestTroopBoard> {
  return ConquestTroopBoardSchema.parse(
    await get(`/api/activity/events/${id}/conquest/troops`, sessionToken),
  );
}

export async function lootSweepBoard(
  eventId: number,
  sessionToken: string | null,
): Promise<LootSweepBoard> {
  return LootSweepBoardSchema.parse(
    await get(`/api/activity/events/${eventId}/loot-sweep`, sessionToken),
  );
}

/** Loot Sweep per-item receipt ledger (the hover cards). */
export async function lootSweepReceipts(
  eventId: number,
  taskId: number,
  item: string,
  sessionToken: string | null,
  group?: number,
): Promise<LootSweepReceipts> {
  const q = new URLSearchParams({ task_id: String(taskId), item });
  if (group !== undefined) q.set("group", String(group));
  return LootSweepReceiptsSchema.parse(
    await get(`/api/activity/events/${eventId}/loot-sweep/receipts?${q}`, sessionToken),
  );
}

export async function boardRoll(
  eventId: number,
  teamId: number | undefined,
  sessionToken: string,
): Promise<BoardRollResult> {
  return BoardRollResultSchema.parse(
    await send(
      `/api/activity/events/${eventId}/board/roll`,
      sessionToken,
      teamId ? { team_id: teamId } : {},
    ),
  );
}

export async function boardShop(
  eventId: number,
  teamId: number | undefined,
  sessionToken: string,
): Promise<BoardShopState> {
  const q = teamId != null ? `?team_id=${teamId}` : "";
  return BoardShopStateSchema.parse(
    await get(`/api/activity/events/${eventId}/board/shop${q}`, sessionToken),
  );
}

export async function boardBuy(
  eventId: number,
  shopItemId: number,
  teamId: number | undefined,
  sessionToken: string,
): Promise<{ team_id: number; inventory_id: number; coins: number }> {
  return z
    .object({ team_id: z.number().int(), inventory_id: z.number().int(), coins: z.number().int() })
    .parse(
      await send(`/api/activity/events/${eventId}/board/shop/buy`, sessionToken, {
        shop_item_id: shopItemId,
        ...(teamId != null ? { team_id: teamId } : {}),
      }),
    );
}

export async function boardUse(
  eventId: number,
  inventoryId: number,
  opts: { teamId?: number; targetTeamId?: number; targetTileIdx?: number; value?: number },
  sessionToken: string,
): Promise<Record<string, unknown>> {
  return (await send(
    `/api/activity/events/${eventId}/board/items/${inventoryId}/use`,
    sessionToken,
    {
      ...(opts.teamId != null ? { team_id: opts.teamId } : {}),
      ...(opts.targetTeamId != null ? { target_team_id: opts.targetTeamId } : {}),
      ...(opts.targetTileIdx != null ? { target_tile_idx: opts.targetTileIdx } : {}),
      ...(opts.value != null ? { value: opts.value } : {}),
    },
  )) as Record<string, unknown>;
}

export async function boardChoice(
  eventId: number,
  choiceIndex: number,
  sessionToken: string,
): Promise<Record<string, unknown>> {
  return (await send(`/api/activity/events/${eventId}/board/choice`, sessionToken, {
    choice_index: choiceIndex,
  })) as Record<string, unknown>;
}

// --- Review queue (event admins only — the backend enforces authorization). --

/** Active events the session user administers with completions awaiting
 * review. Empty for non-admins/anonymous — powers the boot-time pop-up. */
export async function pendingReviews(sessionToken: string): Promise<PendingReviewEvent[]> {
  return PendingReviewEventSchema.array().parse(
    await get("/api/activity/pending-reviews", sessionToken),
  );
}

/** One event's pending completion queue (newest first). */
export async function eventPendingCompletions(
  eventId: number,
  sessionToken: string,
): Promise<EventCompletion[]> {
  return EventCompletionSchema.array().parse(
    await get(`/api/activity/events/${eventId}/completions`, sessionToken),
  );
}

export async function confirmCompletion(
  eventId: number,
  completionId: number,
  sessionToken: string,
): Promise<unknown> {
  return send(`/api/activity/events/${eventId}/completions/${completionId}/confirm`, sessionToken, {});
}

export async function rejectCompletion(
  eventId: number,
  completionId: number,
  sessionToken: string,
): Promise<unknown> {
  return send(`/api/activity/events/${eventId}/completions/${completionId}/reject`, sessionToken, {});
}

// --- Expanded mini-app reads (all anonymous upstream; icons pre-rewritten to
// --- same-origin /img by the BFF, so payloads are CSP-safe as-is). ----------

export async function leaderboard(
  kind: "players" | "groups",
  period: string,
  scope?: string,
): Promise<LeaderboardPage> {
  const q = new URLSearchParams({ kind, period });
  if (scope) q.set("scope", scope);
  return LeaderboardPageSchema.parse(await get(`/api/activity/leaderboards?${q}`, null));
}

export async function pbBosses(groupId?: number): Promise<PbBossIndex> {
  const q = groupId ? `?groupId=${groupId}` : "";
  return PbBossIndexSchema.parse(await get(`/api/activity/pbs${q}`, null));
}

export async function pbBoard(npcId: number, groupId?: number): Promise<PbBossBoard> {
  const q = new URLSearchParams({ npcId: String(npcId) });
  if (groupId) q.set("groupId", String(groupId));
  return PbBossBoardSchema.parse(await get(`/api/activity/pbs/board?${q}`, null));
}

export async function playerProfile(id: number): Promise<PlayerProfile> {
  return PlayerProfileSchema.parse(await get(`/api/activity/players/${id}`, null));
}

/** The player's clan points as their profile shows them. Authed when signed
 * in: the clan picked depends on the viewer, and members-only boards need it. */
export async function playerGroupPoints(
  id: number,
  sessionToken: string | null,
): Promise<PlayerGroupPoints> {
  return PlayerGroupPointsSchema.parse(
    await get(`/api/activity/players/${id}/group-points`, sessionToken),
  );
}

/** The account tabs of a profile (collection log, achievements, this month's
 * loot). Each part is null when the player has none or its read failed. */
const PlayerAccountSchema = z.object({
  collection_log: PlayerCollectionLogSchema.nullable(),
  achievements: PlayerAchievementsSchema.nullable(),
  loot: PlayerLootTrackerSchema.nullable(),
});
export type PlayerAccount = z.infer<typeof PlayerAccountSchema>;

export async function playerAccount(id: number): Promise<PlayerAccount> {
  return PlayerAccountSchema.parse(await get(`/api/activity/players/${id}/account`, null));
}

export async function groupProfile(id: number): Promise<GroupProfile> {
  return GroupProfileSchema.parse(await get(`/api/activity/groups/${id}`, null));
}

// --- Entity pages (NPC, item) and group sub-pages ---------------------------

const NpcPageSchema = z.object({
  npc: NpcDetailSchema,
  drop_table: NpcDropTableSchema.nullable(),
  pb_board: PbBossBoardSchema.nullable(),
});
export type NpcPage = z.infer<typeof NpcPageSchema>;

/** An NPC's page: overview, drop table and global PB boards in one read. */
export async function npcPage(id: number): Promise<NpcPage> {
  return NpcPageSchema.parse(await get(`/api/activity/npcs/${id}`, null));
}

export async function itemPage(id: number): Promise<ItemDetail> {
  return ItemDetailSchema.parse(await get(`/api/activity/items/${id}`, null));
}

/** `period` is a resolved partition (`lib/period.ts` resolvePeriod). */
export async function groupLootboard(groupId: number, period: string): Promise<Lootboard> {
  return LootboardSchema.parse(
    await get(`/api/activity/groups/${groupId}/lootboard?period=${encodeURIComponent(period)}`, null),
  );
}

const GroupClanLogSchema = z.object({
  board: ClanLogSchema.nullable(),
  periods: z.array(z.string()),
});
export type GroupClanLog = z.infer<typeof GroupClanLogSchema>;

export async function groupClanLog(groupId: number, period: string): Promise<GroupClanLog> {
  return GroupClanLogSchema.parse(
    await get(`/api/activity/groups/${groupId}/clan-log?period=${encodeURIComponent(period)}`, null),
  );
}

/** Authed when signed in: a clan can make its points board members-only
 * (403 for everyone else). */
export async function groupPoints(
  groupId: number,
  params: { period: string; page?: number; q?: string },
  sessionToken: string | null,
): Promise<PointsLeaderboard> {
  const q = new URLSearchParams({ period: params.period });
  if (params.page) q.set("page", String(params.page));
  if (params.q) q.set("q", params.q);
  return PointsLeaderboardSchema.parse(
    await get(`/api/activity/groups/${groupId}/points?${q}`, sessionToken),
  );
}

/** News: `global`, or `group:{id}` for one clan's announcements. */
export async function announcements(scope: string): Promise<AnnouncementPage> {
  return AnnouncementPageSchema.parse(
    await get(`/api/activity/announcements?scope=${encodeURIComponent(scope)}`, null),
  );
}

const RecapViewSchema = z.object({
  periods: RecapIndexSchema.shape.periods,
  period: z.string().nullable(),
  recap: RecapSchema.nullable(),
});
export type RecapView = z.infer<typeof RecapViewSchema>;

/** A recap card plus the subject's archive; no period = the newest one. */
export async function recapView(
  scope: "group" | "player",
  id: number,
  period?: string,
): Promise<RecapView> {
  const q = new URLSearchParams({ scope, id: String(id) });
  if (period) q.set("period", period);
  return RecapViewSchema.parse(await get(`/api/activity/recaps?${q}`, null));
}

export async function searchAll(q: string): Promise<SearchResults> {
  return SearchResultsSchema.parse(
    await get(`/api/activity/search?q=${encodeURIComponent(q)}`, null),
  );
}

export async function recentFeed(): Promise<FeedEvent[]> {
  return FeedEventSchema.array().parse(await get("/api/activity/feed", null));
}

const GuildGroupSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  member_count: z.number().int().optional(),
  icon_url: z.string().nullable().optional(),
});
export type GuildGroup = z.infer<typeof GuildGroupSchema>;

const LaunchTargetSchema = z.object({
  event_id: z.number().int().nullable(),
  view: z.string().nullable().optional(),
});
export type LaunchTarget = { eventId: number; view: "review" | null };

/**
 * Deep-link target for this launch: the event the user tapped "Open in Discord"
 * (or "Review in app") to reach. One-shot claim keyed by their Discord id —
 * returns null when there's nothing pending (they opened the app some other
 * way). `view` names an in-app screen beyond the event page.
 */
export async function launchIntent(sessionToken: string): Promise<LaunchTarget | null> {
  const data = LaunchTargetSchema.parse(await get("/api/activity/launch-intent", sessionToken));
  if (data.event_id == null) return null;
  return { eventId: data.event_id, view: data.view === "review" ? "review" : null };
}

/** Anonymous fallback: the event whose board/notifications live in this channel. */
export async function eventByChannel(channelId: string): Promise<number | null> {
  const data = LaunchTargetSchema.parse(
    await get(`/api/activity/event-by-channel?channelId=${encodeURIComponent(channelId)}`, null),
  );
  return data.event_id;
}

/** The DropTracker group linked to the launch guild; null when unregistered.
 * `fresh` bypasses the 5-minute BFF cache (used right after group creation). */
export async function guildGroup(guildId: string, fresh = false): Promise<GuildGroup | null> {
  const q = new URLSearchParams({ guildId });
  if (fresh) q.set("fresh", "1");
  const res = await fetch(`/api/activity/guild-group?${q.toString()}`, {
    headers: { accept: "application/json" },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new ActivityApiError(res.status, `guild-group → ${res.status}`);
  return GuildGroupSchema.parse(await res.json());
}

// --- RSN claim + group setup — bearer twins of the site's server actions,
// --- shaped to satisfy the shared setup components' ports (components/setup).

/** Read-only claim status for an RSN (as-you-type feedback). */
export async function claimPreview(
  rsn: string,
  sessionToken: string,
  guildId?: string,
): Promise<ClaimPreview> {
  const q = new URLSearchParams({ rsn });
  if (guildId) q.set("guildId", guildId);
  return ClaimPreviewSchema.parse(await get(`/api/activity/claim?${q.toString()}`, sessionToken));
}

/** Claim an RSN (mirrors Discord /claim-rsn; guild_id joins the launch clan). */
export async function claimRsn(
  input: { rsn: string; guild_id?: string },
  sessionToken: string,
): Promise<ClaimResult> {
  return ClaimResultSchema.parse(await send(`/api/activity/claim`, sessionToken, input));
}

/** Open a ticket about an account someone else claimed. */
export async function disputeClaim(rsn: string, sessionToken: string): Promise<ClaimDispute> {
  return ClaimDisputeSchema.parse(await send(`/api/activity/claim/dispute`, sessionToken, { rsn }));
}

/** Discord servers the caller can manage (group-setup entry + server step). */
export async function manageableGuilds(sessionToken: string): Promise<MyGuilds> {
  return MyGuildsSchema.parse(await get(`/api/activity/group-setup/guilds`, sessionToken));
}

/** Public bot application info for the wizard's invite button. */
export async function setupBotInvite(): Promise<BotInvite> {
  return BotInviteSchema.parse(await get(`/api/activity/group-setup/bot-invite`, null));
}

/** Guild registration/bot-presence status; refresh busts the presence cache. */
export async function setupGuildStatus(
  guildId: string,
  sessionToken: string,
  opts?: { refresh?: boolean },
): Promise<GuildStatus> {
  const q = new URLSearchParams({ guildId });
  if (opts?.refresh) q.set("refresh", "1");
  return GuildStatusSchema.parse(
    await get(`/api/activity/group-setup/guild-status?${q.toString()}`, sessionToken),
  );
}

/** WOM group preview for the group-setup wizard. */
export async function setupWomLookup(
  womId: number,
  sessionToken: string,
): Promise<WomGroupPreview> {
  return WomGroupPreviewSchema.parse(
    await get(`/api/activity/group-setup/wom-lookup?womId=${womId}`, sessionToken),
  );
}

/** Create the group (upstream POST /groups). */
export async function setupCreateGroup(
  input: CreateGroupInput,
  sessionToken: string,
): Promise<CreateGroupResult> {
  return CreateGroupResultSchema.parse(
    await send(`/api/activity/group-setup/create`, sessionToken, input),
  );
}

/** Matches lib/api.ts's DiscordChannel interface (position defaulted so the
 * shared channel picker's required shape is satisfied). */
const SetupChannelsSchema = z.object({
  channels: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      position: z.number().int().default(0),
      // Must list every type the bot caches, "category" and "voice" included:
      // this schema parses the whole array, so one unlisted type threw the
      // entire picker away and left the wizard demanding raw channel ids.
      // `catch` keeps a future type the bot learns from doing that again —
      // note it degrades that row to "text", so a genuinely new type still
      // needs adding here to be filtered correctly.
      type: z.enum(["text", "thread", "forum", "category", "voice"]).catch("text").optional(),
      announcement: z.boolean().optional(),
      parent_id: z.string().optional(),
    }),
  ),
  cached: z.boolean(),
});

/** The bot's cached Discord channel list for the new group. */
export async function setupChannels(
  groupId: number,
  sessionToken: string,
): Promise<z.infer<typeof SetupChannelsSchema>> {
  return SetupChannelsSchema.parse(
    await get(`/api/activity/group-setup/channels?groupId=${groupId}`, sessionToken),
  );
}

/** Save wizard config keys (what to post, and where). */
export async function setupSaveConfig(
  groupId: number,
  patch: ConfigPatch,
  sessionToken: string,
): Promise<void> {
  await sendMethod("PATCH", `/api/activity/group-setup/config?groupId=${groupId}`, sessionToken, patch);
}

/** Queue a test post in a channel; resolves to its id. */
export async function setupTestPost(groupId: number, channelId: string, sessionToken: string): Promise<number> {
  return TestPostQueuedSchema.parse(
    await send(`/api/activity/group-setup/test-post?groupId=${groupId}`, sessionToken, { channel_id: channelId }),
  ).id;
}

/** Whether a test post reached Discord. */
export async function setupTestPostStatus(
  groupId: number,
  postId: number,
  sessionToken: string,
): Promise<TestPostStatus> {
  return TestPostSchema.parse(
    await get(`/api/activity/group-setup/test-post?groupId=${groupId}&id=${postId}`, sessionToken),
  ).status;
}

/** Finish step: post the members' guide to a channel. */
export async function setupMemberGuide(groupId: number, channelId: string, sessionToken: string): Promise<void> {
  await send(`/api/activity/group-setup/member-guide?groupId=${groupId}`, sessionToken, { channel_id: channelId });
}

// --- Manual submissions (2026-11-23) — the site's submit form, bearer-backed ---

/**
 * The Activity's transport for the shared `SubmitForm`: the same Web API
 * endpoints the site uses, reached through bearer BFF routes (no cookies in
 * the discordsays iframe). See components/submit-form.tsx `SubmitTransport`.
 */
export function activitySubmitTransport(
  sessionToken: string,
): SubmitTransport {
  const auth = { authorization: `Bearer ${sessionToken}`, accept: "application/json" };
  const search = async (kind: "items" | "npcs", q: string) => {
    if (q.trim().length < 2) return [];
    const res = await fetch(
      `/api/activity/submissions/search?kind=${kind}&q=${encodeURIComponent(q.trim())}`,
      { headers: auth },
    );
    return res.ok ? ((await res.json()) as EventMetaEntry[]) : [];
  };
  return {
    async submit(input) {
      const res = await fetch("/api/activity/submissions/manual", {
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = (await res.json().catch(() => ({}))) as {
        id?: number;
        detail?: string;
        title?: string;
      };
      if (res.ok) return { ok: true as const, id: Number(body.id ?? 0) };
      return {
        ok: false as const,
        error: body.detail || body.title || "Couldn't submit. Check your inputs and try again.",
      };
    },
    async preflight(playerId) {
      const res = await fetch(
        `/api/activity/submissions/manual/preflight?player_id=${playerId}`,
        { headers: auth },
      );
      const body = (await res.json().catch(() => ({}))) as { notices?: unknown };
      return {
        notices: Array.isArray(body.notices)
          ? (body.notices as ManualPolicyNotice[])
          : [],
      };
    },
    searchItems: (q) => search("items", q),
    searchNpcs: (q) => search("npcs", q),
    uploadProof: (file) => uploadProof(file, sessionToken),
  };
}

