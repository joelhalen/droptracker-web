import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { canAdminGroup, getUser } from "@/lib/auth";
import { emojiToText } from "@/lib/emoji-text";
import { BingoBoard } from "@/components/bingo-board";
import { EventBoardView } from "@/components/event-board-view";
import { ConquestView } from "@/components/conquest-view";
import { EventJoinPanel } from "@/components/event-join-panel";
import { EventStandingsStrip } from "@/components/event-standings-strip";
import { LadderStandings } from "@/components/luck-ladder-board";
import { LootRushStandings } from "@/components/loot-rush-board";
import { sourceNames } from "@/lib/loot-rush";
import { LightningRoundsCard } from "@/components/lightning-rounds-card";
import { LootSweepMatrix } from "@/components/loot-sweep-matrix";
import { EventTaskBoard } from "@/components/event-task-progress";
import { EventCompletionHistory } from "@/components/event-completion-history";
import { EventTeamsPanel } from "@/components/event-teams-panel";
import { HiddenBoardNotice } from "@/components/hidden-board-notice";
import { PrizePotPanel } from "@/components/prize-pot-panel";
import { EventClanPointsCard } from "@/components/event-clan-points-card";
import { gainUnit } from "@/lib/clan-points";
import { CompetitionBonusRulesCard } from "@/components/competition-bonus-rules-card";
import { CompetitionStandings, CompetitionTopStrip } from "@/components/competition-standings";
import { formatGained, isCompetitionKind, isTeamRace } from "@/lib/competition";
import { eventUsesPoints } from "@/lib/events";
import { isLargeField, isSoloEvent } from "@/lib/event-scale";
import { EmptyState, StatTile } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { publicEventTasks } from "@/lib/board-tasks";
import { EventPageHeader, loadEventForView } from "./_shared";

export const revalidate = 30;

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  try {
    const event = await api.event(Number(id));
    return { title: event.name, description: event.description && emojiToText(event.description) };
  } catch {
    const t = await getT();
    return { title: t("Event") };
  }
}

