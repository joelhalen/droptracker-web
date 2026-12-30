"use client";

/**
 * Event-page "Teams" standings aside. Each team shows its rank, color, name,
 * player count, tasks done, and score. Rosters stay compact: small teams list
 * inline, but large teams (the clan-vs-clan case, 400+ members) collapse behind
 * a disclosure that reveals a searchable, paginated `EventMemberList` — so a
 * massive event no longer turns the page into an endless scroll.
 */
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  TEAM_MESSAGE_TOGGLE_KEYS,
  type EventMember,
  type EventPrizePotSummary,
  type EventProgress,
  type EventTaskProgressMode,
  type EventTeam,
  type EventTeamRole,
  type TeamMessageToggleKey,
} from "@droptracker/api-types";
import {
  getMyTeamNotifications,
  saveMyTeamNotifications,
} from "@/app/(site)/(public)/events/[id]/actions";
import { getErrorMessage } from "@/lib/errors";
import { entityPath } from "@/lib/slug";
import { teamColorMap } from "@/lib/events";
import { Button, StatTile } from "@/components/ui";
import { GpAmount } from "@/components/gp-amount";
import { LocalTime } from "@/components/local-time";
import { EventMemberList, SearchInput } from "@/components/event-member-list";
import { isLargeField, TOP_TEAMS, topWithPinned } from "@/lib/event-scale";
import { rsnIncludes } from "@/lib/rsn";
import { EheHoursChip, EheValue } from "@/components/event-ehe";
import { useT } from "@/lib/i18n/areas/events";
import { msg, rich, type Translator } from "@/lib/i18n";

/** Rosters up to this size render inline; larger ones collapse. */
const INLINE_MAX = 6;

/** Rows per page in the searchable full standings of a large field. */
const FULL_PAGE = 25;

/** One-line description of who's advertised to take the pot. */
function distributionHint(pot: EventPrizePotSummary, players: boolean, t: Translator): string {
  if (pot.distribution === "top_n" && pot.top_n > 1)
    return players
      ? t("Top {count} players split it", { count: pot.top_n })
      : t("Top {count} teams split it", { count: pot.top_n });
  if (pot.distribution === "custom_split")
    return players ? t("Split among the top players") : t("Split among the top teams");
  return t("Winner takes all");
}

function MemberRow({ m }: { m: EventMember }) {
  const t = useT();
  return (
    <li key={m.player_id} className="flex items-center justify-between gap-2">
      <Link
        href={entityPath("players", m.player_id, m.player_name)}
        className="hover:text-osrs-gold-bright min-w-0 truncate"
      >
        {m.player_name}
      </Link>
      <span className="text-osrs-parchment-dark/40 shrink-0">
        {/* EHE reads as "have they actually been playing this event", which is
            the question the roster prompts — so it wins the right-hand slot
            from the join date once there's any effort to show. */}
        {(m.effort_ehb ?? 0) > 0 ? (
          <EheHoursChip
            hours={m.effort_ehb}
            estimatedHours={m.effort_ehb_estimated}
            className="text-osrs-parchment-dark/70"
          />
        ) : (
          m.joined_at != null && (
            <>
              {rich(t, "joined <time/>", {
                time: () => <LocalTime unix={m.joined_at!} mode="date" />,
              })}
            </>
          )
        )}
      </span>
    </li>
  );
}

// ── Team channel notifications (web53a) ─────────────────────────────────────

/** Friendly labels for each notification a team's Discord channel can carry. */
const TEAM_TOGGLE_LABELS: Record<TeamMessageToggleKey, string> = {
  event_completion: msg("Task completions"),
  event_task_progress: msg("Task progress"),
  event_line: msg("Bingo lines"),
  event_blackout: msg("Blackouts"),
  event_lead_change: msg("Lead changes"),
  event_board_turn: msg("Board: dice rolls"),
  event_board_roll_prompt: msg("Board: roll prompts"),
  event_board_action: msg("Board: items & attacks"),
  event_conquest_alert: msg("Conquest: attack alerts"),
};

function allOn(): Record<TeamMessageToggleKey, boolean> {
  return Object.fromEntries(TEAM_MESSAGE_TOGGLE_KEYS.map((k) => [k, true])) as Record<
    TeamMessageToggleKey,
    boolean
  >;
}

