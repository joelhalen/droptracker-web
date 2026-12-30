"use client";

/**
 * The activity's event screen: the same sections as the website's event page
 * (header, standings, board / bingo / Loot Sweep / race, tasks, pot, clan
 * points, participation, completion history), composed from the same
 * components with the Activity's transports and navigation injected.
 *
 * Realtime rides the same anonymous `event:{id}` SSE scope as the site (the
 * board and progress bars subscribe themselves). Discord's proxy is expected
 * to pass SSE through, but it isn't contractual — so this view watches the
 * stream's connection state and, if it can't stay open, silently re-fetches
 * the event every 30s and remounts the board with fresh completions.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BoardDetail, EventDetail, LootSweepBoard, Me } from "@droptracker/api-types";
import { EmbedImg } from "@/components/entity-link";
import { EmojiText } from "@/components/emoji-text";
import { BingoBoard } from "@/components/bingo-board";
import { publicEventTasks } from "@/lib/board-tasks";
import { EventBoardView, type BoardActions } from "@/components/event-board-view";
import { EventJoinPanel } from "@/components/event-join-panel";
import { EventStandingsStrip } from "@/components/event-standings-strip";
import { LootSweepMatrix } from "@/components/loot-sweep-matrix";
import { HiddenBoardNotice } from "@/components/hidden-board-notice";
import { EventTaskBoard } from "@/components/event-task-progress";
import { clearTaskBreakdownCache, type BreakdownFetcher } from "@/components/task-detail";
import {
  clearTaskRequirementsCache,
  type RequirementsFetcher,
} from "@/components/task-requirements";
import { EventWindow, ScoringWindowBadge } from "@/components/local-time";
import { useEventStream } from "@/lib/use-event-stream";
import type { TaskDifficultyBucket } from "@/lib/events";
import { eventUsesPoints } from "@/lib/events";
import { useActivityAuth } from "@/lib/activity/auth-context";
import { useActivityNav } from "@/lib/activity/nav";
import {
  activityMe,
  boardBuy,
  boardChoice,
  boardDetail,
  boardRoll,
  boardShop,
  boardUse,
  eventDetail,
  eventCompletionHistory,
  eventPendingCompletions,
  eventPot,
  eventClanPoints,
  joinEvent,
  leaveEvent,
  lootSweepBoard,
  lootSweepReceipts,
  eventConquest,
  eventConquestBattles,
  eventConquestTroops,
  markBuyinPaid,
  recordBuyin,
  setBuyinProof,
  uploadProof,
  taskBreakdown,
  taskRequirements,
} from "@/lib/activity/api";
import { PrizePotPanel, type PrizePotActions } from "@/components/prize-pot-panel";
import { EventClanPointsCard } from "@/components/event-clan-points-card";
import { gainUnit } from "@/lib/clan-points";
import { EventCompletionHistory } from "@/components/event-completion-history";
import { ActivityCompetitionBoard } from "@/components/activity/competition-board";
import { ConquestView } from "@/components/conquest-view";
import { openExternal } from "@/lib/activity/discord-sdk";
import { isCompetitionKind, isTeamRace } from "@/lib/competition";
import type { ConquestMap, EventClanPoints, EventPrizePot } from "@droptracker/api-types";
import { useT } from "@/lib/i18n/areas/activity";
import { msg } from "@/lib/i18n";

const STATUS_STYLES: Record<string, string> = {
  draft: "text-osrs-parchment-dark/60",
  active: "text-osrs-green",
  past: "text-osrs-parchment-dark/60",
};

/** Start polling when the stream hasn't been open for this long. */
const STREAM_GRACE_MS = 20_000;
const POLL_INTERVAL_MS = 30_000;