export default async function EventDetailPage({ params }: { params: Params }) {
  const { id } = await params;
  const t = await getT();
  const eventId = Number(id);
  if (!Number.isFinite(eventId)) notFound();
  const user = await getUser().catch(() => null);
  const loaded = await loadEventForView(eventId, user, `/events/${eventId}`);
  if ("denied" in loaded) return loaded.denied;
  const { event } = loaded;

  // Board-game events (web44a): the dice board replaces the bingo grid.
  const board =
    event.kind === "board_game" ? await api.eventBoard(eventId).catch(() => null) : null;

  // Loot Sweep events: the icon-grid collection race replaces the task list.
  // Not read when the board is hidden from this viewer (web112a) — the API
  // would refuse it, and the notice below stands in for it. (The board-game
  // read above stays: it comes back with its tiles blanked, so the track and
  // the pieces still draw.)
  const lootSweep =
    event.kind === "loot_sweep" && !event.tasks_hidden
      ? await api.eventLootSweep(eventId).catch(() => null)
      : null;

  // Conquest (web120a): the territory map replaces the task list. Its rules
  // hide themselves for a viewer the organisers keep tasks from (the API
  // blanks them), so the map is read either way.
  const conquest =
    event.kind === "conquest" ? await api.eventConquest(eventId).catch(() => null) : null;

  // SOTW/BOTW (web105a): the individual leaderboard replaces teams + tasks.
  const competition = isCompetitionKind(event.kind)
    ? await api.eventCompetition(eventId).catch(() => null)
    : null;

  // Prize pot (web52a): the "Who's bought in" panel — only when the event runs
  // a pot. Read-only on the public page (no actions).
  const pot = event.prize_pot?.enabled ? await api.eventPot(eventId).catch(() => null) : null;

  // Clan-point awards (web114a): what the event pays in clan points, and once
  // paid, who got what. The card renders nothing when no clan offers any.
  const clanPoints = await api.eventClanPoints(eventId).catch(() => null);
  const clanPointsPanel = (
    <EventClanPointsCard
      data={clanPoints}
      competition={isCompetitionKind(event.kind)}
      unit={gainUnit(event.kind)}
    />
  );

  const players = user ? user.players.map((p) => ({ id: p.id, name: p.name })) : null;

  // Only tasks actually on the board (a bingo cell, a board-game tile or a
  // team's drawn copy) are listed and counted; the rest can't be scored.
  const shownTasks = publicEventTasks(event, board?.tiles);

  // An all-zero-points event shows EHE where the score would be.
  const showPoints = eventUsesPoints(event);
  // Free-for-all (formation_mode "solo"): one team per entrant, so the page
  // says players and every list of teams goes compact past a dozen.
  const solo = isSoloEvent(event);

  const participatePanel = (
    <div>
      <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">{t("Participate")}</h2>
      <EventJoinPanel
        event={event}
        players={players}
        viewerGroupIds={user?.groups.map((g) => g.id) ?? []}
      />
    </div>
  );
  const teamsPanel = (
    <div>
      <h2 className="heading-rule text-osrs-gold mb-3 flex items-center justify-between pb-1 text-lg font-semibold">
        {solo ? t("Standings") : t("Teams")}
        {event.teams.length > 0 && (
          <a
            href={`/events/${event.id}/teams`}
            className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-xs font-normal"
          >
            {solo ? t("Full standings →") : t("View all →")}
          </a>
        )}
      </h2>
      {event.teams.length ? (
        <EventTeamsPanel
          eventId={event.id}
          teams={event.teams}
          progress={event.progress}
          taskCount={shownTasks.length}
          viewerTeamId={event.viewer?.team_id}
          viewerTeamRole={event.viewer?.team_role ?? null}
          canManage={event.can_manage}
          prizePot={event.prize_pot}
          showPoints={showPoints}
          solo={solo}
        />
      ) : (
        <EmptyState title={solo ? t("No players yet") : t("No teams yet")} />
      )}
    </div>
  );
  const potPanel =
    pot && pot.enabled ? (
      <div>
        <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">
          {t("Who's bought in")}
        </h2>
        <PrizePotPanel
          pot={pot}
          actions={null}
          collapseAfter={isCompetitionKind(event.kind) ? 8 : undefined}
        />
      </div>
    ) : null;
  const lootSweepBoard = lootSweep ? (
    <div>
      <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">{t("Loot Sweep")}</h2>
      <LootSweepMatrix
        eventId={event.id}
        initial={lootSweep}
        live={event.status === "active"}
        viewerTeamId={event.viewer?.team_id ?? null}
      />
    </div>
  ) : null;

  // Lightning rounds (web194a): any kind. The API sends only what this viewer
  // may know, so a failed read shows nothing rather than a hint.
  const lightningCard = (
    <LightningRoundsCard
      event={{ id: event.id, kind: event.kind, status: event.status, competition: event.competition }}
      data={event.status === "draft" ? null : await api.lightningRounds(eventId).catch(() => null)}
    />
  );

  if (event.kind === "luck_ladder") {
    const active = event.status === "active";
    const board = event.status === "draft" ? null : await api.luckLadder(eventId).catch(() => null);
    return (
      <div className="space-y-6">
        <EventPageHeader event={event} />
        {event.status === "draft" ? <p>{t("Standings will appear after the event starts.")}</p> : (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <LadderStandings key={eventId} board={board} active={active} />
            {active && participatePanel}
          </div>
        )}
      </div>
    );
  }

  if (event.kind === "loot_rush") {
    const active = event.status === "active";
    const data = event.status === "draft" ? null : await api.lootRush(eventId).catch(() => null);
    const [bosses, queue] = await Promise.all([
      data?.rules.sources.mode === "selected" || data?.rotation?.length
        ? api.platformBosses().then((result) => result.bosses).catch(() => [])
        : [],
      data && active && user && event.group_id != null && canAdminGroup(user, event.group_id)
        ? api.lootRushReviews(eventId).catch(() => null)
        : undefined,
    ]);
    return (
      <div className="space-y-6">
        <EventPageHeader event={event} />
        {lightningCard}
        {event.status === "draft" ? (
          <p>{t("Gold Rush standings will appear after the event starts.")}</p>
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <LootRushStandings
              key={event.id}
              active={active}
              board={data}
              sources={data ? sourceNames(data.rules.sources, bosses) : []}
              rotation={data?.rotation?.map(slot => ({
                start: slot.start, end: slot.end, names: sourceNames(slot.sources, bosses),
              }))}
              queue={queue}
            />
            {active && participatePanel}
          </div>
        )}
      </div>
    );
  }

  if (competition) {
    // SOTW/BOTW: the leaderboard IS the event, full width; participate +
    // scoring cards ride above it. A team race adds its team table (inside
    // the standings) and joins like any team event.
    const teamRace = isTeamRace(event.competition);
    const metricKind = competition.competition.metric.kind;
    return (
      <div className="space-y-8">
        <EventPageHeader event={event} />
        {lightningCard}

        {/* Two columns above the standings: the race (podium, live totals,
            how it's scored) on the left; taking part (join, clan points,
            the pot) in a narrow rail on the right. On a phone the columns
            dissolve (`contents`) and `order` puts joining right after the
            totals instead of below the long rule list. */}
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <div className="contents lg:block lg:min-w-0 lg:space-y-6">
            <div className="order-1 min-w-0 space-y-4 lg:order-none">
              <CompetitionTopStrip board={competition} />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <StatTile
                  label={t("Players")}
                  value={competition.totals.participants.toLocaleString("en-US")}
                />
                <StatTile
                  label={metricKind === "skill" ? t("XP gained") : t("Kills gained")}
                  value={formatGained(competition.totals.gained, metricKind).replace(
                    / (XP|KC)$/,
                    "",
                  )}
                />
                {competition.competition.bonus_rules.length > 0 ? (
                  <StatTile
                    label={t("Bonus points")}
                    value={competition.totals.bonus_points.toLocaleString("en-US")}
                  />
                ) : teamRace ? (
                  <StatTile label={t("Teams")} value={event.teams.length} />
                ) : null}
              </div>
            </div>
            <div className="order-3 min-w-0 lg:order-none">
              <CompetitionBonusRulesCard board={competition} wide />
            </div>
          </div>
          <div className="contents lg:block lg:min-w-0 lg:space-y-6">
            <div className="order-2 min-w-0 space-y-6 lg:order-none">
              <section className="border-osrs-gold/30 bg-osrs-brown-dark/30 rounded-lg border p-4">
                <h2 className="text-osrs-gold mb-3 text-base font-semibold">{t("Participate")}</h2>
                {teamRace || event.competition?.participation === "signup" ? (
                  <EventJoinPanel
                    event={event}
                    players={players}
                    viewerGroupIds={user?.groups.map((g) => g.id) ?? []}
                  />
                ) : (
                  <p className="text-osrs-parchment-dark/70 text-sm">
                    {t(
                      "Every clan member is entered automatically. Just play: gains track live from the plugin and the WiseOldMan hiscores.",
                    )}
                  </p>
                )}
              </section>
              {clanPointsPanel}
            </div>
            {potPanel && <div className="order-4 min-w-0 lg:order-none">{potPanel}</div>}
          </div>
        </div>

        <div>
          <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">{t("Standings")}</h2>
          <CompetitionStandings
            eventId={event.id}
            initial={competition}
            live={event.status === "active"}
            viewerPlayerIds={user?.players.map((p) => p.id) ?? []}
            viewerTeamId={event.viewer?.team_id ?? null}
          />
        </div>
        {event.status !== "draft" && (
          <section>
            <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">
              {t("Bonus history")}
            </h2>
            <p className="text-osrs-parchment-dark/60 mb-4 max-w-2xl text-sm">
              {t(
                "Every bonus award with its proof. Progress updates are hidden unless you turn them on.",
              )}
            </p>
            <EventCompletionHistory
              eventId={event.id}
              teams={event.teams.map((team) => ({ id: team.id, name: team.name }))}
              taskTypes={event.tasks.map((task) => task.type)}
            />
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <EventPageHeader event={event} />
      {lightningCard}

      {/* Standings above the board, matching the Activity: a chip per team,
          best first, each opening that team's page. The board's own team
          chips are a filter and stay one. */}
      {/* A large field already gets its leaderboard in the side panel; a
          second top-10 above the board would just repeat it. */}
      {!isLargeField(event.teams.length) && (
        <EventStandingsStrip
          eventId={event.id}
          teams={event.teams}
          viewerTeamId={event.viewer?.team_id ?? null}
          showPoints={showPoints}
          solo={solo}
        />
      )}

      {conquest ? (
        // Conquest: the map is the event, full width; the roster and
        // participate panels sit under it.
        <div className="space-y-8">
          <div>
            <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">
              {t("Conquest map")}
            </h2>
            <ConquestView
              eventId={event.id}
              initial={conquest}
              live={event.status === "active"}
              viewerTeamId={event.viewer?.team_id ?? null}
            />
          </div>
          <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3">
            {participatePanel}
            {teamsPanel}
            {potPanel}
            {clanPointsPanel}
          </div>
        </div>
      ) : lootSweep ? (
        // Loot Sweep: the board is data-dense, so it takes the FULL page width;
        // the roster/participate panels move up top instead of a right rail.
        <div className="space-y-8">
          <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3">
            {participatePanel}
            {teamsPanel}
            {potPanel}
            {clanPointsPanel}
          </div>
          {lootSweepBoard}
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-3">
          <section className="lg:col-span-2 space-y-8">
            {board && (
              <div>
                <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">
                  {t("Game board")}
                </h2>
                <EventBoardView
                  event={event}
                  initialBoard={board}
                  viewerTeamId={event.viewer?.team_id ?? null}
                  leadership={event.leadership}
                  viewerRole={event.viewer?.team_role ?? null}
                />
              </div>
            )}

            {event.bingo && (
              <div>
                <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">
                  {t("Bingo board")}
                </h2>
                <BingoBoard
                  board={event.bingo}
                  teams={event.teams.map((team) => ({ id: team.id, name: team.name, color: team.color }))}
                  tasks={event.tasks}
                  eventId={event.id}
                  live={event.status === "active"}
                  progress={event.progress}
                  viewerTeamId={event.viewer?.team_id}
                  solo={solo}
                />
              </div>
            )}

            {/* The organisers keep the tasks to themselves (web112a): no
                bingo/task panels arrived, so say why instead of "No tasks yet". */}
            {event.tasks_hidden && <HiddenBoardNotice />}

            {/* Loot Sweep sets are shown by the board above, not as flat tasks. */}
            {event.kind !== "loot_sweep" && !event.tasks_hidden && (
              <div>
                <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">
                  {t("Tasks")}
                </h2>
                {shownTasks.length ? (
                  <EventTaskBoard
                    tasks={shownTasks}
                    // Original (unsorted) team order — keeps per-team colors in
                    // sync with the bingo board's index-based palette.
                    teams={event.teams.map((team) => ({ id: team.id, name: team.name, color: team.color }))}
                    progress={event.progress}
                    eventId={event.id}
                    live={event.status === "active"}
                    viewerTeamId={event.viewer?.team_id}
                    eventKind={event.kind ?? "standard"}
                    solo={solo}
                    tabs={event.task_tabs}
                  />
                ) : (
                  <EmptyState title={t("No tasks yet")} />
                )}
              </div>
            )}
          </section>

          <aside className="space-y-8">
            {participatePanel}
            {teamsPanel}
            {potPanel}
            {clanPointsPanel}
          </aside>
        </div>
      )}

      {/* Centralized completion history — every task completion / point award
          in one auditable, filterable timeline (web57a). */}
      {event.status !== "draft" && (event.teams.length > 0 || shownTasks.length > 0) && (
        <section>
          <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">
            {t("Completion history")}
          </h2>
          <p className="text-osrs-parchment-dark/60 mb-4 max-w-2xl text-sm">
            {solo
              ? t(
                  "Every recorded task completion and the points it earned — who pulled it and when. GP/KC progress updates are folded away by default.",
                )
              : t(
                  "Every recorded task completion and the points it earned — who pulled it, for which team, and when. GP/KC progress updates are folded away by default.",
                )}
          </p>
          <EventCompletionHistory
            eventId={event.id}
            // Solo: each team is its player, so the team filter and column
            // would repeat the player name (and list hundreds of options).
            teams={solo ? [] : event.teams.map((team) => ({ id: team.id, name: team.name }))}
            taskTypes={shownTasks.map((task) => task.type)}
          />
        </section>
      )}
    </div>
  );
}
