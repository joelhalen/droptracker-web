"use client";

/** SOTW/BOTW standings (web105a): individuals ranked by gained (or combined
 * points), bonus points alongside, WOM-only participants greyed. Rows with
 * bonus state expand into the auditable award log (fetched on demand). Live:
 * refetches the board on event SSE frames.
 *
 * A TEAM race adds the team table above the player table (ranked by the
 * team's summed or per-member score), a team column, and a team filter.
 *
 * Shared with the Discord Activity: data transport and navigation are
 * injectable (`fetchBoard` / `fetchPlayer`, `onOpenPlayer` / `onOpenTeam`) —
 * the site defaults to its cookie BFF and plain links, which would leave the
 * iframe. */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import type {
  CompetitionPlayerDetail,
  CompetitionStandingRow,
  CompetitionTeamStanding,
  EventCompetitionBoard,
  RealtimeEvent,
} from "@droptracker/api-types";
import { ToggleChip } from "@droptracker/ui";
import { bossDisplayName, formatGained, isTeamRace, scoreText, teamScoreText } from "@/lib/competition";
import { teamColorMap } from "@/lib/events";
import { useEventStream } from "@/lib/use-event-stream";
import { EmptyState, RankMedal } from "@/components/ui";
import { CompetitionBreakdown, hasBossBreakdown, hasBreakdown } from "@/components/competition-breakdown";
import type { Translator } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";

const REFETCH_KINDS = new Set(["competition", "revoke", "recompute", "ended"]);

type BoardFetcher = () => Promise<EventCompetitionBoard | null>;
type PlayerFetcher = (playerId: number) => Promise<CompetitionPlayerDetail | null>;

async function siteBoard(eventId: number): Promise<EventCompetitionBoard | null> {
  const res = await fetch(`/api/events/${eventId}/competition`);
  return res.ok ? ((await res.json()) as EventCompetitionBoard) : null;
}

async function sitePlayer(eventId: number, playerId: number): Promise<CompetitionPlayerDetail | null> {
  const res = await fetch(`/api/events/${eventId}/competition/players/${playerId}`);
  return res.ok ? ((await res.json()) as CompetitionPlayerDetail) : null;
}

/** A player's in-flight bonus meters: the rules that track progress toward a
 * threshold (task / milestone) and have moved at all. Discrete rules
 * (pet, fast kill) never carry `need`, so they never show a meter. */
function bonusProgressSlots(row: CompetitionStandingRow) {
  const out: { ruleId: number; progress: number; need: number; awarded: number }[] = [];
  for (const [key, slot] of Object.entries(row.bonus ?? {})) {
    const need = slot.need ?? 0;
    const progress = slot.progress ?? 0;
    if (need <= 0 || progress <= 0) continue;
    out.push({ ruleId: Number(key), progress, need, awarded: slot.awarded });
  }
  return out.sort((a, b) => a.ruleId - b.ruleId);
}

/** A player's kills per boss, in the race's order ("Vardorvis 120"), for a
 * multi-boss race's expanded row. Kills with no boss on record trail as
 * "Other". */
function bossSplit(
  row: CompetitionStandingRow,
  npcs: string[],
  t: Translator,
): { label: string; value: number }[] {
  const by = row.by_npc ?? {};
  const out = npcs
    .map((npc) => ({ label: bossDisplayName(npc).replace(/\b\w/g, (c) => c.toUpperCase()), value: by[npc] ?? 0 }))
    .filter((p) => p.value > 0);
  const other = row.gained - out.reduce((a, p) => a + p.value, 0);
  if (other > 0) out.push({ label: t("Other"), value: other });
  return out;
}

/** One line per distinct award in the drill-in, instead of one line per
 * ledger row: a 19-orb player reads "Awakener's orb ×19", not 19 rows of +1.
 * Capped (uncounted) rows stay their own struck-through line. */