export function EventView({
  eventId,
  guildId: _guildId,
  onBack,
}: {
  eventId: number;
  guildId: string | null;
  onBack?: (() => void) | null;
}) {
  const t = useT();
  const nav = useActivityNav();
  const { sessionToken, user } = useActivityAuth();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Admin-only: how many completions sit in this event's review queue. */
  const [pendingCount, setPendingCount] = useState(0);
  // Bumped on each poll refetch — remounts the board/task list so their
  // internal live-patched state reseeds from the fresh payload.
  const [refreshKey, setRefreshKey] = useState(0);
  // The task list's difficulty filter lives here, so the remount keeps it.
  const [taskDifficulty, setTaskDifficulty] = useState<TaskDifficultyBucket | null>(null);
  // web187a: the open task tab, kept here for the same reason (re-keyed board).
  const [taskTab, setTaskTab] = useState<string | null>(null);

  // Per-team task breakdown loads through the Activity BFF with the in-memory
  // bearer (the site's cookie BFF isn't reachable inside the iframe).
  const fetchBreakdown: BreakdownFetcher = useCallback(
    (taskId, teamId) => taskBreakdown(eventId, taskId, teamId, sessionToken),
    [eventId, sessionToken],
  );

  // "What counts for this task" — team-independent, so unlike the breakdown it
  // is not refetched on a team switch.
  const fetchRequirements: RequirementsFetcher = useCallback(
    (taskId) => taskRequirements(eventId, taskId, sessionToken),
    [eventId, sessionToken],
  );

  // Completion history pages through the Activity BFF (the site's cookie
  // route is unreachable from the iframe).
  const fetchHistory = useCallback(
    (query: URLSearchParams) => eventCompletionHistory(eventId, query, sessionToken),
    [eventId, sessionToken],
  );
  // Outbound links (proof screenshots, WOM, guides) go through the SDK — a
  // target="_blank" link is inert inside the iframe.
  const openLink = useCallback((url: string) => void openExternal(url), []);
  const openPlayer = useCallback(
    (playerId: number) => nav.push({ name: "player", id: playerId }),
    [nav],
  );

  // Board-game events: the dice board replaces the bingo grid. Fetched
  // separately (EventBoardView needs an initialBoard) and reseeded on refresh.
  const [board, setBoard] = useState<BoardDetail | null>(null);
  const isBoardGame = event?.kind === "board_game";

  // Loot Sweep events: the collection-log matrix replaces the task list.
  // Fetched separately (the matrix takes an initial board) and reseeded on
  // refresh; the matrix also self-refetches on SSE via its injected transport.
  const [lootSweep, setLootSweep] = useState<LootSweepBoard | null>(null);
  const isLootSweep = event?.kind === "loot_sweep";
  const lootSweepFetchBoard = useCallback(
    (id: number) => lootSweepBoard(id, sessionToken),
    [sessionToken],
  );
  const lootSweepFetchReceipts = useCallback(
    (id: number, taskId: number, item: string, group?: number) =>
      lootSweepReceipts(id, taskId, item, sessionToken, group),
    [sessionToken],
  );

  // Conquest events: the territory map replaces the task list, as on the site.
  // Its default fetchers are cookie server actions, so the bearer twins are
  // injected; the map also self-refetches on SSE through them.
  const [conquest, setConquest] = useState<ConquestMap | null>(null);
  const isConquest = event?.kind === "conquest";
  const conquestFetchMap = useCallback(
    (id: number) => eventConquest(id, sessionToken),
    [sessionToken],
  );
  const conquestFetchBattles = useCallback(
    (id: number, before: number) => eventConquestBattles(id, before, sessionToken),
    [sessionToken],
  );
  const conquestFetchTroops = useCallback(
    (id: number) => eventConquestTroops(id, sessionToken),
    [sessionToken],
  );

  // Bearer-token transport for the shared board view — the exact `BoardActions`
  // shape the site fills with cookie server actions, wired here to the
  // /api/activity/* BFF twins so the same component renders inside the iframe.
  const boardActions: BoardActions = useMemo(
    () => ({
      fetchBoard: (id) => boardDetail(id, sessionToken),
      roll: (id, teamId) => boardRoll(id, teamId, sessionToken ?? ""),
      fetchShop: (id, teamId) => boardShop(id, teamId, sessionToken ?? ""),
      buy: (id, shopItemId, teamId) => boardBuy(id, shopItemId, teamId, sessionToken ?? ""),
      use: (id, inventoryId, opts) => boardUse(id, inventoryId, opts, sessionToken ?? ""),
      resolveChoice: (id, choiceIndex) => boardChoice(id, choiceIndex, sessionToken ?? ""),
    }),
    [sessionToken],
  );

  const load = useCallback(
    async (isRefresh: boolean) => {
      try {
        const detail = await eventDetail(eventId, sessionToken);
        setEvent(detail);
        setError(null);
        if (isRefresh) {
          // This poll exists because SSE may not survive Discord's proxy — so
          // the cached per-team task breakdowns can be stale for the same
          // reason (no live frame ever moved their rollup signature). Ditto
          // the requirement lists, which a mid-event task edit can change.
          clearTaskBreakdownCache();
          clearTaskRequirementsCache();
          setRefreshKey((k) => k + 1);
        }
      } catch {
        if (!isRefresh) setError(msg("Couldn't load this event."));
      }
    },
    [eventId, sessionToken],
  );

  // Prize pot (web52a): fetch the full pot when the event advertises one, and
  // re-fetch on each poll refresh (and after a tick). Actions are the bearer
  // twins of the site server actions, gated on can_manage inside the panel.
  const [pot, setPot] = useState<EventPrizePot | null>(null);
  const potEnabled = Boolean(event?.prize_pot?.enabled);
  const loadPot = useCallback(async () => {
    if (!potEnabled) {
      setPot(null);
      return;
    }
    try {
      setPot(await eventPot(eventId, sessionToken));
    } catch {
      /* leave the last-known pot in place */
    }
  }, [eventId, sessionToken, potEnabled]);
  useEffect(() => {
    void loadPot();
  }, [loadPot, refreshKey]);

  // Clan-point awards (web114a): the same public card as the site — the offer,
  // then who got paid. Re-read with each refresh so an award at the end shows.
  const [clanPoints, setClanPoints] = useState<EventClanPoints | null>(null);
  useEffect(() => {
    let cancelled = false;
    eventClanPoints(eventId, sessionToken)
      .then((d) => {
        if (!cancelled) setClanPoints(d);
      })
      .catch(() => {
        /* leave the last-known card in place */
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, sessionToken, refreshKey]);
  const potActions: PrizePotActions | null =
    event?.can_manage && sessionToken
      ? {
          markPaid: (buyinId, paid) => markBuyinPaid(eventId, buyinId, paid, sessionToken),
          recordDonation: (rsn, amount, proofKey) =>
            recordBuyin(
              eventId,
              {
                rsn,
                kind: "donation",
                amount,
                status: "paid",
                ...(proofKey ? { proof_key: proofKey } : {}),
              },
              sessionToken,
            ).then(() => undefined),
          uploadProof: (file) => uploadProof(file, sessionToken),
          setProof: (buyinId, key) => setBuyinProof(eventId, buyinId, key, sessionToken),
        }
      : null;

  // Load the board once the event is known to be a board-game event, and
  // reseed it on each poll refresh (the board view also self-refetches on SSE).
  useEffect(() => {
    if (!isBoardGame) return;
    let cancelled = false;
    boardDetail(eventId, sessionToken)
      .then((b) => {
        if (!cancelled) setBoard(b);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isBoardGame, eventId, sessionToken, refreshKey]);

  // Same for the Loot Sweep matrix's initial board — unless the board is
  // hidden from this viewer (web112a): the API would refuse it, and the
  // notice below stands in for the matrix.
  const tasksHidden = event?.tasks_hidden === true;
  useEffect(() => {
    if (!isLootSweep || tasksHidden) return;
    let cancelled = false;
    lootSweepBoard(eventId, sessionToken)
      .then((b) => {
        if (!cancelled) setLootSweep(b);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isLootSweep, tasksHidden, eventId, sessionToken, refreshKey]);

  useEffect(() => {
    if (!isConquest) return;
    let cancelled = false;
    eventConquest(eventId, sessionToken)
      .then((m) => {
        if (!cancelled) setConquest(m);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isConquest, eventId, sessionToken, refreshKey]);

  useEffect(() => {
    void load(false);
  }, [load]);

  // Linked players + groups for the join panel (session holders only).
  useEffect(() => {
    if (!sessionToken) return;
    let cancelled = false;
    activityMe(sessionToken)
      .then((m) => {
        if (!cancelled) setMe(m);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sessionToken]);

  // Review-queue badge for event admins (can_manage comes from the detail
  // payload). Refreshes with the event so acting in the review screen and
  // popping back shows the updated count.
  const canManage = Boolean(event?.can_manage);
  useEffect(() => {
    if (!canManage || !sessionToken) return;
    let cancelled = false;
    eventPendingCompletions(eventId, sessionToken)
      .then((rows) => {
        if (!cancelled) setPendingCount(rows.length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canManage, eventId, sessionToken, refreshKey]);

  const live = event?.status === "active";

  // Watch stream health on the same channel the board subscribes to; fall
  // back to polling while it can't stay open (e.g. the proxy buffers SSE).
  // Scoring-window boundaries (web82a) are also refetched here: they change
  // what the whole screen means (live vs paused), and the badge's own clock
  // can't know about a schedule an admin edited since load.
  const { state: streamState } = useEventStream(live ? [`event:${eventId}`] : [], (frame) => {
    const kind = frame.data?.kind;
    if (kind === "window_opened" || kind === "window_closed") void load(true);
  });
  const streamOpenRef = useRef(streamState);
  streamOpenRef.current = streamState;

  useEffect(() => {
    if (!live) return;
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    const graceTimer = setTimeout(() => {
      if (streamOpenRef.current === "open") return;
      pollTimer = setInterval(() => {
        if (streamOpenRef.current === "open") return;
        void load(true);
      }, POLL_INTERVAL_MS);
    }, STREAM_GRACE_MS);
    return () => {
      clearTimeout(graceTimer);
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [live, load]);

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6 text-center">
        <p className="text-osrs-parchment-dark/80 text-sm">{t(error)}</p>
      </div>
    );
  }
  if (!event) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <span
          aria-hidden
          className="border-osrs-bronze/40 border-t-osrs-gold size-8 animate-spin rounded-full border-2"
        />
      </div>
    );
  }

  // Only for defaulting the "Top team" shortcut — the standings strip does its
  // own ranking and colouring.
  const standings = [...event.teams].sort((a, b) => b.score - a.score);
  const teamRefs = event.teams.map((team) => ({ id: team.id, name: team.name, color: team.color }));
  // Only tasks actually on the board are listed (as on the site's event page).
  const shownTasks = publicEventTasks(event, board?.tiles);
  // Free-for-all: a team per entrant; the shared boards go compact and say "players".
  const solo = event.formation_mode === "solo";
  // SOTW/BOTW: the race board replaces the standings strip and task list. An
  // individual race's one roster team is scaffolding, so it gets no team
  // shortcuts; a team race does.
  const isRace = isCompetitionKind(event.kind);
  const teamRace = isRace && isTeamRace(event.competition);
  const showTeams = !isRace || teamRace;
  const wholeClanRace = isRace && !teamRace && event.competition?.participation !== "signup";

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-3 py-4">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          {onBack && (
            <button
              onClick={onBack}
              className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm"
            >
              ←
            </button>
          )}
          <h1 className="text-osrs-gold text-xl font-bold">{event.name}</h1>
          <span className={`text-xs capitalize ${STATUS_STYLES[event.status] ?? ""}`}>
            ●{" "}
            {event.status === "draft"
              ? t("upcoming")
              : event.status === "active"
                ? t("active")
                : event.status === "past"
                  ? t("past")
                  : event.status}
          </span>
        </div>
        <p className="text-osrs-parchment-dark/60 text-xs">
          <EventWindow startsAt={event.starts_at} endsAt={event.ends_at} status={event.status} />
        </p>
        {/* Live/paused scoring for a recurring schedule (web82a) — without it
            a paused weekend event looks broken from in-game. */}
        {event.schedule && (
          <p className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-osrs-parchment-dark/50 min-w-0 truncate">
              ⏱ {event.schedule.summary ?? t("Recurring schedule")}
            </span>
            <ScoringWindowBadge schedule={event.schedule} status={event.status} />
          </p>
        )}
        {/* SOTW/BOTW: what is raced and where it runs, as on the site. */}
        {isRace && event.competition && (
          <p className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-osrs-parchment">
              {event.kind === "sotw" ? t("⚔️ Skill of the Week") : t("⚔️ Boss of the Week")}
              {event.competition.metric.display ? ` — ${event.competition.metric.display}` : ""}
              {teamRace ? ` · ${t("in teams")}` : ""}
            </span>
            {event.competition.wom ? (
              <button
                type="button"
                onClick={() => openLink(event.competition!.wom!.url)}
                className="border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:text-osrs-gold-bright rounded border px-1.5 py-px"
              >
                {event.competition.source_mode === "created"
                  ? t("Created on WiseOldMan ↗")
                  : t("Mirrors WiseOldMan ↗")}
              </button>
            ) : (
              <span className="border-osrs-bronze/40 text-osrs-parchment-dark/60 rounded border px-1.5 py-px">
                {t("Hosted on DropTracker")}
              </span>
            )}
          </p>
        )}
        {event.banner_url && (
          <EmbedImg
            src={event.banner_url}
            alt=""
            className="aspect-[5/2] w-full rounded object-cover"
          />
        )}
        {event.description && (
          <p className="text-osrs-parchment-dark/80 text-sm whitespace-pre-line">
            <EmojiText>{event.description}</EmojiText>
          </p>
        )}
        {event.status === "draft" && (
          <p className="border-osrs-gold/30 bg-osrs-gold/10 text-osrs-parchment-dark/90 rounded border px-2.5 py-1.5 text-xs">
            {t(
              "This event hasn't started yet — this is a preview. Sign up now and you'll be ready the moment it goes live.",
            )}
          </p>
        )}
        {user && (
          <p className="text-osrs-parchment-dark/50 text-xs">
            {t("Viewing as {name}", { name: user.global_name ?? user.username })}
          </p>
        )}
      </header>

      {!isRace && (
        <EventStandingsStrip
          eventId={eventId}
          teams={event.teams}
          viewerTeamId={event.viewer?.team_id ?? null}
          showPoints={eventUsesPoints(event)}
          onOpenTeam={(teamId) => nav.push({ name: "event-team", id: eventId, teamId })}
          solo={solo}
        />
      )}

      {/* Mirror of the site's Players/Teams tabs — full standings live in
          their own pushed views (podium + GP + items, team rollup cards). */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => nav.push({ name: "event-players", id: eventId })}
          className="border-osrs-bronze/30 bg-osrs-surface-1/70 hover:border-osrs-gold/60 rounded-lg border px-3 py-2 text-left transition-colors"
        >
          <span className="text-osrs-parchment block text-[13px] font-semibold">🏆 {t("Players")}</span>
          <span className="text-osrs-parchment-dark/55 block text-[11px]">
            {isRace ? t("Every player on the race board") : t("Podium, points & loot earned")}
          </span>
        </button>
        {showTeams && standings.length > 0 && (
          <button
            type="button"
            onClick={() => nav.push({ name: "event-teams", id: eventId })}
            className="border-osrs-bronze/30 bg-osrs-surface-1/70 hover:border-osrs-gold/60 rounded-lg border px-3 py-2 text-left transition-colors"
          >
            <span className="text-osrs-parchment block text-[13px] font-semibold">👥 {t("Teams")}</span>
            <span className="text-osrs-parchment-dark/55 block text-[11px]">
              {isRace ? t("Team standings & top players") : t("Standings, loot & top contributors")}
            </span>
          </button>
        )}
        {showTeams && standings.length > 0 && (
          <button
            type="button"
            onClick={() =>
              nav.push({
                name: "event-team",
                id: eventId,
                teamId: event.viewer?.team_id ?? standings[0]!.id,
              })
            }
            className="border-osrs-bronze/30 bg-osrs-surface-1/70 hover:border-osrs-gold/60 rounded-lg border px-3 py-2 text-left transition-colors"
          >
            <span className="text-osrs-parchment block text-[13px] font-semibold">
              🛡️ {event.viewer?.team_id ? t("My team") : t("Top team")}
            </span>
            <span className="text-osrs-parchment-dark/55 block text-[11px]">
              {isRace ? t("Roster & who has gained") : t("Roster, items earned & progress")}
            </span>
          </button>
        )}
      </div>

      {pot && pot.enabled && (
        <PrizePotPanel pot={pot} actions={potActions} onChanged={loadPot} openLink={openLink} />
      )}

      <EventClanPointsCard data={clanPoints} competition={isRace} unit={gainUnit(event.kind)} />

      {canManage && pendingCount > 0 && (
        <button
          onClick={() => nav.push({ name: "event-review", id: eventId })}
          className="border-osrs-gold/40 bg-osrs-surface-1/70 hover:border-osrs-gold flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors"
        >
          <span aria-hidden className="text-lg">
            🔍
          </span>
          <span className="min-w-0 flex-1">
            <span className="text-osrs-parchment block text-[13px] font-semibold">
              {t.plural(
                pendingCount,
                "{count} completion awaiting review",
                "{count} completions awaiting review",
              )}
            </span>
            <span className="text-osrs-parchment-dark/55 block text-[11.5px]">
              {t("Confirm or reject them before they count toward scores.")}
            </span>
          </span>
          <span className="bg-osrs-red/80 text-osrs-parchment shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums">
            {pendingCount}
          </span>
        </button>
      )}

      {event.status !== "past" && (
        <div className="border-osrs-bronze/20 bg-osrs-brown-dark/30 rounded border p-3">
          <h2 className="text-osrs-gold mb-2 text-sm font-semibold">{t("Participate")}</h2>
          {wholeClanRace ? (
            <p className="text-osrs-parchment-dark/70 text-sm">
              {t(
                "Every clan member is entered automatically — just play. Gains track live from the plugin and the WiseOldMan hiscores.",
              )}
            </p>
          ) : sessionToken ? (
            <EventJoinPanel
              event={event}
              players={me ? me.players.map((p) => ({ id: p.id, name: p.name })) : []}
              viewerGroupIds={me?.groups.map((g) => g.id) ?? []}
              join={(eventId, input) => joinEvent(eventId, input, sessionToken)}
              leave={(eventId, playerId) => leaveEvent(eventId, playerId, sessionToken)}
              onChanged={() => void load(true)}
            />
          ) : (
            <p className="text-osrs-parchment-dark/60 text-sm">
              {t("Approve the Discord sign-in prompt when launching the activity to join this event.")}
            </p>
          )}
        </div>
      )}

      {isRace && (
        <ActivityCompetitionBoard
          key={`race-${refreshKey}`}
          eventId={event.id}
          live={live}
          refreshKey={refreshKey}
          viewerPlayerIds={event.viewer?.player_ids_on_event ?? []}
          viewerTeamId={teamRace ? (event.viewer?.team_id ?? null) : null}
          teamCount={teamRace ? event.teams.length : undefined}
        />
      )}

      {isBoardGame && board && (
        <div>
          <h2 className="heading-rule text-osrs-gold mb-2 pb-1 text-base font-semibold">
            {t("Game board")}
          </h2>
          <EventBoardView
            key={`gameboard-${refreshKey}`}
            event={event}
            initialBoard={board}
            viewerTeamId={event.viewer?.team_id ?? null}
            leadership={event.leadership}
            viewerRole={event.viewer?.team_role ?? null}
            actions={boardActions}
            openLink={openLink}
          />
        </div>
      )}

      {isConquest && conquest && (
        <div>
          <h2 className="heading-rule text-osrs-gold mb-2 pb-1 text-base font-semibold">
            {t("Conquest map")}
          </h2>
          <ConquestView
            key={`conquest-${refreshKey}`}
            eventId={event.id}
            initial={conquest}
            live={live}
            viewerTeamId={event.viewer?.team_id ?? null}
            fetchMap={conquestFetchMap}
            fetchBattles={conquestFetchBattles}
            fetchTroops={conquestFetchTroops}
          />
        </div>
      )}

      {isLootSweep && lootSweep && (
        <div>
          <h2 className="heading-rule text-osrs-gold mb-2 pb-1 text-base font-semibold">
            Loot Sweep
          </h2>
          <LootSweepMatrix
            key={`loot-sweep-${refreshKey}`}
            eventId={event.id}
            initial={lootSweep}
            live={live}
            viewerTeamId={event.viewer?.team_id ?? null}
            fetchBoard={lootSweepFetchBoard}
            fetchReceipts={lootSweepFetchReceipts}
            stickyTop={0}
            onOpenPlayer={openPlayer}
            openLink={openLink}
          />
        </div>
      )}

      {event.bingo && (
        <BingoBoard
          key={`board-${refreshKey}`}
          board={event.bingo}
          teams={teamRefs}
          tasks={event.tasks}
          eventId={event.id}
          live={live}
          progress={event.progress}
          viewerTeamId={event.viewer?.team_id}
          fetchBreakdown={fetchBreakdown}
          fetchRequirements={fetchRequirements}
          solo={solo}
        />
      )}

      {/* The organisers keep the tasks to themselves (web112a). */}
      {event.tasks_hidden && <HiddenBoardNotice compact />}

      {/* Loot Sweep sets are shown by the matrix above, not as flat tasks; a
          race's one managed task is the race board; Conquest's tasks raise
          troops on the map (the site shows no task list for it either). */}
      {!isLootSweep && !isRace && !isConquest && shownTasks.length > 0 && (
        <div>
          <h2 className="heading-rule text-osrs-gold mb-2 pb-1 text-base font-semibold">{t("Tasks")}</h2>
          <EventTaskBoard
            key={`tasks-${refreshKey}`}
            tasks={shownTasks}
            teams={teamRefs}
            progress={event.progress}
            eventId={event.id}
            live={live}
            viewerTeamId={event.viewer?.team_id}
            fetchBreakdown={fetchBreakdown}
            fetchRequirements={fetchRequirements}
            difficulty={taskDifficulty}
            onDifficultyChange={setTaskDifficulty}
            eventKind={event.kind ?? "standard"}
            solo={solo}
            tabs={event.task_tabs}
            tab={taskTab}
            onTabChange={setTaskTab}
          />
        </div>
      )}

      {/* The centralized "where the points came from" timeline (web57a). */}
      {event.status !== "draft" && (event.teams.length > 0 || shownTasks.length > 0) && (
        <section>
          <h2 className="heading-rule text-osrs-gold mb-2 pb-1 text-base font-semibold">
            {isRace ? t("Bonus history") : t("Completion history")}
          </h2>
          <EventCompletionHistory
            eventId={event.id}
            teams={event.teams.map((team) => ({ id: team.id, name: team.name }))}
            taskTypes={shownTasks.map((task) => task.type)}
            fetchHistory={fetchHistory}
            openLink={openLink}
          />
        </section>
      )}
    </div>
  );
}
