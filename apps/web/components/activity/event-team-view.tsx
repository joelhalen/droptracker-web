"use client";

/**
 * Discord Activity mirror of the site's team detail page: the shared
 * `EventTeamView` (score/rank/loot header, items earned, task progress,
 * roster with contribution stats + GP, submission log) in read-only mode —
 * leadership/notification controls stay on the site, and links become
 * in-app view pushes.
 */
import { useCallback, useEffect, useState } from "react";
import type {
  EventCompetitionBoard,
  EventTeamDetail,
  LootSweepBoard,
} from "@droptracker/api-types";
import { EventTeamView } from "@/components/event-team-view";
import { CompetitionTeamView } from "@/components/competition-team-view";
import { useCompetitionTransports } from "@/components/activity/competition-board";
import { BackBar, ErrorNote, LoadingBlock } from "@/components/activity/bits";
import {
  eventTeam,
  eventTeamContributions,
  lootSweepBoard,
  lootSweepReceipts,
} from "@/lib/activity/api";
import { isCompetitionKind } from "@/lib/competition";
import { useActivityAuth } from "@/lib/activity/auth-context";
import { openExternal } from "@/lib/activity/discord-sdk";
import { useActivityNav } from "@/lib/activity/nav";
import { useT } from "@/lib/i18n/areas/activity";

export function ActivityEventTeamView({
  eventId,
  teamId,
}: {
  eventId: number;
  teamId: number;
}) {
  const t = useT();
  const nav = useActivityNav();
  const { sessionToken } = useActivityAuth();
  const [detail, setDetail] = useState<EventTeamDetail | null>(null);
  const [failed, setFailed] = useState<"missing" | "error" | null>(null);
  // SOTW/BOTW: a race team's page is the race (its board is loaded too).
  const race = useCompetitionTransports(eventId);
  const { fetchBoard: fetchRaceBoard } = race;
  const [board, setBoard] = useState<EventCompetitionBoard | null>(null);
  const isRace = detail != null && isCompetitionKind(detail.event.kind);
  useEffect(() => {
    if (!isRace) return;
    let cancelled = false;
    fetchRaceBoard()
      .then((b) => {
        if (!cancelled) setBoard(b);
      })
      .catch(() => {
        if (!cancelled) setFailed("error");
      });
    return () => {
      cancelled = true;
    };
  }, [isRace, fetchRaceBoard]);

  // Loot Sweep: the event's icon board, locked to this team, stands in for
  // the flat task bars. Bearer transports (cookies don't reach the iframe).
  const isLootSweep = detail?.event.kind === "loot_sweep" && !detail.tasks_hidden;
  const [sweep, setSweep] = useState<LootSweepBoard | null>(null);
  useEffect(() => {
    if (!isLootSweep) return;
    let cancelled = false;
    lootSweepBoard(eventId, sessionToken)
      .then((b) => {
        if (!cancelled) setSweep(b);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isLootSweep, eventId, sessionToken]);
  const sweepFetchBoard = useCallback(
    (id: number) => lootSweepBoard(id, sessionToken),
    [sessionToken],
  );
  const sweepFetchReceipts = useCallback(
    (id: number, taskId: number, item: string, group?: number) =>
      lootSweepReceipts(id, taskId, item, sessionToken, group),
    [sessionToken],
  );

  // The submission log paginates on its own, through the bearer-authed
  // activity BFF (the shared view's default cookie fetch can't work here).
  const loadContributions = useCallback(
    (page: number) => eventTeamContributions(eventId, teamId, page, sessionToken),
    [eventId, teamId, sessionToken],
  );

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setFailed(null);
    eventTeam(eventId, teamId, sessionToken)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((err: { status?: number }) => {
        if (!cancelled) setFailed(err?.status === 404 ? "missing" : "error");
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, teamId, sessionToken]);

  if (failed) {
    return (
      <div>
        <BackBar title={t("Team")} onBack={nav.pop} />
        <ErrorNote>
          {failed === "missing" ? t("This team doesn't exist.") : t("Couldn't load this team.")}
        </ErrorNote>
      </div>
    );
  }
  if (!detail || (isRace && !board)) {
    return (
      <div>
        <BackBar title={t("Team")} onBack={nav.pop} />
        <LoadingBlock rows={6} />
      </div>
    );
  }
  if (isRace && board) {
    return (
      <CompetitionTeamView
        detail={detail}
        board={board}
        live={detail.event.status === "active"}
        onBack={nav.pop}
        onOpenPlayer={race.onOpenPlayer}
        fetchBoard={race.fetchBoard}
        fetchPlayer={race.fetchPlayer}
      />
    );
  }

  return (
    <EventTeamView
      detail={detail}
      live={detail.event.status === "active"}
      readOnly
      onBack={nav.pop}
      onOpenPlayer={(playerId) => nav.push({ name: "player", id: playerId })}
      loadContributions={loadContributions}
      openLink={(url) => void openExternal(url)}
      lootSweep={
        sweep
          ? {
              board: sweep,
              fetchBoard: sweepFetchBoard,
              fetchReceipts: sweepFetchReceipts,
              stickyTop: 0,
            }
          : null
      }
    />
  );
}
