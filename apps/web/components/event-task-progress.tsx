"use client";

/**
 * Live per-task progress for events — the participant-transparency layer.
 *
 * `EventTaskBoard` renders every task with a per-team progress bar
 * (35/50-style), fed by the `progress[]` rollups on the public event detail
 * and patched live from the event SSE channel (progress / completion /
 * revoke frames), the same way the bingo board consumes cell frames.
 *
 * When the tasks span more than one difficulty tier, the board groups them
 * into a section per tier (easiest first, untiered last) behind a row of
 * filter chips, so a player can look at one tier at a time.
 *
 * The progress-state hook and bar primitive are shared with the team page
 * (`event-team-view.tsx`), which shows the same numbers scoped to one team.
 */
import { useEffect, useMemo, useState } from "react";
import type { EventProgress, EventTask, EventTaskTabs } from "@droptracker/api-types";
import { useEventStream } from "@/lib/use-event-stream";
import {
  TASK_DIFFICULTY_BUCKET_LABELS,
  TASK_TYPE_LABELS,
  groupTasksByDifficulty,
  groupTasksByTab,
  pbRequirement,
  repeatBadge,
  taskConfig,
  taskGoal,
  taskRepeat,
  teamColorMap,
  type TaskDifficultyBucket,
} from "@/lib/events";
import { formatGp } from "@/lib/format";
import { useT } from "@/lib/i18n/areas/events";
import {
  isLargeField,
  rankTeamsOnTask,
  teamNoun,
  TOP_PER_TASK,
  topWithPinned,
} from "@/lib/event-scale";
import { ToggleChip } from "@/components/ui";
import { TaskDetailContent, type BreakdownFetcher } from "@/components/task-detail";
import type { RequirementsFetcher } from "@/components/task-requirements";

type TeamRef = { id: number; name: string; color?: string | null };

export type ProgressCell = {
  progress: number;
  completed: boolean;
  completed_at?: number | null;
  /** Team-aware threshold from the backend (whole_team pb tasks scale to
   * the roster) — preferred over the client's pure mirror when present. */
  target?: number;
  /** Pending-review overlay (web53a): ledger rows awaiting manual review. */
  pending?: number;
  /** Confirming every pending row would finish the task. */
  pending_complete?: boolean;
  /** Repeatable tasks only: laps finished so far. `progress` stays the
   * running total, so the bar shows progress toward the NEXT lap. */
  completions?: number;
};
export type ProgressMap = Map<string, ProgressCell>;

const key = (taskId: number, teamId: number) => `${taskId}:${teamId}`;

/** Completion threshold as the engine computes it (services/event_engine.py):
 * skill tasks complete on the first qualifying entry; pb tasks on their
 * configured requirement (times / unique players — whole_team is roster-sized
 * and unknowable here, so prefer a server-supplied `ProgressCell.target`). */
export function taskThreshold(task: Pick<EventTask, "type" | "target_value" | "config">): number {
  if (task.type === "pb_target") {
    const { mode, need } = pbRequirement(task);
    return mode === "whole_team" ? 1 : Math.max(need, 1);
  }
  if (task.type === "skill_target") return 1;
  return Math.max(task.target_value ?? 0, 1);
}

/** Compact progress value per task type (XP / GP read better abbreviated). */
export function formatProgressValue(task: Pick<EventTask, "type">, value: number): string {
  if (task.type === "xp_target" || task.type === "loot_value") return formatGp(value);
  return value.toLocaleString();
}

/** The short "4 / 10" a bingo tile shows for one team's unfinished progress
 * (suggestion #261), worked out the same way as the progress bar: the current
 * lap of a repeatable task, a percentage for either-or tasks. Null when there
 * is nothing to show: no progress yet, a finished task, or a done-or-not task
 * (a pb, a skill level, a single item) where "0 / 1" says nothing. */
export function tileProgressLabel(
  task: Pick<EventTask, "type" | "target_value" | "config">,
  cell: ProgressCell | undefined,
): string | null {
  if (!cell || cell.completed) return null;
  const target = cell.target ?? taskThreshold(task);
  if (target <= 1) return null;
  const laps = typeof cell.completions === "number" ? cell.completions : 0;
  const lap = Math.min(Math.max(cell.progress - laps * target, 0), target);
  if (lap <= 0) return null;
  if (taskConfig(task).kind === "any_path") return `${Math.floor((lap / target) * 100)}%`;
  return `${formatProgressValue(task, lap)} / ${formatProgressValue(task, target)}`;
}

