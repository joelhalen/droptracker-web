"use client";

/**
 * The rank/score chip strip that sits above an event's board — one chip per
 * team, best first, each opening that team's page.
 *
 * Shared by the site event page and the Discord Activity so clicking a team
 * means the same thing on both surfaces. It is deliberately NOT the board's
 * team picker: the chips on the bingo board and the loot-sweep matrix scope
 * what the board shows, and keep doing that. This strip navigates.
 */
import { useState } from "react";
import Link from "next/link";
import { formatEheHours, partialPoints, teamColorMap } from "@/lib/events";
import { isLargeField, TOP_TEAMS, topWithPinned } from "@/lib/event-scale";
import { useT } from "@/lib/i18n/areas/events";

type StandingsTeam = {
  id: number;
  name: string;
  score: number;
  /** Projected partial points (web169a); see `partialPoints`. */
  score_banked?: number;
  partial_projected?: number;
  color?: string | null;
  /** Roster total EHE; absent when the event keeps effort to its admins. */
  ehb_hours?: number;
  ehb_estimated_hours?: number;
};

export function EventStandingsStrip({
  eventId,
  teams,
  viewerTeamId,
  showPoints = true,
  onOpenTeam,
  solo = false,
}: {
  eventId: number;
  /** Pass the UNSORTED roster — fallback colors are index-based, so sorting
   * here (not upstream) keeps a team's color stable as ranks move. */
  teams: StandingsTeam[];
  viewerTeamId?: number | null;
  /** False when the event awards no points (see `eventUsesPoints`): the chips
   * drop the score and rank by EHE instead. */
  showPoints?: boolean;
  /** Discord Activity: swaps the site links for in-app view pushes. */
  onOpenTeam?: (teamId: number) => void;
  /** Free-for-all: every "team" is one player, so the copy says player. */
  solo?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const t = useT();
  if (teams.length === 0) return null;
  const teamColor = teamColorMap(teams);
  // Plain text, not the EHE HoverCard: the whole chip is a link, and a
  // tooltip trigger nested in it would fight the tap.
  const hasEhe = teams.some((team) => team.ehb_hours !== undefined);
  const standings = [...teams].sort((a, b) =>
    showPoints || !hasEhe ? b.score - a.score : (b.ehb_hours ?? 0) - (a.ehb_hours ?? 0),
  );

  // A big field (a free-for-all makes a team per entrant) shows the leaders
  // and the viewer's own place; the rest sit behind "show all".
  const large = isLargeField(standings.length);
  const shown =
    large && !showAll
      ? topWithPinned(standings, TOP_TEAMS, viewerTeamId)
      : standings.map((item, i) => ({ item, rank: i + 1, pinned: false }));
  const hidden = standings.length - shown.length;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {shown.map(({ item: team, rank, pinned }) => {
        const isViewer = viewerTeamId != null && team.id === viewerTeamId;
        const label = solo
          ? isViewer
            ? t("Open your player page — their drops and task progress")
            : t("Open {name} — their drops and task progress", { name: team.name })
          : isViewer
            ? t("Open your team page — roster, contributions and task progress")
            : t("Open {name} — roster, contributions and task progress", { name: team.name });
        const className = `border-osrs-bronze/30 bg-osrs-brown-dark/40 hover:border-osrs-gold/50 inline-flex items-center gap-1.5 rounded border px-2 py-1 text-xs transition-colors ${
          isViewer ? "border-osrs-gold/45" : ""
        } ${pinned ? "border-dashed" : ""}`;
        const body = (
          <>
            <span className="text-osrs-parchment-dark/50 tabular-nums">#{rank}</span>
            <span
              className="inline-block size-2 shrink-0 rounded-full"
              style={{ backgroundColor: teamColor.get(team.id) }}
              aria-hidden
            />
            <span
              className={
                isViewer ? "text-osrs-gold-bright font-medium" : "text-osrs-parchment-dark/85"
              }
            >
              {team.name}
            </span>
            {isViewer && <span className="text-osrs-gold/70">{t("(yours)")}</span>}
            {showPoints && <StripScore team={team} />}
            {team.ehb_hours !== undefined && (
              <span
                className={`tabular-nums ${
                  showPoints ? "text-osrs-parchment-dark/55" : "text-osrs-gold"
                }`}
              >
                {showPoints && (
                  <span aria-hidden className="text-osrs-parchment-dark/30 mr-1.5">
                    ·
                  </span>
                )}
                {formatEheHours(team.ehb_hours, (team.ehb_estimated_hours ?? 0) > 0, t)}{" "}
                <span className="text-[10px]">EHE</span>
              </span>
            )}
          </>
        );
        return onOpenTeam ? (
          <button
            key={team.id}
            type="button"
            onClick={() => onOpenTeam(team.id)}
            title={label}
            className={className}
          >
            {body}
          </button>
        ) : (
          <Link
            key={team.id}
            href={`/events/${eventId}/teams/${team.id}`}
            title={label}
            className={className}
          >
            {body}
          </Link>
        );
      })}
      {large && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="text-osrs-gold/80 hover:text-osrs-gold-bright px-1 text-xs"
        >
          {showAll
            ? t("Show fewer")
            : solo
              ? t("+{hidden} more · show all {total} players", {
                  hidden: hidden.toLocaleString(),
                  total: standings.length.toLocaleString(),
                })
              : t("+{hidden} more · show all {total} teams", {
                  hidden: hidden.toLocaleString(),
                  total: standings.length.toLocaleString(),
                })}
        </button>
      )}
    </div>
  );
}

/** The chip's score, with projected partial points (web169a): a tooltip when
 * they are folded in, a dimmer `+N` beside it when shown separately. */
function StripScore({ team }: { team: StandingsTeam }) {
  const t = useT();
  const partial = partialPoints(team, t);
  return (
    <span className="text-osrs-gold tabular-nums" title={partial?.title}>
      {team.score.toLocaleString()}
      {partial?.separate && (
        <span className="text-osrs-gold/60 ml-0.5">+{partial.projected.toLocaleString()}</span>
      )}
    </span>
  );
}