/** Small modal where a captain (or event admin) tunes their team's
 * auto-provisioned Discord channel: which notifications post ("Send") and
 * which mention @TeamRole ("@ ping"). Seeds from the live effective state —
 * untouched knobs inherit the event's configured verbosity, and the save
 * sends ONLY what the user changed in this dialog, so everything else keeps
 * inheriting. */
function TeamNotificationsDialog({
  eventId,
  teamId,
  teamName,
  onClose,
}: {
  eventId: number;
  teamId: number;
  teamName: string;
  onClose: () => void;
}) {
  const t = useT();
  const [toggles, setToggles] = useState<Record<TeamMessageToggleKey, boolean>>(allOn);
  const [pings, setPings] = useState<Record<TeamMessageToggleKey, boolean>>(allOn);
  const [taskProgress, setTaskProgress] = useState<EventTaskProgressMode>("milestones");
  // The server state the dialog seeded from — the diff baseline at save time
  // (only changed knobs become explicit team overrides).
  const [baseline, setBaseline] = useState<{
    toggles: Record<string, boolean>;
    pings: Record<string, boolean>;
    task_progress: EventTaskProgressMode;
  } | null>(null);
  const [explicit, setExplicit] = useState<{ toggles: string[]; task_progress: boolean }>({
    toggles: [],
    task_progress: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const state = await getMyTeamNotifications(eventId, teamId);
        if (cancelled) return;
        setToggles((prev) => ({ ...prev, ...state.toggles }));
        setPings((prev) => ({ ...prev, ...state.pings }));
        setTaskProgress(state.task_progress);
        setBaseline({
          toggles: { ...state.toggles },
          pings: { ...state.pings },
          task_progress: state.task_progress,
        });
        setExplicit({
          toggles: state.explicit?.toggles ?? [],
          task_progress: state.explicit?.task_progress ?? false,
        });
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, t("Couldn't load the current settings.")));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [eventId, teamId, t]);

  const save = () => {
    setError(null);
    setSaved(false);
    startTransition(async () => {
      try {
        // Send only what changed vs the seeded state: unchanged knobs keep
        // inheriting the event's configured verbosity.
        const changedToggles: Record<string, boolean> = {};
        const changedPings: Record<string, boolean> = {};
        for (const key of TEAM_MESSAGE_TOGGLE_KEYS) {
          if (baseline && toggles[key] !== baseline.toggles[key]) {
            changedToggles[key] = toggles[key];
          }
          if (baseline && pings[key] !== baseline.pings[key]) {
            changedPings[key] = pings[key];
          }
        }
        const input: {
          toggles?: Record<string, boolean>;
          pings?: Record<string, boolean>;
          task_progress?: EventTaskProgressMode;
        } = {};
        if (Object.keys(changedToggles).length) input.toggles = changedToggles;
        if (Object.keys(changedPings).length) input.pings = changedPings;
        if (!baseline || taskProgress !== baseline.task_progress) {
          input.task_progress = taskProgress;
        }
        if (!Object.keys(input).length) {
          setSaved(true);
          return;
        }
        const res = await saveMyTeamNotifications(eventId, teamId, input);
        const state = res.notifications;
        setToggles((prev) => ({ ...prev, ...state.toggles }));
        setPings((prev) => ({ ...prev, ...state.pings }));
        setTaskProgress(state.task_progress);
        setBaseline({
          toggles: { ...state.toggles },
          pings: { ...state.pings },
          task_progress: state.task_progress,
        });
        setExplicit({
          toggles: state.explicit?.toggles ?? [],
          task_progress: state.explicit?.task_progress ?? false,
        });
        setSaved(true);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't save the team notification settings.")));
      }
    });
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto p-4 sm:items-center">
      <div className="fixed inset-0 bg-black/60" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Team notifications — {team}", { team: teamName })}
        className="border-osrs-bronze/30 bg-osrs-surface-1 relative w-full max-w-sm rounded-xl border shadow-2xl"
      >
        <div className="border-osrs-bronze/20 flex items-center justify-between gap-3 border-b px-4 py-3">
          <h3 className="text-osrs-gold text-base font-semibold">{t("Team notifications")}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close")}
            className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-lg leading-none"
          >
            ×
          </button>
        </div>
        <div className="space-y-3 px-4 py-3">
          <p className="text-osrs-parchment-dark/60 text-xs">
            {t(
              "Applies to {team}'s Discord channel. “Send” posts the message; “@ ping” also mentions the team role. Unchanged rows follow the event's configured settings.",
              { team: teamName },
            )}
          </p>
          {loading ? (
            <p className="text-osrs-parchment-dark/60 text-xs">{t("Loading current settings…")}</p>
          ) : (
            <ul className="space-y-1.5">
              <li
                aria-hidden
                className="text-osrs-parchment-dark/50 flex items-center justify-end gap-4 text-[10px] uppercase tracking-wide"
              >
                <span className="w-8 text-center">{t("Send")}</span>
                <span className="w-8 text-center">{t("@ ping")}</span>
              </li>
              {TEAM_MESSAGE_TOGGLE_KEYS.map((key) => (
                <li key={key}>
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <span className="flex items-center gap-1.5">
                      {t(TEAM_TOGGLE_LABELS[key])}
                      {!explicit.toggles.includes(key) && (
                        <span
                          title={t("Following the event's configured setting")}
                          className="text-osrs-parchment-dark/40 text-[10px]"
                        >
                          {t("(event default)")}
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-4">
                      <span className="flex w-8 justify-center">
                        <input
                          type="checkbox"
                          aria-label={t("Send {notification}", { notification: t(TEAM_TOGGLE_LABELS[key]) })}
                          checked={toggles[key]}
                          onChange={(e) =>
                            setToggles((prev) => ({ ...prev, [key]: e.target.checked }))
                          }
                          className="size-4"
                        />
                      </span>
                      <span className="flex w-8 justify-center">
                        <input
                          type="checkbox"
                          aria-label={t("Ping the team for {notification}", { notification: t(TEAM_TOGGLE_LABELS[key]) })}
                          checked={pings[key]}
                          disabled={!toggles[key]}
                          onChange={(e) =>
                            setPings((prev) => ({ ...prev, [key]: e.target.checked }))
                          }
                          className="size-4 disabled:opacity-30"
                        />
                      </span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <label className="block text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
              {t("Task progress detail")}{" "}
              {!explicit.task_progress && (
                <span className="text-osrs-parchment-dark/40">{t("(event default)")}</span>
              )}
            </span>
            <select
              value={taskProgress}
              onChange={(e) => setTaskProgress(e.target.value as EventTaskProgressMode)}
              className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-3 py-2 text-sm outline-none"
            >
              <option value="off">{t("Off")}</option>
              <option value="milestones">{t("Milestones (25/50/75%)")}</option>
              <option value="all">{t("Every update")}</option>
            </select>
          </label>
          {error && (
            <p className="text-osrs-red text-xs" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="border-osrs-bronze/20 flex items-center gap-3 border-t px-4 py-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={save}
            loading={pending}
            loadingLabel={t("Saving…")}
          >
            {t("Save")}
          </Button>
          {saved && <span className="text-osrs-gold-bright text-xs">{t("Saved.")}</span>}
        </div>
      </div>
    </div>
  );
}

/** Gear entry point for the dialog — shown to a team's leader/co-leader (and
 * event admins). Rendered on the public team page (event-team-view.tsx) and,
 * when the parent passes viewer context, in the standings panel below. */
export function TeamNotificationsButton({
  eventId,
  teamId,
  teamName,
  className = "",
}: {
  eventId: number;
  teamId: number;
  teamName: string;
  className?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={t("Team notifications — choose what your team's Discord channel receives")}
        className={`text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-xs ${className}`}
      >
        ⚙ {t("Team notifications")}
      </button>
      {open && (
        <TeamNotificationsDialog
          eventId={eventId}
          teamId={teamId}
          teamName={teamName}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function EventTeamsPanel({
  eventId,
  teams,
  progress,
  taskCount,
  viewerTeamId,
  prizePot,
  viewerTeamRole,
  canManage = false,
  showPoints = true,
  solo = false,
}: {
  eventId: number;
  teams: EventTeam[];
  progress?: EventProgress[];
  taskCount: number;
  viewerTeamId?: number | null;
  /** Prize-pot headline (web52a); shown only when the pot is enabled. Updates
   * live via the event-detail SSE refresh that feeds this component. */
  prizePot?: EventPrizePotSummary | null;
  /** Leadership role the viewer holds on their team (web53a) — with
   * viewerTeamId it surfaces the "Team notifications" gear on their row.
   * Optional so existing callers are unaffected. */
  viewerTeamRole?: EventTeamRole | null;
  /** Event admins get the gear on every team. */
  canManage?: boolean;
  /** False when the event awards no points (see `eventUsesPoints`): EHE takes
   * the score's place and sets the order. */
  showPoints?: boolean;
  /** Free-for-all (formation_mode "solo"): each team is one player, so the
   * player count and the one-name roster are noise and the copy says player. */
  solo?: boolean;
}) {
  const t = useT();
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(FULL_PAGE);
  // Colors resolve against the unsorted roster so palette fallbacks stay stable
  // as standings change.
  const teamColor = teamColorMap(teams);
  const hasEhe = teams.some((team) => team.ehb_hours !== undefined);
  const sorted = [...teams].sort((a, b) =>
    showPoints || !hasEhe ? b.score - a.score : (b.ehb_hours ?? 0) - (a.ehb_hours ?? 0),
  );
  const showPot = Boolean(prizePot?.enabled);
  // Tasks done per team, counted once instead of a progress scan per row.
  const doneByTeam = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of progress ?? []) if (p.completed) m.set(p.team_id, (m.get(p.team_id) ?? 0) + 1);
    return m;
  }, [progress]);
  const large = isLargeField(sorted.length);
  const rankOf = new Map(sorted.map((team, i) => [team.id, i + 1]));

  const potTile =
    showPot && prizePot ? (
      <StatTile
        label={t("Prize Pot")}
        value={<GpAmount money={prizePot.total} suffix=" GP" />}
        hint={distributionHint(prizePot, solo, t)}
        className="mb-3"
      />
    ) : null;

  const renderRow = (team: EventTeam, rank: number, pinned = false) => {
    const done = doneByTeam.get(team.id) ?? 0;
    const members = team.members ?? [];
    const isViewer = viewerTeamId != null && team.id === viewerTeamId;
    // Captains see the notifications gear on THEIR team; admins on all.
    // A solo event has no team channels (the backend refuses per-team
    // Discord for it), so there is nothing to tune.
    const showNotifGear =
      !solo &&
      (canManage || (isViewer && (viewerTeamRole === "leader" || viewerTeamRole === "co_leader")));
    return (
      <li
        key={team.id}
        className={`rounded border px-3 py-2 text-sm transition-colors ${
          isViewer ? "border-osrs-gold/40" : "border-osrs-bronze/20 hover:border-osrs-bronze/50"
        } ${pinned ? "border-dashed" : ""}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0">
            <span className="text-osrs-parchment-dark/50 mr-2 tabular-nums">{rank}</span>
            <span
              className="mr-1.5 inline-block size-2 rounded-full align-baseline"
              style={{ backgroundColor: teamColor.get(team.id) }}
              aria-hidden
            />
            <Link
              href={`/events/${eventId}/teams/${team.id}`}
              className="hover:text-osrs-gold-bright font-medium"
            >
              {team.name}
            </Link>
            {isViewer && solo && <span className="text-osrs-gold/70 ml-1.5 text-xs">{t("(you)")}</span>}
            <span className="text-osrs-parchment-dark/50 ml-2 text-xs">
              {solo
                ? done > 0
                  ? t("{done}/{total} tasks", { done, total: taskCount })
                  : ""
                : done > 0
                  ? t("{count} players · {done}/{total} tasks", {
                      count: team.member_count,
                      done,
                      total: taskCount,
                    })
                  : t("{count} players", { count: team.member_count })}
              {showPot && team.pot_total && team.pot_total.value > 0
                ? ` · 💰 ${team.pot_total.value_formatted}`
                : ""}
            </span>
          </span>
          <span className="flex shrink-0 items-baseline gap-2">
            {/* Team EHE sits beside the score (or replaces it when the
                    event awards no points), so effort is readable without
                    opening the Teams tab. */}
            {team.ehb_hours !== undefined && (
              <span
                className={
                  showPoints ? "text-osrs-parchment-dark/60 text-xs" : "text-osrs-gold-bright"
                }
              >
                <EheValue hours={team.ehb_hours} estimatedHours={team.ehb_estimated_hours} />{" "}
                <span className="text-[10px] uppercase">EHE</span>
              </span>
            )}
            {showPoints && (
              <span className="text-osrs-gold-bright tabular-nums">
                {team.score}
                <span className="text-osrs-parchment-dark/40 ml-1 text-[10px] uppercase">{t("pts")}</span>
              </span>
            )}
          </span>
        </div>

        {showNotifGear && (
          <div className="mt-1">
            <TeamNotificationsButton eventId={eventId} teamId={team.id} teamName={team.name} />
          </div>
        )}

        {!solo && members.length > 0 && members.length <= INLINE_MAX && (
          <ul className="text-osrs-parchment-dark/70 mt-2 space-y-0.5 text-xs">
            {members.map((m) => (
              <MemberRow key={m.player_id} m={m} />
            ))}
          </ul>
        )}

        {!solo && members.length > INLINE_MAX && (
          <details className="group mt-2">
            <summary className="text-osrs-gold/70 hover:text-osrs-gold-bright cursor-pointer list-none text-xs select-none [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">
                {t("Show roster ({count})", { count: members.length })}
              </span>
              <span className="hidden group-open:inline">{t("Hide roster")}</span>
            </summary>
            <div className="mt-2">
              <EventMemberList
                members={members}
                pageSize={8}
                listClassName="text-osrs-parchment-dark/70 space-y-0.5 text-xs"
                renderRow={(m) => <MemberRow key={m.player_id} m={m} />}
              />
            </div>
          </details>
        )}
      </li>
    );
  };

  if (!large) {
    return (
      <>
        {potTile}
        <ol className="space-y-2">{sorted.map((team, i) => renderRow(team, i + 1))}</ol>
      </>
    );
  }

  // Large field: the leaders plus the viewer's own row, then a searchable,
  // paged list of everyone behind one toggle, so the aside stays short.
  const top = topWithPinned(sorted, TOP_TEAMS, viewerTeamId);
  const q = query.trim();
  const matches = q
    ? sorted.filter(
        (team) =>
          rsnIncludes(team.name, q) ||
          (team.members ?? []).some((m) => rsnIncludes(m.player_name, q)),
      )
    : sorted;
  const scoring = sorted.filter((team) =>
    showPoints ? team.score > 0 : (team.ehb_hours ?? 0) > 0,
  ).length;

  return (
    <>
      {potTile}
      <p className="text-osrs-parchment-dark/55 mb-2 text-xs">
        {solo
          ? t("{count} players", { count: sorted.length.toLocaleString() })
          : t("{count} teams", { count: sorted.length.toLocaleString() })}
        {scoring > 0 && scoring < sorted.length
          ? ` · ${t("{count} on the board", { count: scoring.toLocaleString() })}`
          : ""}
      </p>
      {!showAll ? (
        <>
          <ol className="space-y-2">{top.map((r) => renderRow(r.item, r.rank, r.pinned))}</ol>
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="text-osrs-gold/80 hover:text-osrs-gold-bright mt-2 text-xs"
          >
            {solo
              ? t("Show all {count} players →", { count: sorted.length.toLocaleString() })
              : t("Show all {count} teams →", { count: sorted.length.toLocaleString() })}
          </button>
        </>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <SearchInput
                value={query}
                onChange={(v) => {
                  setQuery(v);
                  setLimit(FULL_PAGE);
                }}
                placeholder={solo ? t("Find a player…") : t("Find a team…")}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAll(false);
                setQuery("");
                setLimit(FULL_PAGE);
              }}
              className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright shrink-0 text-xs"
            >
              {t("Top {count}", { count: TOP_TEAMS })}
            </button>
          </div>
          {matches.length === 0 ? (
            <p className="text-osrs-parchment-dark/50 text-xs">
              {solo
                ? t("No player matches “{query}”.", { query: q })
                : t("No team matches “{query}”.", { query: q })}
            </p>
          ) : (
            <ol className="space-y-2">
              {matches.slice(0, limit).map((team) => renderRow(team, rankOf.get(team.id) ?? 0))}
            </ol>
          )}
          {matches.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((n) => n + FULL_PAGE)}
              className="text-osrs-gold/80 hover:text-osrs-gold-bright text-xs"
            >
              {t("Show {count} more ({left} left)", {
                count: Math.min(FULL_PAGE, matches.length - limit),
                left: (matches.length - limit).toLocaleString(),
              })}
            </button>
          )}
        </div>
      )}
    </>
  );
}