/** Progress-map key for one (task, team) cell. */
export const progressKey = key;

export function initialProgressMap(progress: EventProgress[] | undefined): ProgressMap {
  const map: ProgressMap = new Map();
  for (const p of progress ?? []) {
    map.set(key(p.task_id, p.team_id), {
      progress: p.progress,
      completed: p.completed,
      completed_at: p.completed_at,
      target: p.target,
      pending: p.pending,
      pending_complete: p.pending_complete,
      ...(typeof p.completions === "number" ? { completions: p.completions } : {}),
    });
  }
  return map;
}

/** Subscribe to the event channel and fold progress/completion/revoke frames
 * into a (task, team) → progress map. Returns the live map. */
export function useLiveProgress(
  eventId: number | undefined,
  live: boolean,
  initial: EventProgress[] | undefined,
): ProgressMap {
  const [map, setMap] = useState<ProgressMap>(() => initialProgressMap(initial));

  useEventStream(live && eventId ? [`event:${eventId}`] : [], (event) => {
    if (event.type !== "event_update") return;
    const data = event.data as {
      kind?: string;
      task_id?: number | null;
      team_id?: number | null;
      progress?: number;
      target?: number;
      completed?: boolean;
      pending?: number;
      pending_complete?: boolean;
      bonus?: string;
      completions?: number;
    };
    if (typeof data.task_id !== "number" || typeof data.team_id !== "number") return;
    const k = key(data.task_id, data.team_id);
    const frameTarget = typeof data.target === "number" ? data.target : undefined;
    if (data.kind === "progress" || data.kind === "completion") {
      // A repeatable task's completion frame finishes a LAP; it only closes
      // the task when the frame says so (its cap reached).
      const lapFrame = typeof data.completions === "number";
      const completed = data.kind === "completion" && (!lapFrame || data.completed === true);
      const progress = typeof data.progress === "number" ? data.progress : null;
      setMap((prev) => {
        const next = new Map(prev);
        const existing = next.get(k);
        const lapped = lapFrame && data.kind === "completion";
        next.set(k, {
          progress: progress ?? existing?.progress ?? 0,
          completed: completed || (existing?.completed ?? false),
          completed_at:
            completed || lapped ? Math.floor(Date.now() / 1000) : existing?.completed_at,
          target: frameTarget ?? existing?.target,
          // A confirmed completion supersedes the pending-review overlay.
          pending: completed || lapped ? undefined : existing?.pending,
          pending_complete: completed || lapped ? undefined : existing?.pending_complete,
          ...(lapFrame
            ? { completions: data.completions }
            : existing?.completions != null
              ? { completions: existing.completions }
              : {}),
        });
        return next;
      });
    } else if (data.kind === "pending") {
      // Pending-review overlay frame — emitted when a submission lands in the
      // review queue AND after an admin confirms/rejects (count may drop to 0).
      const pending = typeof data.pending === "number" ? data.pending : 0;
      const pendingComplete = data.pending_complete === true && pending > 0;
      const progress = typeof data.progress === "number" ? data.progress : null;
      setMap((prev) => {
        const next = new Map(prev);
        const existing = next.get(k);
        next.set(k, {
          progress: progress ?? existing?.progress ?? 0,
          completed: existing?.completed ?? false,
          completed_at: existing?.completed_at,
          target: existing?.target,
          pending: pending > 0 ? pending : undefined,
          pending_complete: pendingComplete ? true : undefined,
        });
        return next;
      });
    } else if (data.kind === "revoke" && !data.bonus) {
      // Non-bonus revoke frames carry the recomputed rollup.
      const progress = typeof data.progress === "number" ? data.progress : 0;
      const completed = data.completed === true;
      setMap((prev) => {
        const next = new Map(prev);
        const existing = next.get(k);
        next.set(k, {
          progress,
          completed,
          completed_at: completed ? existing?.completed_at : null,
          target: frameTarget ?? existing?.target,
          pending: existing?.pending,
          pending_complete: existing?.pending_complete,
          ...(typeof data.completions === "number"
            ? { completions: data.completions }
            : existing?.completions != null
              ? { completions: existing.completions }
              : {}),
        });
        return next;
      });
    }
  });

  return map;
}

