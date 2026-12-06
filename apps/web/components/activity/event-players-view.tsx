"use client";

/**
 * Discord Activity mirror of the site's event Players tab: the shared
 * `EventPlayersView` (podium + GP + item strips + drill-down) wired to the
 * activity's bearer-token BFF and the in-app view stack (site links would
 * 404 inside the iframe).
 */
import { useCallback, useEffect, useState } from "react";
import type { EventPlayersResponse } from "@droptracker/api-types";
import { EventPlayersView, type PlayerDetailFetcher } from "@/components/event-players-view";
import { BackBar, ErrorNote, LoadingBlock } from "@/components/activity/bits";
import { ActivityCompetitionBoard } from "@/components/activity/competition-board";
import { isCompetitionKind } from "@/lib/competition";
import { eventPlayerDetail, eventPlayers } from "@/lib/activity/api";
import { useActivityAuth } from "@/lib/activity/auth-context";
import { useActivityNav } from "@/lib/activity/nav";
import { useT } from "@/lib/i18n/areas/activity";

export function ActivityEventPlayersView({ eventId }: { eventId: number }) {
  const t = useT();
  const nav = useActivityNav();
  const { sessionToken } = useActivityAuth();
  const [data, setData] = useState<EventPlayersResponse | null>(null);
  const [failed, setFailed] = useState<"missing" | "error" | null>(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setFailed(null);
    eventPlayers(eventId, sessionToken)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err: { status?: number }) => {
        if (!cancelled) setFailed(err?.status === 404 ? "missing" : "error");
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, sessionToken]);

  const fetchDetail: PlayerDetailFetcher = useCallback(
    (playerId) => eventPlayerDetail(eventId, playerId, sessionToken),
    [eventId, sessionToken],
  );
  const openPlayer = useCallback(
    (playerId: number) => nav.push({ name: "player", id: playerId }),
    [nav],
  );

  if (failed) {
    return (
      <div>
        <BackBar title={t("Players")} onBack={nav.pop} />
        <ErrorNote>
          {failed === "missing" ? t("This event doesn't exist.") : t("Couldn't load the players.")}
        </ErrorNote>
      </div>
    );
  }
  if (!data) {
    return (
      <div>
        <BackBar title={t("Players")} onBack={nav.pop} />
        <LoadingBlock rows={6} />
      </div>
    );
  }

  if (isCompetitionKind(data.event.kind)) {
    // SOTW/BOTW: the race standings ARE the players view (as on the site).
    return (
      <div>
        <BackBar title={t("Players — {name}", { name: data.event.name })} onBack={nav.pop} />
        <ActivityCompetitionBoard
          eventId={eventId}
          live={data.event.status === "active"}
          showRules={false}
        />
      </div>
    );
  }

  return (
    <div>
      <BackBar title={t("Players — {name}", { name: data.event.name })} onBack={nav.pop} />
      <EventPlayersView
        data={data}
        eventId={eventId}
        fetchDetail={fetchDetail}
        onOpenPlayer={openPlayer}
      />
    </div>
  );
}