function groupAwards(awards: CompetitionPlayerDetail["awards"], t: Translator) {
  const groups = new Map<
    string,
    { label: string; counted: boolean; count: number; points: number; contribution: number; progress: boolean }
  >();
  for (const a of awards) {
    const progress = a.contribution != null && a.points === 0;
    const label = a.label ?? t("Bonus award");
    const key = `${a.rule_id}|${label}|${a.counted}|${progress}`;
    const g = groups.get(key) ?? { label, counted: a.counted, count: 0, points: 0, contribution: 0, progress };
    g.count += 1;
    g.points += a.points;
    g.contribution += a.contribution ?? 0;
    groups.set(key, g);
  }
  return [...groups.values()];
}

/** Team id → accent, stable across re-ranks (palette by id order, like every
 * other team surface's unsorted roster). */
function teamAccents(teams: CompetitionTeamStanding[] | undefined): Map<number, string> {
  const byId = [...(teams ?? [])].sort((a, b) => a.team_id - b.team_id);
  return teamColorMap(byId.map((t) => ({ id: t.team_id, color: t.color ?? null })));
}

function TeamDot({ color }: { color: string | undefined }) {
  if (!color) return null;
  return (
    <span
      aria-hidden
      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: color }}
    />
  );
}

export function CompetitionStandings({
  eventId,
  initial,
  live,
  viewerPlayerIds = [],
  viewerTeamId = null,
  fetchBoard,
  fetchPlayer,
  onOpenPlayer,
  onOpenTeam,
  teamId = null,
  exportable = true,
}: {
  eventId: number;
  initial: EventCompetitionBoard;
  live: boolean;
  /** A team page: show only this team's players (no team table/filter). */
  teamId?: number | null;
  /** The signed-in viewer's claimed players — their rows get the accent. */
  viewerPlayerIds?: number[];
  /** Team race: the viewer's team, accented in the team table. */
  viewerTeamId?: number | null;
  /** Discord Activity: bearer-token transports (defaults: the site BFF). */
  fetchBoard?: BoardFetcher;
  fetchPlayer?: PlayerFetcher;
  /** Discord Activity: in-app view pushes instead of site links. */
  onOpenPlayer?: (playerId: number) => void;
  onOpenTeam?: (teamId: number) => void;
  /** The breakdown's CSV download (the Activity iframe can't save files). */
  exportable?: boolean;
}) {
  const t = useT();
  const [board, setBoard] = useState(initial);
  useEffect(() => setBoard(initial), [initial]);
  // Rule id -> its sentence, so a meter can say what it is a meter FOR.
  const ruleLabels = new Map(board.competition.bonus_rules.map((r) => [r.id, r.label]));
  const [expanded, setExpanded] = useState<number | null>(null);
  const [details, setDetails] = useState<Record<number, CompetitionPlayerDetail | "loading">>({});
  const [teamFilter, setTeamFilter] = useState<number | null>(null);
  const [view, setView] = useState<"standings" | "breakdown">("standings");
  const [allAwards, setAllAwards] = useState(false);
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadBoard = useCallback<BoardFetcher>(
    () => (fetchBoard ? fetchBoard() : siteBoard(eventId)),
    [fetchBoard, eventId],
  );
  const loadPlayer = useCallback<PlayerFetcher>(
    (pid) => (fetchPlayer ? fetchPlayer(pid) : sitePlayer(eventId, pid)),
    [fetchPlayer, eventId],
  );

  const scheduleRefetch = useCallback(() => {
    if (refetchTimer.current) return; // trailing-edge debounce
    refetchTimer.current = setTimeout(async () => {
      refetchTimer.current = null;
      try {
        const next = await loadBoard();
        if (next) setBoard(next);
      } catch {
        /* next frame retries */
      }
    }, 1500);
  }, [loadBoard]);

  const onFrame = useCallback(
    (frame: RealtimeEvent) => {
      if (frame.type !== "event_update") return;
      const kind = (frame.data as { kind?: string }).kind;
      if (kind && REFETCH_KINDS.has(kind)) scheduleRefetch();
    },
    [scheduleRefetch],
  );
  useEventStream(live ? [`event:${eventId}`] : [], onFrame);
  useEffect(
    () => () => {
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
    },
    [],
  );

  const { competition } = board;
  const teamRace = isTeamRace(competition) && (board.teams?.length ?? 0) > 0;
  const accents = useMemo(() => teamAccents(board.teams), [board.teams]);
  const activeFilter = teamId ?? teamFilter;
  const standings = useMemo(
    () =>
      teamRace && activeFilter != null
        ? board.standings.filter((r) => r.team_id === activeFilter)
        : board.standings,
    [board.standings, activeFilter, teamRace],
  );
  // The team table and filter belong to the whole-race view only.
  const showTeams = teamRace && teamId == null;
  const metricKind = competition.metric.kind;
  const rankingMode = competition.ranking.mode;
  const pointsMode = rankingMode === "points";
  const hasBonuses = competition.bonus_rules.length > 0;
  const showTeamColumn = showTeams;
  const raceNpcs = competition.metric.npcs ?? [];
  const splitBosses = hasBossBreakdown(board);
  const breakdownOn = hasBreakdown(board) && view === "breakdown";
  const columns = 3 + (showTeamColumn ? 1 : 0) + (hasBonuses ? 1 : 0) + (pointsMode ? 1 : 0);

  const toggleRow = (row: CompetitionStandingRow) => {
    if (!row.registered || row.player_id == null) return;
    const pid = row.player_id;
    if (expanded === pid) {
      setExpanded(null);
      return;
    }
    setExpanded(pid);
    setAllAwards(false);
    if (!details[pid]) {
      const empty = { event_id: eventId, player_id: pid, row: null, awards: [] };
      setDetails((d) => ({ ...d, [pid]: "loading" }));
      loadPlayer(pid)
        .then((detail) => setDetails((d) => ({ ...d, [pid]: detail ?? empty })))
        .catch(() => setDetails((d) => ({ ...d, [pid]: empty })));
    }
  };

  const playerName = (row: CompetitionStandingRow): ReactNode => {
    if (!(row.registered && row.player_id != null)) {
      return (
        <span className="text-osrs-parchment">
          {row.player_name}
          <span className="border-osrs-bronze/40 text-osrs-parchment-dark/60 ml-1.5 rounded border px-1 py-px text-[10px] uppercase">
            WOM
          </span>
        </span>
      );
    }
    const pid = row.player_id;
    if (onOpenPlayer) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenPlayer(pid);
          }}
          className="text-osrs-parchment hover:text-osrs-gold-bright text-left"
        >
          {row.player_name}
        </button>
      );
    }
    return (
      <Link
        href={`/players/${pid}` as Route}
        onClick={(e) => e.stopPropagation()}
        className="text-osrs-parchment hover:text-osrs-gold-bright"
      >
        {row.player_name}
      </Link>
    );
  };

  if (!board.standings.length && !teamRace) {
    return (
      <EmptyState
        title={board.status === "draft" ? t("Standings appear when the race starts.") : t("No gains yet")}
        hint={
          board.status === "draft" ? undefined : t("The first tracked kill or XP drop opens the board.")
        }
      />
    );
  }

  const viewSwitch = hasBreakdown(board) && (
    <div className="flex gap-1" role="group" aria-label={t("Standings view")}>
      <ToggleChip shape="tab" active={view === "standings"} onClick={() => setView("standings")}>
        {t("Standings")}
      </ToggleChip>
      <ToggleChip shape="tab" active={view === "breakdown"} onClick={() => setView("breakdown")}>
        {t("Breakdown")}
      </ToggleChip>
    </div>
  );

  if (breakdownOn) {
    return (
      <div className="space-y-3">
        {viewSwitch}
        <CompetitionBreakdown board={board} accents={accents} teamId={teamId} exportable={exportable} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {viewSwitch}
      {showTeams && (
        <CompetitionTeamTable
          board={board}
          accents={accents}
          viewerTeamId={viewerTeamId}
          selected={teamFilter}
          onSelect={(id) => setTeamFilter((cur) => (cur === id ? null : id))}
          eventId={eventId}
          onOpenTeam={onOpenTeam}
        />
      )}

      {showTeams && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("Filter players by team")}>
          <ToggleChip active={teamFilter == null} onClick={() => setTeamFilter(null)}>
            {t("All players")}
          </ToggleChip>
          {(board.teams ?? []).map((team) => (
            <ToggleChip
              key={team.team_id}
              active={teamFilter === team.team_id}
              onClick={() => setTeamFilter((cur) => (cur === team.team_id ? null : team.team_id))}
              className="inline-flex items-center gap-1.5"
            >
              <TeamDot color={accents.get(team.team_id)} />
              {team.name}
            </ToggleChip>
          ))}
        </div>
      )}

      {standings.length === 0 ? (
        <EmptyState
          title={
            board.status === "draft"
              ? t("Standings appear when the race starts.")
              : activeFilter != null
                ? t("Nobody on this team has gained yet")
                : t("No gains yet")
          }
        />
      ) : (
        <div className="border-osrs-bronze/30 overflow-x-auto rounded border">
          <table className="w-full min-w-[26rem] text-sm">
            <thead>
              <tr className="border-osrs-bronze/30 text-osrs-parchment-dark/60 border-b text-left text-xs">
                <th className="w-12 px-2.5 py-2 font-normal">#</th>
                <th className="px-2.5 py-2 font-normal">{t("Player")}</th>
                {showTeamColumn && <th className="px-2.5 py-2 font-normal">{t("Team")}</th>}
                <th className="px-2.5 py-2 text-right font-normal">
                  {metricKind === "skill" ? t("XP gained") : t("KC gained")}
                </th>
                {hasBonuses && <th className="px-2.5 py-2 text-right font-normal">{t("Bonus")}</th>}
                {pointsMode && <th className="px-2.5 py-2 text-right font-normal">{t("Points")}</th>}
              </tr>
            </thead>
            <tbody>
              {standings.map((row) => {
                const isViewer = row.player_id != null && viewerPlayerIds.includes(row.player_id);
                // Expandable on any bonus STATE, not just points scored: a
                // player three items into a five-item set has earned nothing
                // yet and is exactly the person who wants to see the meter.
                const inFlight = bonusProgressSlots(row);
                const split = splitBosses ? bossSplit(row, raceNpcs, t) : [];
                const expandable =
                  row.registered &&
                  row.player_id != null &&
                  (row.bonus_points > 0 || inFlight.length > 0 || split.length > 1);
                const isOpen = expanded != null && expanded === row.player_id;
                const detail = row.player_id != null ? details[row.player_id] : undefined;
                return (
                  <RowGroup key={`${row.player_id ?? "wom"}-${row.wom_player_id ?? row.rank}`}>
                    <tr
                      onClick={expandable ? () => toggleRow(row) : undefined}
                      className={`border-osrs-bronze/15 border-b last:border-b-0 ${
                        row.registered ? "" : "opacity-50"
                      } ${isViewer ? "bg-osrs-brown-dark/50" : ""} ${
                        expandable ? "hover:bg-osrs-brown-dark/40 cursor-pointer" : ""
                      }`}
                    >
                      <td className="px-2.5 py-2">
                        <RankMedal rank={row.rank} />
                      </td>
                      <td className="px-2.5 py-2">{playerName(row)}</td>
                      {showTeamColumn && (
                        <td className="text-osrs-parchment-dark/80 px-2.5 py-2">
                          {row.team_name ? (
                            <span className="inline-flex items-center gap-1.5">
                              <TeamDot
                                color={row.team_id != null ? accents.get(row.team_id) : undefined}
                              />
                              {row.team_name}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                      )}
                      <td className="text-osrs-parchment px-2.5 py-2 text-right tabular-nums">
                        {formatGained(row.gained, metricKind, t)}
                      </td>
                      {hasBonuses && (
                        <td className="text-osrs-parchment-dark/80 px-2.5 py-2 text-right tabular-nums">
                          {row.bonus_points > 0
                            ? `+${row.bonus_points.toLocaleString("en-US")}`
                            : "—"}
                          {expandable && (
                            <span className="text-osrs-parchment-dark/40 ml-1 text-[10px]">
                              {isOpen ? "▲" : "▼"}
                            </span>
                          )}
                        </td>
                      )}
                      {pointsMode && (
                        <td className="text-osrs-gold-bright px-2.5 py-2 text-right font-medium tabular-nums">
                          {row.points.toLocaleString("en-US")}
                        </td>
                      )}
                    </tr>
                    {isOpen && (
                      <tr className="border-osrs-bronze/15 bg-osrs-brown-dark/30 border-b">
                        <td colSpan={columns} className="px-4 py-2.5">
                          {split.length > 0 && (
                            <ul className="mb-2.5 flex flex-wrap gap-1.5 text-xs" aria-label={t("Kills by boss")}>
                              {split.map((p) => (
                                <li
                                  key={p.label}
                                  className="border-osrs-bronze/30 text-osrs-parchment-dark/80 rounded border px-2 py-0.5"
                                >
                                  {p.label}{" "}
                                  <span className="text-osrs-parchment tabular-nums">
                                    {p.value.toLocaleString("en-US")}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                          {inFlight.length > 0 && (
                            <ul className="mb-2 space-y-1.5 text-xs">
                              {inFlight.map(({ ruleId, progress, need, awarded }) => (
                                <li key={`p-${ruleId}`}>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-osrs-parchment-dark/70">
                                      {ruleLabels.get(ruleId) ?? t("Bonus")}
                                    </span>
                                    <span className="text-osrs-parchment-dark/50 shrink-0 tabular-nums">
                                      {Math.min(progress, need).toLocaleString("en-US")} /{" "}
                                      {need.toLocaleString("en-US")}
                                      {awarded > 0 ? ` · ${t("{count} earned", { count: awarded })}` : ""}
                                    </span>
                                  </div>
                                  <div className="bg-osrs-brown-dark/70 mt-1 h-1 overflow-hidden rounded">
                                    <div
                                      className="bg-osrs-gold h-full"
                                      style={{
                                        width: `${Math.min(100, Math.round((progress / need) * 100))}%`,
                                      }}
                                    />
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                          {detail === "loading" || detail === undefined ? (
                            <p className="text-osrs-parchment-dark/50 text-xs">{t("Loading awards…")}</p>
                          ) : detail.awards.length ? (
                            <>
                              <ul className="space-y-1 text-xs">
                                {(allAwards
                                  ? detail.awards.map((a) => ({
                                      label: a.label ?? t("Bonus award"),
                                      counted: a.counted,
                                      count: 1,
                                      points: a.points,
                                      contribution: a.contribution ?? 0,
                                      progress: a.contribution != null && a.points === 0,
                                    }))
                                  : groupAwards(detail.awards, t)
                                ).map((g, i) => (
                                  <li key={i} className="flex items-center justify-between gap-2">
                                    <span
                                      className={
                                        g.counted
                                          ? "text-osrs-parchment-dark/80"
                                          : "text-osrs-parchment-dark/40 line-through"
                                      }
                                    >
                                      {g.label}
                                      {g.count > 1 && (
                                        <span className="text-osrs-parchment-dark/50 ml-1 tabular-nums">
                                          ×{g.count}
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-osrs-green shrink-0 tabular-nums">
                                      {/* A task rule's row is progress, not a
                                          payout — it pays at the rule level,
                                          shown in the meter above. Printing
                                          "+0 pts" on every drop would read as
                                          a bug. */}
                                      {g.progress
                                        ? `+${g.contribution.toLocaleString("en-US")}`
                                        : t("+{points} pts", { points: g.points.toLocaleString("en-US") })}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                              {detail.awards.length > groupAwards(detail.awards, t).length && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setAllAwards((v) => !v);
                                  }}
                                  className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright mt-1.5 text-[11px] underline-offset-2 hover:underline"
                                >
                                  {allAwards
                                    ? t("Group identical awards")
                                    : t("Show all {count} awards", { count: detail.awards.length })}
                                </button>
                              )}
                            </>
                          ) : (
                            <p className="text-osrs-parchment-dark/50 text-xs">{t("No bonus awards yet.")}</p>
                          )}
                        </td>
                      </tr>
                    )}
                  </RowGroup>
                );
              })}
            </tbody>
          </table>
          <p className="text-osrs-parchment-dark/40 border-osrs-bronze/20 border-t px-2.5 py-1.5 text-[11px]">
            {t.plural(board.totals.participants, "{count} player", "{count} players")} ·{" "}
            {t("{amount} gained", { amount: formatGained(board.totals.gained, metricKind, t) })}
            {hasBonuses
              ? ` · ${t("{points} bonus pts", { points: board.totals.bonus_points.toLocaleString("en-US") })}`
              : ""}
            {board.finalized ? ` · ${t("final")}` : ""}
            {competition.wom
              ? ` · ${t("greyed rows are WiseOldMan participants without a DropTracker account")}`
              : ""}
          </p>
        </div>
      )}
    </div>
  );
}

/** Fragment wrapper so an expanded row's pair stays keyed together. */
function RowGroup({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** A team race's team table: ranked score (worded), gained, members, and
 * each team's top player. A row click filters the player table below; the
 * team name opens the team's page. */
function CompetitionTeamTable({
  board,
  accents,
  viewerTeamId,
  selected,
  onSelect,
  eventId,
  onOpenTeam,
}: {
  board: EventCompetitionBoard;
  accents: Map<number, string>;
  viewerTeamId: number | null;
  selected: number | null;
  onSelect: (teamId: number) => void;
  eventId: number;
  onOpenTeam?: (teamId: number) => void;
}) {
  const t = useT();
  const { competition } = board;
  const teams = board.teams ?? [];
  const averaging = competition.team_scoring === "average";
  const metricKind = competition.metric.kind;
  const mode = competition.ranking.mode;
  return (
    <div className="border-osrs-bronze/30 overflow-x-auto rounded border">
      <table className="w-full min-w-[24rem] text-sm">
        <thead>
          <tr className="border-osrs-bronze/30 text-osrs-parchment-dark/60 border-b text-left text-xs">
            <th className="w-12 px-2.5 py-2 font-normal">#</th>
            <th className="px-2.5 py-2 font-normal">{t("Team")}</th>
            <th className="px-2.5 py-2 text-right font-normal">
              {averaging ? t("Per member") : mode === "points" ? t("Points") : t("Gained")}
            </th>
            {averaging && <th className="px-2.5 py-2 text-right font-normal">{t("Total")}</th>}
            <th className="px-2.5 py-2 text-right font-normal">{t("Members")}</th>
            <th className="hidden px-2.5 py-2 font-normal sm:table-cell">{t("Top player")}</th>
          </tr>
        </thead>
        <tbody>
          {teams.map((team) => {
            const mine = viewerTeamId != null && viewerTeamId === team.team_id;
            const isSelected = selected === team.team_id;
            return (
              <tr
                key={team.team_id}
                onClick={() => onSelect(team.team_id)}
                aria-selected={isSelected}
                className={`border-osrs-bronze/15 hover:bg-osrs-brown-dark/40 cursor-pointer border-b last:border-b-0 ${
                  isSelected ? "bg-osrs-brown-dark/60" : mine ? "bg-osrs-brown-dark/40" : ""
                }`}
              >
                <td className="px-2.5 py-2">
                  <RankMedal rank={team.rank} />
                </td>
                <td className="px-2.5 py-2">
                  <span className="inline-flex items-center gap-1.5">
                    <TeamDot color={accents.get(team.team_id)} />
                    {onOpenTeam ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTeam(team.team_id);
                        }}
                        className="text-osrs-parchment hover:text-osrs-gold-bright text-left font-medium"
                      >
                        {team.name}
                      </button>
                    ) : (
                      <Link
                        href={`/events/${eventId}/teams/${team.team_id}` as Route}
                        onClick={(e) => e.stopPropagation()}
                        className="text-osrs-parchment hover:text-osrs-gold-bright font-medium"
                      >
                        {team.name}
                      </Link>
                    )}
                    {mine && (
                      <span className="text-osrs-gold-bright text-[10px] uppercase">{t("your team")}</span>
                    )}
                  </span>
                </td>
                <td className="text-osrs-gold-bright px-2.5 py-2 text-right font-medium tabular-nums">
                  {team.score_text ?? teamScoreText(team.score, competition, t)}
                </td>
                {averaging && (
                  <td className="text-osrs-parchment-dark/80 px-2.5 py-2 text-right tabular-nums">
                    {scoreText(team.total, mode, metricKind, t)}
                  </td>
                )}
                <td className="text-osrs-parchment-dark/80 px-2.5 py-2 text-right tabular-nums">
                  {team.active}/{team.members}
                </td>
                <td className="text-osrs-parchment-dark/80 hidden px-2.5 py-2 sm:table-cell">
                  {team.top_player
                    ? `${team.top_player.player_name} · ${scoreText(team.top_player.value, mode, metricKind, t)}`
                    : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-osrs-parchment-dark/40 border-osrs-bronze/20 border-t px-2.5 py-1.5 text-[11px]">
        {averaging
          ? t("Teams rank by their total divided by everyone who has been on the team. Members shows who has gained anything out of the whole roster. Tap a team to filter the players below.")
          : t("Teams rank by everything their members gained. Members shows who has gained anything out of the whole roster. Tap a team to filter the players below.")}
      </p>
    </div>
  );
}

/** Top-3 chips — the compact strip above the page. Teams on a team race,
 * players otherwise. */
export function CompetitionTopStrip({ board }: { board: EventCompetitionBoard }) {
  const t = useT();
  const metricKind = board.competition.metric.kind;
  const mode = board.competition.ranking.mode;
  if (isTeamRace(board.competition) && board.teams?.length) {
    const accents = teamAccents(board.teams);
    return (
      <ol className="flex flex-wrap gap-2">
        {board.teams.slice(0, 3).map((team) => (
          <li
            key={team.team_id}
            className="border-osrs-bronze/40 bg-osrs-brown-dark/50 flex items-center gap-2 rounded border px-2.5 py-1.5 text-sm"
          >
            <RankMedal rank={team.rank} />
            <TeamDot color={accents.get(team.team_id)} />
            <span className="text-osrs-parchment">{team.name}</span>
            <span className="text-osrs-gold-bright tabular-nums">
              {team.score_text ?? teamScoreText(team.score, board.competition, t)}
            </span>
          </li>
        ))}
      </ol>
    );
  }
  const top = board.standings.slice(0, 3);
  if (!top.length) return null;
  return (
    <ol className="flex flex-wrap gap-2">
      {top.map((row) => (
        <li
          key={row.rank}
          className="border-osrs-bronze/40 bg-osrs-brown-dark/50 flex items-center gap-2 rounded border px-2.5 py-1.5 text-sm"
        >
          <RankMedal rank={row.rank} />
          <span className="text-osrs-parchment">{row.player_name}</span>
          <span className="text-osrs-gold-bright tabular-nums">
            {scoreText(mode === "points" ? row.points : row.gained, mode, metricKind, t)}
          </span>
        </li>
      ))}
    </ol>
  );
}