/** One team's bar for one task. */
export function TaskProgressBar({
  task,
  cell,
  color,
  label,
}: {
  task: EventTask;
  cell: ProgressCell | undefined;
  /** Team accent color for the fill; defaults to the gold accent. */
  color?: string;
  /** Optional leading label (team name on the event page). */
  label?: string;
}) {
  const t = useT();
  // Prefer the backend's team-aware threshold (whole_team pb tasks scale to
  // the roster); the pure client mirror covers rows with no progress yet.
  const target = cell?.target ?? taskThreshold(task);
  const done = cell?.completed ?? false;
  // Repeatable task: `progress` is the running total, so the bar tracks the
  // current lap and a "×N" counter shows the laps already finished.
  const laps = typeof cell?.completions === "number" ? cell.completions : null;
  const lapProgress =
    laps != null && !done
      ? Math.max((cell?.progress ?? 0) - laps * target, 0)
      : (cell?.progress ?? 0);
  const value = Math.min(lapProgress, target);
  const pct = done ? 100 : Math.min(100, Math.floor((value / target) * 100));
  const binary = target === 1; // pb/skill/single-item style: done or not
  // Either-or progress is already a percentage of the closest path —
  // "62 / 100" would read as an item count, so show "62%" instead.
  const anyPath = taskConfig(task).kind === "any_path";
  // Pending-review overlay (web53a): amber = confirmed-by-admin would finish
  // the task; a partial pending count keeps the normal bar plus an amber dot.
  const pendingCount = done ? 0 : (cell?.pending ?? 0);
  const pendingDone = pendingCount > 0 && cell?.pending_complete === true;
  return (
    <div className="flex items-center gap-2 text-xs">
      {label && (
        <span className="text-osrs-parchment-dark/70 w-24 shrink-0 truncate" title={label}>
          {label}
        </span>
      )}
      {/* Completion keeps the team's color for the fill — the green lives in
       * the track outline (and the ✓ text) instead of repainting the bar. */}
      <div
        className={`h-2.5 min-w-0 flex-1 overflow-hidden rounded-full border ${
          done
            ? "border-osrs-green/70 bg-osrs-green/10"
            : pendingDone
              ? "border-amber-400/60 bg-amber-500/10"
              : "border-osrs-bronze/20 bg-osrs-brown-dark/70"
        }`}
      >
        <div
          className="h-full rounded-full transition-[width] duration-700"
          style={{
            width: `${pct}%`,
            backgroundColor: pendingDone ? "#fbbf24" : (color ?? "#e0b34c"),
            opacity: done ? 1 : 0.85,
          }}
        />
      </div>
      {pendingCount > 0 && !pendingDone && (
        <span
          className="inline-block size-1.5 shrink-0 rounded-full bg-amber-400"
          title={t("{count} awaiting review", { count: pendingCount.toLocaleString() })}
          aria-label={t("{count} awaiting review", { count: pendingCount.toLocaleString() })}
        />
      )}
      {laps != null && laps > 0 && !done && (
        <span
          className="text-osrs-green shrink-0 tabular-nums"
          title={t.plural(laps, "Completed {n} time", "Completed {n} times", { n: laps.toLocaleString() })}
        >
          ✓×{laps.toLocaleString()}
        </span>
      )}
      <span
        className={`w-24 shrink-0 text-right tabular-nums ${
          done ? "text-osrs-green" : pendingDone ? "text-amber-400" : "text-osrs-parchment-dark/70"
        }`}
        title={pendingDone ? t("Done — awaiting review") : undefined}
      >
        {done
          ? laps != null && laps > 1
            ? `✓ ×${laps.toLocaleString()}`
            : t("✓ complete")
          : pendingDone
            ? t("awaiting review")
            : binary && !(laps != null && laps > 0)
              ? t("not yet")
              : anyPath
                ? `${pct}%`
                : `${formatProgressValue(task, lapProgress)} / ${formatProgressValue(task, target)}`}
      </span>
    </div>
  );
}

/** A task's progress bars in a large field: the leaders on this task, the
 * viewer's own bar, and everyone else with progress behind a toggle. Teams at
 * zero are left out; the "done/total" count beside the task carries them. */
function LargeFieldBars({
  task,
  teams,
  progressMap,
  teamColor,
  viewerTeamId,
  showAll,
  onToggle,
  nounOne,
  nounMany,
}: {
  task: EventTask;
  teams: TeamRef[];
  progressMap: ProgressMap;
  teamColor: Map<number, string>;
  viewerTeamId?: number | null;
  showAll: boolean;
  onToggle: () => void;
  nounOne: string;
  nounMany: string;
}) {
  const t = useT();
  const ranked = rankTeamsOnTask(
    teams,
    (id) => progressMap.get(key(task.id, id)),
    taskThreshold(task),
  );
  const viewerInRanked = viewerTeamId != null && ranked.some((tm) => tm.id === viewerTeamId);
  const viewerTeam =
    viewerTeamId != null && !viewerInRanked
      ? teams.find((tm) => tm.id === viewerTeamId)
      : undefined;
  const rows = showAll
    ? ranked.map((item, i) => ({ item, rank: i + 1, pinned: false }))
    : topWithPinned(ranked, TOP_PER_TASK, viewerTeamId);
  const hidden = ranked.length - rows.length;

  const bar = (tm: TeamRef, rank: number | null) => (
    <div key={tm.id} className="flex items-center gap-2">
      <span className="text-osrs-parchment-dark/40 w-8 shrink-0 text-right text-[10px] tabular-nums">
        {rank != null ? `#${rank}` : ""}
      </span>
      <div className="min-w-0 flex-1">
        <TaskProgressBar
          task={task}
          cell={progressMap.get(key(task.id, tm.id))}
          color={teamColor.get(tm.id)}
          label={tm.name + (tm.id === viewerTeamId ? " ★" : "")}
        />
      </div>
    </div>
  );

  return (
    <div className="mt-2 space-y-1.5">
      {ranked.length === 0 && !viewerTeam && (
        <p className="text-osrs-parchment-dark/45 text-xs">
          {t("No {noun} has progress on this yet.", { noun: t(nounOne) })}
        </p>
      )}
      {rows.map((r) => bar(r.item, r.rank))}
      {/* The viewer with nothing on this task yet still sees their own bar. */}
      {viewerTeam && bar(viewerTeam, null)}
      {(hidden > 0 || showAll) && ranked.length > TOP_PER_TASK && (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={showAll}
          className="text-osrs-gold/70 hover:text-osrs-gold-bright pl-10 text-xs"
        >
          {showAll
            ? t("Show leaders only")
            : t("+{count} more {noun} with progress", {
                count: hidden.toLocaleString(),
                noun: t(hidden === 1 ? nounOne : nounMany),
              })}
        </button>
      )}
    </div>
  );
}

export function EventTaskBoard({
  tasks,
  teams,
  progress,
  eventId,
  live = false,
  viewerTeamId,
  fetchBreakdown,
  fetchRequirements,
  difficulty: controlledDifficulty,
  onDifficultyChange,
  eventKind,
  solo = false,
  tabs,
  tab: controlledTab,
  onTabChange,
}: {
  tasks: EventTask[];
  teams: TeamRef[];
  progress?: EventProgress[];
  eventId: number;
  live?: boolean;
  /** The signed-in viewer's team — pinned first and highlighted. */
  viewerTeamId?: number | null;
  /** Host transport for the per-team breakdown; omit for the site cookie BFF. */
  fetchBreakdown?: BreakdownFetcher;
  /** Host transport for the (team-independent) requirement list. */
  fetchRequirements?: RequirementsFetcher;
  /** Controlled difficulty filter (null = every tier), for a host that
   * remounts the board: the Activity re-keys it on every poll, which would
   * reset local state. Omit both to let the board keep its own. */
  difficulty?: TaskDifficultyBucket | null;
  onDifficultyChange?: (next: TaskDifficultyBucket | null) => void;
  /** The event's kind — repeatable tasks only repeat on standard events, so
   * the "Repeatable" badge needs it. Omit to show no badge. */
  eventKind?: string | null;
  /** Free-for-all: the teams are players, so the copy says players. */
  solo?: boolean;
  /** The event's task tabs (web187a). Switched on, they replace the
   * difficulty chips: one tab open at a time, "done / total" on each. */
  tabs?: EventTaskTabs | null;
  /** Controlled open tab (a tab key, or "other"), for a host that remounts
   * the board; omit both to keep it locally and in the page's ?tab=. */
  tab?: string | null;
  onTabChange?: (next: string) => void;
}) {
  const t = useT();
  const progressMap = useLiveProgress(eventId, live, progress);
  const tabSections = useMemo(() => groupTasksByTab(tasks, tabs, t("Other")), [tasks, tabs, t]);
  const [localTab, setLocalTab] = useState<string | null>(null);
  // Uncontrolled: open the tab a shared link names (?tab=hard), like the
  // URL the bar keeps up to date below. Read after mount: the server render
  // has no URL to read, and both must agree.
  useEffect(() => {
    if (onTabChange || !tabSections) return;
    const wanted = new URLSearchParams(window.location.search).get("tab");
    if (wanted) setLocalTab(wanted);
  }, [onTabChange, tabSections]);
  const openTab = onTabChange ? (controlledTab ?? null) : localTab;
  const selectTab = (next: string) => {
    if (onTabChange) return onTabChange(next);
    setLocalTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    window.history.replaceState(window.history.state, "", url);
  };
  const [expanded, setExpanded] = useState<number | null>(null);
  const [localDifficulty, setLocalDifficulty] = useState<TaskDifficultyBucket | null>(null);
  const difficulty = onDifficultyChange ? (controlledDifficulty ?? null) : localDifficulty;
  const setDifficulty = onDifficultyChange ?? setLocalDifficulty;

  const teamColor = useMemo(() => teamColorMap(teams), [teams]);
  const orderedTeams = useMemo(() => {
    if (viewerTeamId == null) return teams;
    return [...teams].sort((a, b) => Number(b.id === viewerTeamId) - Number(a.id === viewerTeamId));
  }, [teams, viewerTeamId]);
  const sections = useMemo(() => groupTasksByDifficulty(tasks), [tasks]);
  // A large field (a free-for-all has a team per entrant) would draw a bar
  // per (task, team): 27 tasks x 289 players was ~7,800 bars. Instead each
  // task shows its leaders and the viewer's bar, and opens the rest on demand.
  const large = isLargeField(teams.length);
  const noun = teamNoun(solo);
  const [openAll, setOpenAll] = useState<ReadonlySet<number>>(() => new Set());
  const toggleAll = (taskId: number) =>
    setOpenAll((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });

  if (!tasks.length) return null;

  const taskList = (list: EventTask[]) => (
    <ul className="divide-osrs-bronze/20 divide-y">
      {list.map((task) => {
        const repeat = eventKind !== undefined ? taskRepeat(task, eventKind) : null;
        // A repeatable task below its cap counts once a team has a lap in.
        const doneCount = teams.filter((tm) => {
          const cell = progressMap.get(key(task.id, tm.id));
          return cell?.completed || (cell?.completions ?? 0) > 0;
        }).length;
        return (
          <li key={task.id} className="py-3">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0">
                <span className="text-osrs-parchment-dark/50 mr-2 text-xs uppercase">
                  {t(TASK_TYPE_LABELS[task.type])}
                </span>
                {task.label}
                {taskGoal(task, t) && (
                  <span className="text-osrs-parchment-dark/60"> — {taskGoal(task, t)}</span>
                )}
                {repeat && (
                  <span
                    className="border-osrs-gold/30 text-osrs-gold/80 ml-2 rounded border px-1.5 py-px text-[10px] whitespace-nowrap uppercase"
                    title={t("Teams can complete this task more than once. Every completion pays the points again.")}
                  >
                    {repeatBadge(repeat, t)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setExpanded((cur) => (cur === task.id ? null : task.id))}
                  className="text-osrs-gold/70 hover:text-osrs-gold-bright ml-2 text-xs whitespace-nowrap"
                >
                  {expanded === task.id ? t("hide details") : t("details")}
                </button>
              </span>
              <span className="flex shrink-0 items-center gap-3">
                {teams.length > 0 && (
                  <span className="text-osrs-parchment-dark/50 text-xs tabular-nums">
                    {doneCount}/{teams.length} {t(noun.many)}
                  </span>
                )}
                {task.points > 0 && (
                  <span className="text-osrs-gold-bright text-sm tabular-nums">{t("{points} pts", { points: task.points })}</span>
                )}
              </span>
            </div>
            {expanded === task.id && (
              <div className="border-osrs-bronze/20 bg-osrs-brown-dark/30 mt-2 rounded border p-2.5">
                <TaskDetailContent
                  eventId={eventId}
                  task={task}
                  teams={teams}
                  teamColor={teamColor}
                  progressMap={progressMap}
                  viewerTeamId={viewerTeamId}
                  fetchBreakdown={fetchBreakdown}
                  fetchRequirements={fetchRequirements}
                  showCompare={false}
                  solo={solo}
                />
              </div>
            )}
            {teams.length > 0 && !large && (
              <div className="mt-2 space-y-1.5">
                {orderedTeams.map((tm) => (
                  <TaskProgressBar
                    key={tm.id}
                    task={task}
                    cell={progressMap.get(key(task.id, tm.id))}
                    color={teamColor.get(tm.id)}
                    label={tm.name + (tm.id === viewerTeamId ? " ★" : "")}
                  />
                ))}
              </div>
            )}
            {large && (
              <LargeFieldBars
                task={task}
                teams={teams}
                progressMap={progressMap}
                teamColor={teamColor}
                viewerTeamId={viewerTeamId}
                showAll={openAll.has(task.id)}
                onToggle={() => toggleAll(task.id)}
                nounMany={noun.many}
                nounOne={noun.one}
              />
            )}
          </li>
        );
      })}
    </ul>
  );

  if (tabSections) {
    // A tab can empty out under the viewer (its last task moved or deleted),
    // and a shared link can name one that's gone: open the first instead.
    const keyOf = (section: { key: string | null }) => section.key ?? "other";
    const active = tabSections.find((section) => keyOf(section) === openTab) ?? tabSections[0]!;
    const doneIn = (list: EventTask[]) =>
      viewerTeamId == null
        ? null
        : list.filter((task) => {
            const cell = progressMap.get(key(task.id, viewerTeamId));
            return cell?.completed || (cell?.completions ?? 0) > 0;
          }).length;
    return (
      <div className="space-y-3">
        <div
          role="tablist"
          aria-label={t("Task tabs")}
          className="border-osrs-bronze/30 -mx-1 flex gap-1 overflow-x-auto border-b px-1"
        >
          {tabSections.map((section) => {
            const selected = section === active;
            const done = doneIn(section.tasks);
            return (
              <button
                key={keyOf(section)}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => selectTab(keyOf(section))}
                className={`-mb-px shrink-0 rounded-t-md border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors ${
                  selected
                    ? "border-osrs-gold text-osrs-gold-bright bg-osrs-surface-2/60"
                    : "text-osrs-parchment-dark/70 hover:text-osrs-parchment border-transparent"
                }`}
              >
                {section.label}
                <span
                  className={`ml-2 text-xs tabular-nums ${selected ? "text-osrs-parchment/80" : "text-osrs-parchment-dark/50"}`}
                  title={done == null ? undefined : t("Done by your team")}
                >
                  {done == null ? section.tasks.length : `${done} / ${section.tasks.length}`}
                </span>
              </button>
            );
          })}
        </div>
        <div role="tabpanel" aria-label={active.label}>
          {taskList(active.tasks)}
        </div>
      </div>
    );
  }

  // All tasks in one tier, or none tiered: nothing to filter, so keep the
  // plain list.
  if (sections.length < 2) return taskList(tasks);

  // A selected tier can empty out under the viewer (the organisers delete or
  // retier its last task); fall back to every tier rather than show nothing.
  const active = sections.some((s) => s.difficulty === difficulty) ? difficulty : null;
  const shown = active == null ? sections : sections.filter((s) => s.difficulty === active);

  return (
    <div className="space-y-4">
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label={t("Filter tasks by difficulty")}
      >
        <ToggleChip active={active == null} onClick={() => setDifficulty(null)}>
          {t("All")} <span className="text-osrs-parchment-dark/50 tabular-nums">{tasks.length}</span>
        </ToggleChip>
        {sections.map((s) => (
          <ToggleChip
            key={s.difficulty}
            active={active === s.difficulty}
            onClick={() => setDifficulty(active === s.difficulty ? null : s.difficulty)}
          >
            {t(TASK_DIFFICULTY_BUCKET_LABELS[s.difficulty])}{" "}
            <span className="text-osrs-parchment-dark/50 tabular-nums">{s.tasks.length}</span>
          </ToggleChip>
        ))}
      </div>
      {shown.map((s) => (
        <div key={s.difficulty}>
          {/* The chips already name a lone selected tier. */}
          {active == null && (
            <h3 className="text-osrs-gold border-osrs-bronze/20 border-b pb-1 text-sm font-semibold">
              {t(TASK_DIFFICULTY_BUCKET_LABELS[s.difficulty])}
              <span className="text-osrs-parchment-dark/50 ml-2 text-xs font-normal tabular-nums">
                {t.plural(s.tasks.length, "{count} task", "{count} tasks")}
              </span>
            </h3>
          )}
          {taskList(s.tasks)}
        </div>
      ))}
    </div>
  );
}
