"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useTransition, useEffect } from "react";
import type { EventParticipant } from "@droptracker/api-types";
import {
  type EventCompetitionInput,
  type EventDetail,
  type EventReadiness,
  type EventTask,
  type EventTeam,
  type EventTeamBulkAddResult,
  type EventTeamRole,
} from "@droptracker/api-types";
import {
  competitionBlockToInput,
  isCompetitionKind,
  isTeamRace,
  raceIsWholeClan,
  raceTakesSignups,
  teamScoreText,
} from "@/lib/competition";
import { LightningRoundsManager } from "@/components/lightning-rounds-manager";
import { LadderEditor } from "./luck-ladder-editor";
import { LootRushManager } from "@/components/loot-rush-manager";
import { CompetitionSetup } from "@/components/competition-setup";
import {
  EVENT_MODE_LABELS,
  SUBMISSION_POLICY_LABELS,
  TASK_DIFFICULTY_LABELS,
  TASK_TYPE_LABELS,
  TEAM_COLORS,
  repeatBadge,
  taskGoal,
  taskRepeat,
  teamColorMap,
  teamHasLeadership,
  withTeamRole,
} from "@/lib/events";
import { getErrorMessage, unwrapActionResult } from "@/lib/errors";
import { confirmDiscard } from "@/lib/use-unsaved-changes";
import { Alert, Button, EmptyState } from "@/components/ui";
import {
  activateEvent,
  checkEventReadiness,
  addEventTeam,
  addEventTeamMember,
  bulkAddEventTeamMembers,
  deleteEventTeam,
  deleteGroupEvent,
  endEvent,
  listEventParticipants,
  populateEventRandom,
  reloadGroupEvent,
  removeEventTask,
  removeEventTeamMember,
  searchParticipantPlayers,
  updateEventTask,
  updateEventTeam,
  updateGroupEvent,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";
import {
  assignTeamLeadership,
  removeTeamLeadership,
} from "@/app/(site)/(public)/events/[id]/actions";
import { PlayerAddInput } from "@/components/player-add-input";
import { EventBingoDesigner } from "@/components/event-bingo-designer";
import { EventBoardDesigner } from "@/components/event-board-designer";
import { ConquestDesigner } from "@/components/conquest-designer";
import { EventBoardShopConfig } from "@/components/event-board-shop-config";
import { EventBoardTeamMover } from "@/components/event-board-team-mover";
import { EventDiscordSettings } from "@/components/event-discord";
import { PrizePotManager } from "@/components/prize-pot-manager";
import { EventClanPointsManager } from "@/components/event-clan-points-manager";
import { EventMemberList } from "@/components/event-member-list";
import { EventParticipantsPanel } from "@/components/event-participants-panel";
import { EventClanRosterLimits } from "@/components/event-clan-roster-limits";
import { formatProgressValue, taskThreshold } from "@/components/event-task-progress";
import { EventSignupTools } from "@/components/event-signup-tools";
import { EventTaskTabsEditor } from "@/components/event-task-tabs-editor";
import { EventTaskFormWithAi } from "@/components/event-task-form-ai";
import { EventTaskLibraryPicker } from "@/components/event-task-library-picker";
import { EventTaskGenerator } from "@/components/event-task-generator";
import { EventTaskExportButton, EventTaskImportPanel } from "@/components/event-task-import";
import { TaskRequirementsDisclosure, clearTaskRequirementsCache } from "@/components/task-requirements";
import { LootSweepSetOrder } from "@/components/loot-sweep-set-order";
import { applySweepOrder, carrySweepPosition, sortSweepTasks } from "@/lib/loot-sweep-library";
import {
  EMPTY_TASK_FILTER,
  TaskSearchBar,
  filterTasks,
  type TaskFilter,
} from "@/components/event-task-search";
import { EventTemplateSaver } from "@/components/event-template-saver";
import { EventReview } from "@/components/event-review";
import { EventAuditLog } from "@/components/event-audit-log";
import { LocalTime, ScoringWindowBadge } from "@/components/local-time";
import { useDetailCrumb } from "@/components/tab-nav";
import { EventGeneralSetup, GENERAL_TAB_LEAVE_MESSAGE } from "@/components/event-general-setup";
import { boardTileTags } from "@/lib/board-tasks";
import type { BoardLayoutSummary, BoardPinRequest } from "@/lib/board-tasks";
import { intlLocale, msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";
import {
  EVENT_SETTINGS,
  MANAGER_TABS,
  SETTING_HASH_PREFIX,
  isManagerTab,
  managerTabLabel,
  settingIdFromHash,
  visibleManagerTabs,
  type EventSearchContext,
  type EventSettingDef,
  type ManagerTab,
} from "@/lib/event-settings-search";
import { EventSettingsSearch, revealSetting } from "@/components/event-settings-search";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-3 py-2 text-sm outline-none";

/** Team leadership (web48a) roster badges, styled as on the public team page. */
const ROLE_BADGE: Record<EventTeamRole, { label: string; className: string }> = {
  leader: { label: msg("👑 Leader"), className: "border-osrs-gold/40 bg-osrs-gold/15 text-osrs-gold" },
  co_leader: {
    label: msg("⭐ Co-leader"),
    className: "border-osrs-bronze/40 bg-osrs-bronze/15 text-osrs-parchment-dark/80",
  },
};

const STATUS_LABEL: Record<EventDetail["status"], string> = {
  draft: msg("draft"),
  active: msg("active"),
  past: msg("past"),
};

/** The header's short formation-mode wording. */
const FORMATION_SHORT: Record<string, string> = {
  self_join: msg("self join"),
  auto_assign: msg("auto assign"),
  signup_pool: msg("signup pool"),
  admin_assign: msg("admin assign"),
  solo: msg("solo"),
};

/** Colored draft/active/past chip (explicit lifecycle, Task 21). */
function StatusChip({ status }: { status: EventDetail["status"] }) {
  const t = useT();
  const styles: Record<EventDetail["status"], string> = {
    draft: "bg-osrs-bronze/20 text-osrs-parchment-dark/80",
    active: "bg-green-500/15 text-green-400",
    past: "bg-osrs-brown-dark/60 text-osrs-parchment-dark/50",
  };
  return (
    <span
      className={`${styles[status]} rounded px-1.5 py-0.5 text-xs font-medium uppercase tracking-wide`}
    >
      {t(STATUS_LABEL[status])}
    </span>
  );
}

/* The manager's tabbed sections (web48a UX pass) — MANAGER_TABS, which of
 * them this event shows and their labels — live in lib/event-settings-search.ts
 * beside the settings search index that points into them. */

/** Maps a readiness blocker's `target` to the manager tab that fixes it, so
 * the "Fix →" link jumps straight there. */
const READINESS_TARGET_TAB: Record<string, ManagerTab | undefined> = {
  dates: "general",
  teams: "teams",
  board: "board",
  tasks: "tasks",
  competition: "competition",
};

/* The Discord panel is only hidden (not unmounted) when its tab loses focus,
 * so a draft survives a tab switch — but it's still unsaved, and it dies with
 * the page. Say exactly that rather than implying the edits are already gone. */
const DISCORD_TAB_LEAVE_MESSAGE = msg(
  "Your Discord settings have unsaved changes. They stay on the tab for now, but they won't take effect — and will be lost when you leave this page — unless you save them. Switch tabs anyway?",
);

/** The activation pre-flight result: a green "ready" note, or the list of
 * blockers each with a "Fix →" link to the manager section that resolves it. */
function ReadinessPanel({
  readiness,
  onGoto,
  onDismiss,
}: {
  readiness: EventReadiness;
  onGoto: (target: string) => void;
  onDismiss: () => void;
}) {
  const t = useT();
  // web119a: heads-ups that don't block the start (a clan under the roster
  // minimum is left out when the event begins).
  const warnings = readiness.warnings?.length ? (
    <ul className="border-osrs-ember/40 bg-osrs-ember/5 mt-2 space-y-1 rounded border p-3 text-sm">
      {readiness.warnings.map((w) => (
        <li key={`${w.code}-${w.group_id ?? ""}`} className="text-osrs-parchment-dark/80">
          • {w.message}
        </li>
      ))}
    </ul>
  ) : null;
  if (readiness.ready) {
    return (
      <>
      <div className="rounded border border-green-600/40 bg-green-900/10 p-3 text-sm">
        <p className="font-semibold text-green-400">{t("✓ Ready to start")}</p>
        <p className="text-osrs-parchment-dark/70">
          {readiness.auto_start && readiness.starts_at != null ? (
            rich(t, "All checks pass — this event will auto-activate at <time/>.", {
              time: () => <LocalTime unix={readiness.starts_at!} />,
            })
          ) : (
            t("All checks pass — you can activate it now.")
          )}
        </p>
      </div>
      {warnings}
      </>
    );
  }
  return (
    <>
    <div className="border-osrs-red/40 bg-osrs-red/5 space-y-2 rounded border p-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="text-osrs-red font-semibold">
          {readiness.auto_start && readiness.starts_at != null
            ? t.plural(
                readiness.blockers.length,
                "Not ready yet — {count} thing to fix before it's due to start:",
                "Not ready yet — {count} things to fix before it's due to start:",
              )
            : t.plural(
                readiness.blockers.length,
                "Not ready yet — {count} thing to fix:",
                "Not ready yet — {count} things to fix:",
              )}
        </p>
        <button
          onClick={onDismiss}
          className="text-osrs-parchment-dark/50 hover:text-osrs-gold-bright shrink-0 text-xs"
        >
          {t("Dismiss")}
        </button>
      </div>
      <ul className="space-y-1.5">
        {readiness.blockers.map((b) => (
          <li key={b.code} className="flex items-start justify-between gap-3">
            <span className="text-osrs-parchment-dark/80">• {b.message}</span>
            {READINESS_TARGET_TAB[b.target] && (
              <button
                onClick={() => onGoto(b.target)}
                className="text-osrs-gold-bright shrink-0 whitespace-nowrap text-xs hover:underline"
              >
                {t("Fix in {tab} →", {
                  tab: t(
                    MANAGER_TABS.find((tabDef) => tabDef.key === READINESS_TARGET_TAB[b.target])
                      ?.label ?? "",
                  ),
                })}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
    {warnings}
    </>
  );
}

/** `groupId` is null for global events (superadmin-managed from /admin/events). */
export function EventManager({
  groupId,
  event: initialEvent,
  siteHref = null,
}: {
  groupId: number | null;
  event: EventDetail;
  /** The event's site settings (web186a); null hides the link. */
  siteHref?: string | null;
}) {
  const t = useT();
  const [event, setEvent] = useState(initialEvent);
  const [tasks, setTasks] = useState<EventTask[]>(initialEvent.tasks);
  const [teams, setTeams] = useState<EventTeam[]>(initialEvent.teams);
  // Board games only: mirrors settings.shop.enabled from the board designer.
  const [shopEnabled, setShopEnabled] = useState(false);
  // Suggestion #200: the board/bingo designer reports its slots so a new task
  // can be placed on a tile straight from the task form; the pin itself goes
  // back through the designer (its undo + autosave).
  const [boardLayout, setBoardLayout] = useState<BoardLayoutSummary | null>(null);
  const [pinRequest, setPinRequest] = useState<BoardPinRequest | null>(null);
  const [newTaskSlot, setNewTaskSlot] = useState<number | null>(null);
  // web187a: tasks per tab for the tab editor ("" = no tab, or a removed one).
  const taskCountByTab = useMemo(() => {
    const keys = new Set((event.task_tabs?.tabs ?? []).map((tab) => tab.key));
    const counts = new Map<string, number>();
    for (const task of tasks) {
      const k = task.tab && keys.has(task.tab) ? task.tab : "";
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return counts;
  }, [tasks, event.task_tabs]);
  const slotTags = useMemo(
    () =>
      boardLayout?.kind === "board"
        ? boardTileTags(
            tasks,
            boardLayout.slots.map((sl) => ({ idx: sl.idx, task_id: sl.taskId })),
          )
        : undefined,
    [boardLayout, tasks],
  );
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  // A draft with a future start activates itself on schedule (and sign-ups are
  // already open), so starting it early is a confirmed, explicitly-labelled
  // choice rather than the primary button — "Activate" on a scheduled draft
  // read as "open sign-ups" and started a month-long event a month early.
  const [confirmingStartNow, setConfirmingStartNow] = useState(false);
  const scheduledDraft = event.status === "draft" && event.starts_at != null;
  // ?tab= picks the opening tab (a link to a setting, or a reload after a
  // switch); anything this event doesn't show falls back to the default.
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<ManagerTab>(() => {
    const asked = searchParams.get("tab");
    if (isManagerTab(asked) && visibleManagerTabs({
        kind: initialEvent.kind,
        groupId,
        wholeClan: raceIsWholeClan(initialEvent),
      }).includes(asked)) {
      return asked;
    }
    if (initialEvent.kind === "luck_ladder") return "luck_ladder";
    if (initialEvent.kind === "loot_rush") return "loot_rush";
    return isCompetitionKind(initialEvent.kind) ? "competition" : "tasks";
  });
  // SOTW/BOTW (web105a): the Competition tab's buffered settings.
  const [competitionInput, setCompetitionInput] = useState<EventCompetitionInput>(() =>
    competitionBlockToInput(initialEvent.competition),
  );
  // Reported by the Discord panel; gates every switch away from its tab.
  const [discordDirty, setDiscordDirty] = useState(false);
  // Same for the General tab's event settings form.
  const [generalDirty, setGeneralDirty] = useState(false);
  const router = useRouter();
  // Delete flow: the type-to-confirm modal is open when non-null; the string
  // is what the admin has typed so far (must match the event name to enable).
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  // Names this event in the group admin breadcrumb (no-op in the /admin shell).
  useDetailCrumb(event.name);

  /** Switches tab (asking first when the one being left has unsaved edits);
   * false when the admin chose to stay. Keeps ?tab= in the address so a
   * reload or a copied link opens the same tab. */
  const selectTab = (next: ManagerTab, hash = ""): boolean => {
    if (next !== tab) {
      if (tab === "discord" && !confirmDiscard(discordDirty, t(DISCORD_TAB_LEAVE_MESSAGE))) return false;
      if (tab === "general" && !confirmDiscard(generalDirty, t(GENERAL_TAB_LEAVE_MESSAGE))) return false;
      setTab(next);
    }
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    url.hash = hash;
    window.history.replaceState(null, "", url);
    return true;
  };

  const applyDetail = (detail: EventDetail) => {
    setReadiness(null);
    setEvent(detail);
    setTasks(detail.tasks);
    setTeams(detail.teams);
  };

  // The readiness pre-flight result (the "Check readiness" button, or the
  // structured blockers a failed activation returns). null = not shown.
  const [readiness, setReadiness] = useState<EventReadiness | null>(null);

  /** Explicit activation — the API pre-flights readiness (teams/board/dates)
   * and the tier's active-event limit. On failure we surface the API's real
   * message plus the structured blockers (Next redacts thrown Server Action
   * errors, so the action returns a result instead of throwing). */
  const onActivate = (startNow = false) => {
    setConfirmingStartNow(false);
    setError(null);
    startTransition(async () => {
      const res = await activateEvent(groupId, event.id, { startNow });
      if (res.ok) {
        applyDetail(res.detail);
        setReadiness(null);
        return;
      }
      setError(res.message);
      setReadiness(
        res.blockers.length
          ? {
              status: event.status,
              ready: false,
              blockers: res.blockers,
              starts_at: event.starts_at ?? null,
              auto_start: event.starts_at != null && event.status === "draft",
              already_active: event.status !== "draft",
            }
          : null,
      );
    });
  };

  /** Pre-flight readiness without activating — lists what still needs fixing
   * (and links there) so a leader can confirm the event will be ready by its
   * start time. */
  const onCheckReadiness = () => {
    setError(null);
    startTransition(async () => {
      try {
        setReadiness(await checkEventReadiness(groupId, event.id));
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't check readiness. Please try again.")));
      }
    });
  };

  const onEnd = () => {
    setConfirmingEnd(false);
    setError(null);
    startTransition(async () => {
      try {
        applyDetail(unwrapActionResult(await endEvent(groupId, event.id)).detail);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't end the event. Please try again.")));
      }
    });
  };

  /** Permanently delete the event (type-to-confirm modal). On success, leave
   * the now-gone event page for the events index. The backend re-checks the
   * name and refuses live events, so a failure surfaces the real message. */
  const onDeleteEvent = () => {
    setError(null);
    startTransition(async () => {
      const res = await deleteGroupEvent(groupId, event.id, deleteConfirm ?? "");
      if (res.ok) {
        setDeleteConfirm(null);
        router.push((groupId == null ? "/admin/events" : `/groups/${groupId}/events`) as Route);
        router.refresh();
      } else {
        setError(res.message);
      }
    });
  };

  /** Roster add (also moves a player already on another team in this event —
   * their join timestamp resets, so credit starts over on the new team). */
  const onAddMember = (teamId: number, player: { id: number; name: string; guest?: boolean }) => {
    setError(null);
    startTransition(async () => {
      try {
        await addEventTeamMember(groupId, event.id, teamId, player.id);
        const joinedAt = Math.floor(Date.now() / 1000);
        setTeams((prev) =>
          prev.map((t) => {
            const members = (t.members ?? []).filter((m) => m.player_id !== player.id);
            if (t.id === teamId) {
              members.push({
                player_id: player.id,
                player_name: player.name,
                joined_at: joinedAt,
                ...(player.guest ? { guest: true } : {}),
              });
            }
            return { ...t, members, member_count: members.length };
          }),
        );
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't add the player. Please try again.")));
      }
    });
  };

  /** Bulk roster add from a pasted list of names — merges the added rows
   * into team state and returns the full per-name result so the input can
   * show what was skipped and why. */
  const onBulkAddMembers = async (
    teamId: number,
    names: string[],
  ): Promise<EventTeamBulkAddResult> => {
    setError(null);
    const result = await bulkAddEventTeamMembers(groupId, event.id, teamId, names);
    if (result.added.length) {
      const joinedAt = Math.floor(Date.now() / 1000);
      setTeams((prev) =>
        prev.map((t) => {
          if (t.id !== teamId) return t;
          const members = [...(t.members ?? [])];
          for (const p of result.added) {
            if (!members.some((m) => m.player_id === p.id)) {
              members.push({
                player_id: p.id,
                player_name: p.name,
                joined_at: joinedAt,
                ...(p.guest ? { guest: true } : {}),
              });
            }
          }
          return { ...t, members, member_count: members.length };
        }),
      );
    }
    return result;
  };

  const onRemoveMember = (teamId: number, playerId: number) => {
    setError(null);
    startTransition(async () => {
      try {
        await removeEventTeamMember(groupId, event.id, teamId, playerId);
        setTeams((prev) =>
          prev.map((t) => {
            if (t.id !== teamId) return t;
            const members = (t.members ?? []).filter((m) => m.player_id !== playerId);
            return { ...t, members, member_count: members.length };
          }),
        );
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't remove the player. Please try again.")));
      }
    });
  };

  /** Team leadership (web48a): appoint a leader/co-leader, or clear the
   * player's role (role null). A team has one holder per role, so an
   * appointment demotes the previous holder, the same as the Web API. */
  const onSetMemberRole = (teamId: number, playerId: number, role: EventTeamRole | null) => {
    setError(null);
    startTransition(async () => {
      try {
        if (role) await assignTeamLeadership(event.id, teamId, playerId, role);
        else await removeTeamLeadership(event.id, teamId, playerId);
        setTeams((prev) => withTeamRole(prev, teamId, playerId, role));
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't update the team's leader. Please try again.")));
      }
    });
  };

  /** Task id being edited inline, or -1 for the create form, or null. */
  const [taskFormFor, setTaskFormFor] = useState<number | null>(null);
  /** Live search/type/sort over the task list (t56 — this list used to be an
   * unfiltered dump that people Ctrl+F'd). Pure client-side over state we
   * already hold, so it costs nothing in the always-mounted tab bodies. */
  const [taskFilter, setTaskFilter] = useState<TaskFilter>(EMPTY_TASK_FILTER);
  // Loot Sweep: sets list in the organiser's board order (Reorder sets).
  const isSweep = event.kind === "loot_sweep";
  const orderedTasks = useMemo(() => (isSweep ? sortSweepTasks(tasks) : tasks), [isSweep, tasks]);
  const sweepSets = useMemo(
    () => (isSweep ? orderedTasks.filter((x) => x.type === "loot_sweep") : []),
    [isSweep, orderedTasks],
  );
  const [orderOpen, setOrderOpen] = useState(false);
  const visibleTasks = useMemo(() => {
    const filtered = filterTasks(orderedTasks, taskFilter);
    // The row with an open inline editor always stays on screen — filtering
    // it away mid-edit would throw the form (and its unsaved work) out.
    if (taskFormFor == null || taskFormFor < 0) return filtered;
    if (filtered.some((t) => t.id === taskFormFor)) return filtered;
    const editing = tasks.find((t) => t.id === taskFormFor);
    return editing ? [editing, ...filtered] : filtered;
  }, [tasks, orderedTasks, taskFilter, taskFormFor]);
  /** Copy-from-library panel (mutually exclusive with the create form). */
  const [libraryOpen, setLibraryOpen] = useState(false);
  /** "Fill for me" task generator panel. */
  const [generatorOpen, setGeneratorOpen] = useState(false);
  /** Spreadsheet import panel. */
  const [importOpen, setImportOpen] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [teamGroupId, setTeamGroupId] = useState<number | "">("");
  const [participants, setParticipants] = useState<EventParticipant[]>([]);

  /** Admin scale/testing tool: bulk-fill teams with random active members. */
  const [populateSource, setPopulateSource] = useState<"group" | "global">(
    groupId == null ? "global" : "group",
  );
  const [populateCount, setPopulateCount] = useState("");
  const [populateResult, setPopulateResult] = useState<{ added: number } | null>(null);

  const onPopulateRandom = () => {
    setError(null);
    setPopulateResult(null);
    const n = populateCount.trim() ? Number(populateCount.trim()) : undefined;
    if (n !== undefined && (!Number.isInteger(n) || n <= 0)) {
      setError(t("Count must be a positive whole number."));
      return;
    }
    startTransition(async () => {
      try {
        const res = await populateEventRandom(groupId, event.id, populateSource, n);
        setPopulateResult({ added: res.added });
        // Refresh the whole manager state so team rosters/counts reflect the adds.
        applyDetail(await reloadGroupEvent(groupId, event.id));
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't populate the event. Please try again.")));
      }
    });
  };

  const isClanVsClan = event.mode === "clan_vs_clan";
  // SOTW/BOTW: an individual race's roster team is scaffolding — the Teams tab
  // shows it as "Participants" (no team create/delete). A team race manages
  // its teams like any team event.
  const solo = event.formation_mode === "solo";
  const individualRace = isCompetitionKind(event.kind) && !isTeamRace(event.competition);

  // Settings search (Ctrl/Cmd+K or "/"): what the index needs to know, and
  // how a picked entry is brought into view.
  const searchContext: EventSearchContext = {
    kind: event.kind,
    status: event.status,
    groupId,
    solo,
    individualRace,
    wholeClan: raceIsWholeClan(event),
    siteHref,
  };
  const pickSetting = (entry: Pick<EventSettingDef, "id" | "tab" | "reveal" | "kind" | "action">) => {
    const hash = entry.kind === "tab" ? "" : `${SETTING_HASH_PREFIX}${entry.id}`;
    if (entry.tab != null) {
      if (!selectTab(entry.tab, hash)) return;
    } else {
      window.history.replaceState(null, "", hash || window.location.pathname + window.location.search);
    }
    // Task panels open in place of their toolbar button.
    if (entry.action) {
      setGeneratorOpen(entry.action === "task-generator");
      setImportOpen(entry.action === "task-import");
      setLibraryOpen(entry.action === "task-library");
      setOrderOpen(entry.action === "task-order");
      setTaskFormFor(entry.action === "task-new" ? -1 : null);
    }
    void revealSetting(entry);
  };
  // A link carrying #setting-<id> (copied after a jump) lands on that setting.
  useEffect(() => {
    const id = settingIdFromHash(window.location.hash);
    const def = id ? EVENT_SETTINGS.find((d) => d.id === id) : null;
    if (!def) return;
    if (def.tab && def.tab !== tab) {
      if (!visibleManagerTabs(searchContext).includes(def.tab)) return;
      setTab(def.tab);
    }
    void revealSetting(def);
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** web68a: an ended event is a frozen record — task/team structure locks
   * (the backend 409s `event_past`; this mirrors it client-side). */
  const structuralFrozen = event.status === "past";
  /** Leadership controls on each roster row, when the event runs team
   * leaders. An individual race's roster is not a team, so it gets none. */
  const teamLeadership =
    event.leadership.enabled && !individualRace
      ? {
          coLeaders: event.leadership.co_leaders,
          editable: !structuralFrozen,
          // On a board game the leader takes the team's turn actions (rolls,
          // the shop), so a team without one is stuck on admins.
          gatesTurns: event.kind === "board_game",
        }
      : null;
  /** web68a: scoring-affecting task edits on a LIVE event prompt for the
   * retroactivity choice (board-game progress is turn-entangled — always
   * forward-only, no prompt). */
  const liveTaskEvent =
    event.status === "active" && event.kind !== "board_game" && event.kind !== "conquest";
  const acceptedParticipantIds = participants
    .filter((p) => p.status === "accepted")
    .map((p) => p.group_id);

  useEffect(() => {
    // web119a: a staff-hosted event has no group; staff load its roster too.
    if (!isClanVsClan || (groupId == null && !event.staff_hosted)) {
      setParticipants([]);
      return;
    }
    listEventParticipants(groupId, event.id)
      .then(setParticipants)
      .catch(() => setParticipants([]));
  }, [isClanVsClan, groupId, event.id, event.staff_hosted]);

  /** Per-task manual-review toggle (PRD D3). */
  const onToggleTaskReview = (task: EventTask) => {
    const next = !task.requires_confirmation;
    setTasks((prev) =>
      prev.map((x) => (x.id === task.id ? { ...x, requires_confirmation: next } : x)),
    );
    setError(null);
    startTransition(async () => {
      try {
        const res = await updateEventTask(groupId, event.id, task.id, {
          requires_confirmation: next,
        });
        if (!res.ok) throw new Error(res.error);
      } catch (err) {
        setTasks((prev) =>
          prev.map((x) => (x.id === task.id ? { ...x, requires_confirmation: !next } : x)),
        );
        setError(getErrorMessage(err, t("Couldn't update the task. Please try again.")));
      }
    });
  };

  /** A task edited from inside a board/bingo tile editor — the designers own
   * the board, the manager owns the task list. */
  const onTaskUpdated = (task: EventTask) =>
    setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));

  /** Task id awaiting delete confirmation (destructive: erases progress). */
  const [confirmRemoveTask, setConfirmRemoveTask] = useState<number | null>(null);

  /** web68a: whether this task's delete confirm offers the points choice —
   * only meaningful on a LIVE event where the task has completed rollups
   * (i.e. points may already sit in team scores). */
  const taskHasScoredProgress = (taskId: number) =>
    event.status === "active" &&
    (event.progress ?? []).some((p) => p.task_id === taskId && p.completed);

  const onRemoveTask = (taskId: number, retro?: "revoke" | "keep_scores") => {
    setConfirmRemoveTask(null);
    const prevTasks = tasks;
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    setError(null);
    startTransition(async () => {
      try {
        await removeEventTask(groupId, event.id, taskId, retro);
      } catch (err) {
        setTasks(prevTasks);
        setError(getErrorMessage(err, t("Couldn't remove the task. Please try again.")));
      }
    });
  };

  const onAddTeam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim()) return;
    if (isClanVsClan && teamGroupId === "") {
      setError(t("Pick which clan this team represents."));
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        const { id } = await addEventTeam(groupId, event.id, {
          name: teamName.trim(),
          ...(isClanVsClan && teamGroupId !== "" ? { group_id: teamGroupId } : {}),
        });
        setTeams((prev) => [
          ...prev,
          {
            id,
            name: teamName.trim(),
            score: 0,
            coins: 0,
            member_count: 0,
            ...(isClanVsClan && teamGroupId !== "" ? { group_id: teamGroupId } : {}),
          },
        ]);
        setTeamName("");
        setTeamGroupId("");
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't add the team. Please try again.")));
      }
    });
  };

  /** Rename a team (optimistic; reverts on failure). */
  const onRenameTeam = (teamId: number, name: string) => {
    const next = name.trim();
    if (!next) return;
    const prev = teams;
    setTeams((ts) => ts.map((t) => (t.id === teamId ? { ...t, name: next } : t)));
    setError(null);
    startTransition(async () => {
      try {
        await updateEventTeam(groupId, event.id, teamId, { name: next });
      } catch (err) {
        setTeams(prev);
        setError(getErrorMessage(err, t("Couldn't rename the team. Please try again.")));
      }
    });
  };

  /** Set (or clear) a team's accent color (optimistic; reverts on failure). */
  const onColorTeam = (teamId: number, color: string | null) => {
    const prev = teams;
    setTeams((ts) => ts.map((t) => (t.id === teamId ? { ...t, color } : t)));
    setError(null);
    startTransition(async () => {
      try {
        await updateEventTeam(groupId, event.id, teamId, { color });
      } catch (err) {
        setTeams(prev);
        setError(getErrorMessage(err, t("Couldn't recolor the team. Please try again.")));
      }
    });
  };

  /** Set (or clear) a team's in-game clan-chat tag (optimistic; reverts on
   * failure). Clearing sends null, which restores the tag derived from the
   * team's name — the server owns that derivation, so `chat_tag` is left for
   * the next read to correct rather than guessed at here. */
  const onTagTeam = (teamId: number, short_tag: string | null) => {
    const prev = teams;
    setTeams((ts) =>
      ts.map((t) =>
        t.id === teamId ? { ...t, short_tag, chat_tag: short_tag ?? t.chat_tag } : t,
      ),
    );
    setError(null);
    startTransition(async () => {
      try {
        await updateEventTeam(groupId, event.id, teamId, { short_tag });
      } catch (err) {
        setTeams(prev);
        setError(getErrorMessage(err, t("Couldn't set the chat tag. Please try again.")));
      }
    });
  };

  /** Delete a team and its roster/progress (optimistic; reverts on failure). */
  const onDeleteTeam = (teamId: number) => {
    const prev = teams;
    setTeams((ts) => ts.filter((t) => t.id !== teamId));
    setError(null);
    startTransition(async () => {
      try {
        await deleteEventTeam(groupId, event.id, teamId);
      } catch (err) {
        setTeams(prev);
        setError(getErrorMessage(err, t("Couldn't delete the team. Please try again.")));
      }
    });
  };

  return (
    // The manager sets its own width (the pages no longer cap it): the Board
    // tab spreads out so the board and its task palette both have room,
    // every other tab is as wide as the rest of the group pages.
    <div className={`space-y-10 ${tab === "board" ? "max-w-7xl" : "max-w-6xl"}`}>
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <Link
                href={(groupId == null ? "/admin/events" : `/groups/${groupId}/events`) as Route}
                className="text-osrs-parchment-dark/60 text-sm hover:text-osrs-gold-bright"
              >
                {t("← Back to events")}
              </Link>
              <div className="mt-1 flex items-center gap-2">
                <h2 className="text-osrs-gold text-xl font-bold">{event.name}</h2>
                <StatusChip status={event.status} />
                {groupId == null && (
                  <span className="bg-osrs-gold/15 text-osrs-gold rounded px-1.5 py-0.5 text-xs">
                    {t("Global")}
                  </span>
                )}
                {isClanVsClan && (
                  <span className="bg-osrs-gold/15 text-osrs-gold rounded px-1.5 py-0.5 text-xs">
                    {t(EVENT_MODE_LABELS.clan_vs_clan)}
                  </span>
                )}
                {event.visibility === "private" && (
                  <span
                    className="bg-osrs-bronze/25 text-osrs-parchment-dark/80 rounded px-1.5 py-0.5 text-xs"
                    title={t("Only participating members and admins can see this event")}
                  >
                    {t("Private")}
                  </span>
                )}
              </div>
              <span className="text-osrs-parchment-dark/60 text-sm">
                {individualRace
                  ? raceTakesSignups(event)
                    ? t("players sign up")
                    : t("the whole clan")
                  : FORMATION_SHORT[event.formation_mode]
                    ? t(FORMATION_SHORT[event.formation_mode]!)
                    : event.formation_mode.replace(/_/g, " ")}
                {event.join_requires_code ? ` · ${t("join code set")}` : ""}
                {" · "}
                {t(SUBMISSION_POLICY_LABELS[event.submission_policy]).toLowerCase()}
              </span>
            </div>
            <div className="flex items-center gap-4">
              {event.status === "draft" && (
                <Link
                  href={
                    (groupId == null
                      ? `/admin/events/new?event=${event.id}`
                      : `/groups/${groupId}/events/new?event=${event.id}`) as Route
                  }
                  className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright text-sm"
                  title={t("Walk through the remaining setup step by step")}
                >
                  {t("Guided setup")}
                </Link>
              )}
              <button
                data-setting="edit-details"
                onClick={() => selectTab("general")}
                className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright text-sm"
                title={t("Name, dates, sign-ups, review rules and privacy")}
              >
                {t("Edit details")}
              </button>
              {groupId != null && event.status !== "draft" && (
                <Link
                  href={`/groups/${groupId}/events/${event.id}/effort` as Route}
                  className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright text-sm"
                  title={t("Who's actually putting time into this event's bosses — and who has gone quiet")}
                >
                  {t("Effort report")}
                </Link>
              )}
              {siteHref && (
                <Link
                  href={siteHref as Route}
                  className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright text-sm"
                  title={t("Give this event its own address with a page you design")}
                >
                  {t("Event site")}
                </Link>
              )}
              <Link
                href={`/events/${event.id}` as Route}
                className="text-osrs-gold-bright text-sm hover:underline"
              >
                {t("View public page →")}
              </Link>
            </div>
          </div>

          {/* Lifecycle (Task 21): scheduled window + explicit transitions. */}
          <div className="border-osrs-bronze/20 flex flex-wrap items-center gap-x-4 gap-y-2 rounded border p-3 text-sm">
            <span className="text-osrs-parchment-dark/70">
              {event.status === "draft" &&
                (event.starts_at ? (
                  isCompetitionKind(event.kind) && !raceTakesSignups(event) ? (
                    rich(t, "Scheduled to start <time/>. It goes live on its own then, if it passes the checks.", {
                      time: () => <LocalTime unix={event.starts_at!} />,
                    })
                  ) : (
                    rich(
                      t,
                      "Scheduled to start <time/> — it goes live on its own then, if it passes the checks. Sign-ups are already open: share the event link now.",
                      { time: () => <LocalTime unix={event.starts_at!} /> },
                    )
                  )
                ) : (
                  t("Draft — not scheduled; activate it manually when it's ready")
                ))}
              {event.status === "active" &&
                (() => {
                  const times = {
                    since: () => <LocalTime unix={event.activated_at!} />,
                    ends: () => <LocalTime unix={event.ends_at!} />,
                  };
                  if (event.activated_at) {
                    return event.ends_at
                      ? rich(t, "Live since <since/> · ends <ends/>", times)
                      : rich(t, "Live since <since/> · no scheduled end", times);
                  }
                  return event.ends_at
                    ? rich(t, "Live · ends <ends/>", times)
                    : t("Live · no scheduled end");
                })()}
              {event.status === "past" &&
                (event.ended_at
                  ? rich(t, "Ended <time/>", { time: () => <LocalTime unix={event.ended_at!} /> })
                  : t("Ended"))}
              {/* Recurring schedule (web82a): the event's dates above are its
                  overall life; this is when scoring is actually open inside
                  them, so both lines have to be visible at once. */}
              {event.schedule && (
                <span className="mt-1 block text-xs">
                  <span className="text-osrs-parchment-dark/70">
                    ⏱ {event.schedule.summary ?? t("Runs on a recurring schedule")} ·{" "}
                    {t.plural(
                      event.schedule.window_count,
                      "{count} scoring window",
                      "{count} scoring windows",
                    )}
                  </span>{" "}
                  <ScoringWindowBadge schedule={event.schedule} status={event.status} />
                </span>
              )}
              {/* Who can already open the page — a draft is off the public
                  list either way, but a public one is link-shareable now. */}
              {event.status === "draft" && (
                <span className="text-osrs-parchment-dark/50 mt-1 block text-xs">
                  {event.visibility === "private"
                    ? t("Private — the link only opens for your group and event admins.")
                    : t("Off the public events list until it starts, but the link opens for anyone — safe to share in Discord.")}
                </span>
              )}
            </span>
            <span className="ml-auto flex items-center gap-2">
              {event.status === "draft" && (
                <>
                  <button
                    data-setting="check-readiness"
                    onClick={onCheckReadiness}
                    disabled={pending}
                    className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:text-osrs-gold-bright hover:border-osrs-gold/40 rounded border px-3 py-1.5 text-sm font-medium disabled:opacity-50"
                  >
                    {pending ? t("Checking…") : t("Check readiness")}
                  </button>
                  {scheduledDraft ? (
                    confirmingStartNow ? (
                      <>
                        <span className="text-osrs-parchment-dark/70 text-xs">
                          {rich(
                            t,
                            "Start now instead of <time/>? Scoring and the start announcement begin immediately.",
                            { time: () => <LocalTime unix={event.starts_at!} /> },
                          )}
                        </span>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => onActivate(true)}
                          disabled={pending}
                        >
                          {pending ? t("Starting…") : t("Yes, start now")}
                        </Button>
                        <button
                          onClick={() => setConfirmingStartNow(false)}
                          disabled={pending}
                          className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm"
                        >
                          {t("Cancel")}
                        </button>
                      </>
                    ) : (
                      <button
                        data-setting="activate-event"
                        onClick={() => setConfirmingStartNow(true)}
                        disabled={pending}
                        className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:text-osrs-gold-bright hover:border-osrs-gold/40 rounded border px-3 py-1.5 text-sm font-medium disabled:opacity-50"
                        title={t("It starts on its own at the scheduled time — use this only to begin early")}
                      >
                        {t("Start now instead")}
                      </button>
                    )
                  ) : (
                    <Button
                      data-setting="activate-event"
                      variant="primary"
                      size="sm"
                      onClick={() => onActivate()}
                      disabled={pending}
                    >
                      {pending ? t("Activating…") : t("Activate")}
                    </Button>
                  )}
                </>
              )}
              {event.status === "active" &&
                (confirmingEnd ? (
                  <>
                    <span className="text-osrs-parchment-dark/70 text-xs">
                      {t("End the event now? This can't be undone.")}
                    </span>
                    <button
                      onClick={onEnd}
                      disabled={pending}
                      className="bg-osrs-red/80 text-osrs-parchment hover:bg-osrs-red rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
                    >
                      {pending ? t("Ending…") : t("Yes, end it")}
                    </button>
                    <button
                      onClick={() => setConfirmingEnd(false)}
                      disabled={pending}
                      className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm"
                    >
                      {t("Cancel")}
                    </button>
                  </>
                ) : (
                  <button
                    data-setting="end-event"
                    onClick={() => setConfirmingEnd(true)}
                    disabled={pending}
                    className="border-osrs-red/50 text-osrs-red hover:bg-osrs-red/10 rounded border px-3 py-1.5 text-sm font-medium disabled:opacity-50"
                  >
                    {t("End event")}
                  </button>
                ))}
            </span>
          </div>

          {readiness && (
            <ReadinessPanel
              readiness={readiness}
              onGoto={(target) => {
                const t = READINESS_TARGET_TAB[target];
                if (t) selectTab((event.kind === "loot_rush" || event.kind === "luck_ladder") && (t === "tasks" || t === "board") ? event.kind : t);
              }}
              onDismiss={() => setReadiness(null)}
            />
          )}

          {/* Save the event's structure for re-use ("Saving/Rerunning Events"). */}
          <div data-setting="save-template" className="flex justify-end">
            <EventTemplateSaver groupId={groupId} eventId={event.id} eventName={event.name} />
          </div>

          {/* Danger zone: permanently delete the event (drafts + ended only; a
              live event must be ended first, enforced by the backend too). */}
          <div className="border-osrs-red/30 flex flex-wrap items-center justify-between gap-2 rounded border border-dashed p-3">
            <div className="text-osrs-parchment-dark/70 text-xs">
              {rich(
                t,
                "<b>Danger zone</b> — permanently delete this event and all of its tasks, teams, rosters and history.",
                { b: (c) => <span className="text-osrs-red/90 font-medium">{c}</span> },
              )}
              {event.status === "active" && ` ${t("End the event before it can be deleted.")}`}
            </div>
            <button
              type="button"
              data-setting="delete-event"
              onClick={() => setDeleteConfirm("")}
              disabled={pending || event.status === "active"}
              title={
                event.status === "active"
                  ? t("End the event before deleting it")
                  : t("Permanently delete this event")
              }
              className="border-osrs-red/50 text-osrs-red hover:bg-osrs-red/10 rounded border px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t("Delete event")}
            </button>
          </div>
        </div>

      {error && <Alert variant="error">{error}</Alert>}

      {/* Type-to-confirm delete modal (explicit confirmation). */}
      {deleteConfirm !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t("Confirm event deletion")}
        >
          <div className="bg-osrs-brown border-osrs-bronze/40 w-full max-w-md space-y-3 rounded-lg border p-5 shadow-xl">
            <h3 className="text-osrs-gold text-lg font-bold">{t("Delete this event?")}</h3>
            <p className="text-osrs-parchment-dark/80 text-sm">
              {rich(
                t,
                "This permanently removes <name/> and everything in it — tasks, teams, rosters, and all progress & completion history. This <em>cannot be undone</em>.",
                {
                  name: () => <strong className="text-osrs-parchment">{event.name}</strong>,
                  em: (c) => <em>{c}</em>,
                },
              )}
            </p>
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t("Type the event name to confirm")}
              </span>
              <input
                autoFocus
                value={deleteConfirm}
                onChange={(e) => setDeleteConfirm(e.target.value)}
                placeholder={event.name}
                className={`${field} w-full`}
              />
            </label>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                disabled={pending}
                className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm"
              >
                {t("Cancel")}
              </button>
              <button
                type="button"
                onClick={onDeleteEvent}
                disabled={
                  pending ||
                  // Collapse internal whitespace like the backend does: the
                  // name renders with runs of spaces folded to one, so a name
                  // stored with a double space could never be typed to match.
                  deleteConfirm.trim().toLowerCase().split(/\s+/).join(" ") !==
                    event.name.trim().toLowerCase().split(/\s+/).join(" ")
                }
                className="bg-osrs-red/80 text-osrs-parchment hover:bg-osrs-red rounded px-3 py-1.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              >
                {pending ? t("Deleting…") : t("Delete permanently")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tabbed sections (web48a): one bar instead of an endless scroll.
          t61: captioned and set on its own tinted strip so this bar can never
          be mistaken for the group-dashboard nav further up the page. */}
      <div data-setting-tabs className="bg-osrs-brown-dark/30 scroll-mt-20 rounded-t-lg px-2 pt-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1">
          <p className="text-osrs-parchment-dark/50 text-[11px] font-semibold uppercase tracking-wide">
            {t("Event settings")}
          </p>
          {/* Find a setting by name (Ctrl/Cmd+K or "/"). */}
          <EventSettingsSearch eventId={event.id} context={searchContext} onPick={pickSetting} />
        </div>
        <div
          className="border-osrs-bronze/25 flex flex-wrap gap-1 border-b pb-px"
          role="tablist"
          aria-label={t("Event settings sections")}
        >
          {/* Which tabs this event has: lib/event-settings-search.ts. */}
          {MANAGER_TABS.filter(
            (tabDef) =>
              visibleManagerTabs(searchContext).includes(tabDef.key) ||
              // Opened from the Competition tab's link: show where you are.
              (tabDef.key === "teams" && tab === "teams"),
          ).map((tabDef) => (
            <button
              key={tabDef.key}
              type="button"
              role="tab"
              aria-selected={tab === tabDef.key}
              onClick={() => selectTab(tabDef.key)}
              className={`-mb-px rounded-t px-3 py-2 text-sm font-medium ${
                tab === tabDef.key
                  ? "border-osrs-bronze/25 bg-osrs-brown-dark/40 text-osrs-gold border border-b-transparent"
                  : "text-osrs-parchment-dark/60 hover:text-osrs-gold-bright"
              }`}
            >
              {t(managerTabLabel(tabDef.key, searchContext))}
              {/* Unsaved-work marker, so a switched-away Discord draft is
                  visible from any tab. */}
              {((tabDef.key === "discord" && discordDirty) || (tabDef.key === "general" && generalDirty)) && (
                <span className="text-osrs-gold-bright ml-1" title={t("Unsaved changes")}>
                  ●
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* General setup: name, dates, sign-ups, review rules, privacy. */}
      <section data-setting-tab="general" className={tab === "general" ? "" : "hidden"}>
        <EventGeneralSetup
          groupId={groupId}
          event={event}
          teams={teams}
          onSaved={applyDetail}
          onDirtyChange={setGeneralDirty}
        />
      </section>

      {event.kind === "luck_ladder" && groupId != null && (
        <section data-setting-tab="luck_ladder" hidden={tab !== "luck_ladder"}>
          <LadderEditor key={event.id} groupId={groupId} event={event} />
        </section>
      )}
      {event.kind === "loot_rush" && groupId != null && (
        <section data-setting-tab="loot_rush" hidden={tab !== "loot_rush"}>
          <LootRushManager key={event.id} groupId={groupId} event={event} />
        </section>
      )}

      {/* Competition (sotw/botw, web105a) */}
      {isCompetitionKind(event.kind) && (
        <section data-setting-tab="competition" className={tab === "competition" ? "" : "hidden"}>
          <div className="mb-4 flex items-center justify-between">
            <h3 className="heading-rule text-osrs-gold pb-1 text-lg font-semibold">
              {t("Competition")}
            </h3>
            {event.status === "draft" && (
              <Button
                variant="secondary"
                size="sm"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    setError(null);
                    try {
                      const res = await updateGroupEvent(groupId, event.id, {
                        competition: competitionInput,
                      });
                      if (!res.ok) {
                        setError(res.message);
                        return;
                      }
                      applyDetail(res.event);
                      setCompetitionInput(competitionBlockToInput(res.event.competition));
                    } catch (err) {
                      setError(
                        getErrorMessage(err, t("Couldn't save the competition settings.")),
                      );
                    }
                  })
                }
              >
                {pending ? t("Saving…") : t("Save competition settings")}
              </Button>
            )}
          </div>
          {searchContext.wholeClan && (
            <p className="text-osrs-parchment-dark/70 mb-4 text-sm">
              {t("Every clan member is entered automatically.")}{" "}
              <button
                type="button"
                onClick={() => selectTab("teams")}
                className="text-osrs-gold-bright hover:underline"
              >
                {t("Add or remove a player by hand")}
              </button>
            </p>
          )}
          <CompetitionSetup
            kind={event.kind}
            groupId={groupId}
            event={event}
            value={competitionInput}
            onChange={setCompetitionInput}
            onSaveDraft={async (input) => {
              try {
                const res = await updateGroupEvent(groupId, event.id, {
                  competition: input,
                });
                if (res.ok) {
                  applyDetail(res.event);
                  setCompetitionInput(competitionBlockToInput(res.event.competition));
                }
                return res;
              } catch (err) {
                return {
                  ok: false,
                  message: getErrorMessage(err, t("Couldn't save the competition settings.")),
                };
              }
            }}
            onEventUpdated={(d) => {
              applyDetail(d);
              setCompetitionInput(competitionBlockToInput(d.competition));
            }}
            disabled={event.status !== "draft"}
          />
        </section>
      )}

      {/* Tasks */}
      {event.kind !== "luck_ladder" && event.kind !== "loot_rush" && <section data-setting-tab="tasks" className={tab === "tasks" ? "" : "hidden"}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="heading-rule text-osrs-gold pb-1 text-lg font-semibold">{t("Tasks")}</h3>
          <span className="flex items-center gap-2">
            {/* web68a: ended events are frozen records — no structural edits. */}
            {structuralFrozen && (
              <span className="text-osrs-parchment-dark/50 text-xs">
                {t("Event ended — tasks are locked.")}
              </span>
            )}
            {!generatorOpen && !structuralFrozen && event.kind !== "loot_sweep" && !isCompetitionKind(event.kind) && (
              <button
                onClick={() => {
                  setGeneratorOpen(true);
                  setLibraryOpen(false);
                  setImportOpen(false);
                  setTaskFormFor(null);
                }}
                className="border-osrs-gold/50 text-osrs-gold hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-3 py-1.5 text-sm font-medium"
                title={t("Build a balanced set of tasks sized to your event")}
              >
                {t("Fill for me")}
              </button>
            )}
            {!importOpen && !structuralFrozen && !isCompetitionKind(event.kind) && (
              <button
                onClick={() => {
                  setImportOpen(true);
                  setOrderOpen(false);
                  setLibraryOpen(false);
                  setGeneratorOpen(false);
                  setTaskFormFor(null);
                }}
                className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-3 py-1.5 text-sm font-medium"
                title={t("Add tasks from a spreadsheet (CSV)")}
              >
                {t("Import")}
              </button>
            )}
            {tasks.length > 0 && !isCompetitionKind(event.kind) && (
              <span data-setting="tasks-export" className="inline-flex">
                <EventTaskExportButton
                  groupId={groupId}
                  eventId={event.id}
                  className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-3 py-1.5 text-sm font-medium disabled:opacity-60"
                />
              </span>
            )}
            {isSweep && !orderOpen && !structuralFrozen && sweepSets.length > 1 && (
              <button
                data-setting="tasks-set-order"
                onClick={() => {
                  setOrderOpen(true);
                  setLibraryOpen(false);
                  setGeneratorOpen(false);
                  setImportOpen(false);
                  setTaskFormFor(null);
                }}
                className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-3 py-1.5 text-sm font-medium"
                title={t("Change the order the board lists sets in")}
              >
                {t("Reorder sets")}
              </button>
            )}
            {!libraryOpen && !structuralFrozen && (
              <button
                onClick={() => {
                  setOrderOpen(false);
                  setLibraryOpen(true);
                  setGeneratorOpen(false);
                  setImportOpen(false);
                  setTaskFormFor(null);
                }}
                className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-3 py-1.5 text-sm font-medium"
                title={t("Copy a preset, a task another clan shared publicly, or one of your clan's private saves")}
              >
                {t("From library")}
              </button>
            )}
            {taskFormFor !== -1 && !structuralFrozen && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setTaskFormFor(-1);
                  setOrderOpen(false);
                  setLibraryOpen(false);
                  setGeneratorOpen(false);
                  setImportOpen(false);
                }}
              >
                {t("New task")}
              </Button>
            )}
          </span>
        </div>
        {/* web187a: split the public task list into tabs. A sweep shows its
            matrix and a race its board, not the task list, so neither gets tabs. */}
        {event.kind !== "loot_sweep" && !isCompetitionKind(event.kind) && (
          <div data-setting="task-tabs">
          <EventTaskTabsEditor
            groupId={groupId}
            eventId={event.id}
            initial={event.task_tabs}
            taskCountByTab={taskCountByTab}
            onSaved={(saved) => {
              setEvent((prev) => ({ ...prev, task_tabs: saved.task_tabs }));
              // Tasks in a removed tab came back with no tab.
              const tabById = new Map(saved.tasks.map((x) => [x.id, x.tab ?? null]));
              setTasks((prev) => prev.map((x) => ({ ...x, tab: tabById.has(x.id) ? tabById.get(x.id) : x.tab })));
            }}
          />
          </div>
        )}
        {generatorOpen && (
          <div data-setting="tasks-generator" className="mb-4">
            <EventTaskGenerator
              groupId={groupId}
              eventId={event.id}
              onAdded={(added) => setTasks((prev) => [...prev, ...added])}
              onClose={() => setGeneratorOpen(false)}
            />
          </div>
        )}
        {importOpen && (
          <div data-setting="tasks-import" className="mb-4">
            <EventTaskImportPanel
              groupId={groupId}
              eventId={event.id}
              onImported={async () => applyDetail(await reloadGroupEvent(groupId, event.id))}
              onClose={() => setImportOpen(false)}
            />
          </div>
        )}
        {orderOpen && isSweep && (
          <div className="mb-4">
            <LootSweepSetOrder
              groupId={groupId}
              eventId={event.id}
              sets={sweepSets}
              onSaved={(order) => {
                setTasks((prev) => applySweepOrder(prev, order));
                setOrderOpen(false);
              }}
              onClose={() => setOrderOpen(false)}
            />
          </div>
        )}
        {libraryOpen && (
          <div data-setting="tasks-library" className="mb-4">
            <EventTaskLibraryPicker
              groupId={groupId}
              eventId={event.id}
              isBoardGame={event.kind === "board_game"}
              lootSweep={
                isSweep
                  ? {
                      sets: sweepSets,
                      onMerged: (merged) => {
                        clearTaskRequirementsCache();
                        setTasks((prev) => prev.map((x) => (x.id === merged.id ? merged : x)));
                      },
                    }
                  : undefined
              }
              onAdded={(t) => setTasks((prev) => [...prev, t])}
              onBulkAdded={(added) => setTasks((prev) => [...prev, ...added])}
              onClose={() => setLibraryOpen(false)}
            />
          </div>
        )}
        {taskFormFor === -1 && (
          <div data-setting="tasks-new" className="mb-4">
            {boardLayout?.editable && boardLayout.slots.length > 0 && (
              <label className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-osrs-parchment-dark/80">
                  {boardLayout.kind === "board" ? t("Place on tile") : t("Place on the board")}
                </span>
                <select
                  value={newTaskSlot ?? ""}
                  onChange={(e) =>
                    setNewTaskSlot(e.target.value === "" ? null : Number(e.target.value))
                  }
                  className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold max-w-full rounded border px-2 py-1.5 text-sm outline-none"
                >
                  <option value="">{t("Not on the board yet")}</option>
                  {boardLayout.slots.map((sl) => {
                    const holder = sl.taskId != null ? tasks.find((x) => x.id === sl.taskId) : null;
                    return (
                      <option key={sl.idx} value={sl.idx}>
                        {sl.name}
                        {holder
                          ? t(": replaces {task}", { task: holder.label })
                          : sl.empty
                            ? t(" (empty)")
                            : ""}
                      </option>
                    );
                  })}
                </select>
              </label>
            )}
            <EventTaskFormWithAi
              groupId={groupId}
              eventId={event.id}
              liveEvent={liveTaskEvent}
              eventTasks={tasks}
              repeatAllowed={(event.kind ?? "standard") === "standard"}
              taskTabs={event.task_tabs?.tabs}
              onSaved={(t) => {
                setTasks((prev) => [...prev, t]);
                setTaskFormFor(null);
                if (newTaskSlot != null && boardLayout?.editable) {
                  setPinRequest({ idx: newTaskSlot, taskId: t.id, nonce: Date.now() });
                }
                setNewTaskSlot(null);
              }}
              onCancel={() => {
                setTaskFormFor(null);
                setNewTaskSlot(null);
              }}
            />
          </div>
        )}

        {tasks.length > 0 && (
          <TaskSearchBar
            tasks={tasks}
            value={taskFilter}
            onChange={setTaskFilter}
            shown={visibleTasks.length}
          />
        )}

        {tasks.length ? (
          <ul className="divide-osrs-bronze/20 divide-y">
            {visibleTasks.map((task) =>
              taskFormFor === task.id ? (
                <li key={task.id} className="py-2.5">
                  <EventTaskFormWithAi
                    groupId={groupId}
                    eventId={event.id}
                    initial={task}
                    liveEvent={liveTaskEvent}
                    eventTasks={tasks}
                    repeatAllowed={(event.kind ?? "standard") === "standard"}
                    taskTabs={event.task_tabs?.tabs}
                    onSaved={(updated) => {
                      // "What counts" is cached per task; an edit changes it.
                      clearTaskRequirementsCache();
                      // The form never sends a set's board position; the
                      // server keeps it, so keep it here too.
                      const kept = isSweep ? carrySweepPosition(task, updated) : updated;
                      setTasks((prev) => prev.map((x) => (x.id === task.id ? kept : x)));
                      setTaskFormFor(null);
                    }}
                    onCancel={() => setTaskFormFor(null)}
                  />
                </li>
              ) : (
                <li key={task.id} className="py-2.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span>
                      <span className="text-osrs-parchment-dark/50 mr-2 text-xs uppercase">
                        {t(TASK_TYPE_LABELS[task.type])}
                      </span>
                      {slotTags?.get(task.id) && (
                        <span
                          className="text-osrs-gold mr-1.5 font-semibold"
                          title={t("The board tile(s) this task is pinned to")}
                        >
                          {slotTags.get(task.id)}
                        </span>
                      )}
                      {task.label}
                      {taskGoal(task, t) && (
                        <span className="text-osrs-parchment-dark/60"> — {taskGoal(task, t)}</span>
                      )}
                      {task.points > 0 && (
                        <span className="text-osrs-gold-bright ml-2 text-xs">
                          {t("{points} pts", { points: task.points })}
                        </span>
                      )}
                      {task.difficulty && (
                        <span className="border-osrs-gold/30 text-osrs-gold/80 ml-2 rounded border px-1 text-[10px]">
                          {t(TASK_DIFFICULTY_LABELS[task.difficulty])}
                        </span>
                      )}
                      {(() => {
                        const repeat = taskRepeat(task, event.kind);
                        return repeat ? (
                          <span className="text-osrs-parchment-dark/60 ml-2 text-xs">
                            {repeatBadge(repeat, t)}
                          </span>
                        ) : null;
                      })()}
                      {(event.task_tabs?.tabs.length ?? 0) > 0 && (
                        <span
                          className="border-osrs-gold/30 text-osrs-gold/80 ml-2 rounded border px-1 text-[10px]"
                          title={t("The tab this task is listed under on the event page")}
                        >
                          {event.task_tabs?.tabs.find((tab) => tab.key === task.tab)?.label ?? t("Other")}
                        </span>
                      )}
                      {task.visibility === "private" && (
                        <span
                          className="border-osrs-bronze/40 text-osrs-parchment-dark/70 ml-2 rounded border px-1 text-[10px] uppercase"
                          title={t("Library copy saved privately — other clans can't reuse this task")}
                        >
                          {t("private")}
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <label
                        className="text-osrs-parchment-dark/60 flex cursor-pointer items-center gap-1 text-xs"
                        title={t("Completions of this task queue for admin review")}
                      >
                        <input
                          type="checkbox"
                          checked={task.requires_confirmation}
                          onChange={() => onToggleTaskReview(task)}
                          disabled={pending || structuralFrozen}
                          className="size-3.5"
                        />
                        {t("review")}
                      </label>
                      <button
                        onClick={() => {
                          setTaskFormFor(task.id);
                          setConfirmRemoveTask(null);
                        }}
                        disabled={structuralFrozen}
                        className="text-osrs-parchment-dark/70 hover:bg-osrs-bronze/15 rounded px-2 py-1 text-xs disabled:opacity-50"
                      >
                        {t("Edit")}
                      </button>
                      <button
                        onClick={() => setConfirmRemoveTask(task.id)}
                        disabled={pending || structuralFrozen}
                        className="text-osrs-red hover:bg-osrs-red/10 rounded px-2 py-1 text-xs disabled:opacity-50"
                      >
                        {t("Remove")}
                      </button>
                    </span>
                  </div>
                  {/* Proof-read what was actually built: a 39-pet allow list
                      or a 60-item point pool is invisible in the one-line
                      goal, so an organiser had no way to check a task short
                      of reopening the editor. Fetches only when opened. */}
                  <div className="mt-2">
                    <TaskRequirementsDisclosure eventId={event.id} taskId={task.id} />
                  </div>
                  {confirmRemoveTask === task.id && (
                    <div className="border-osrs-red/30 bg-osrs-red/5 mt-2 rounded border p-2 text-xs">
                      <p className="text-osrs-parchment-dark/80">
                        {event.has_bingo
                          ? rich(
                              t,
                              "Remove <task/>? Progress and completions for this task are erased; any board cell it fills stays on the board, unbound, ready to be given a new task in the designer. This can't be undone.",
                              { task: () => <span className="font-medium">{task.label}</span> },
                            )
                          : rich(
                              t,
                              "Remove <task/>? Progress and completions for this task are erased. This can't be undone.",
                              { task: () => <span className="font-medium">{task.label}</span> },
                            )}
                      </p>
                      {taskHasScoredProgress(task.id) ? (
                        /* web68a: teams already scored this task — the person
                           removing it decides what happens to those points. */
                        <>
                          <p className="text-osrs-parchment-dark/70 mt-1">
                            {t("Teams have already earned points from this task. Take those points back, or let the scores stand?")}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => onRemoveTask(task.id, "revoke")}
                              disabled={pending}
                              className="bg-osrs-red/80 hover:bg-osrs-red text-osrs-parchment rounded px-3 py-1 text-xs font-medium disabled:opacity-50"
                            >
                              {t("Remove & revoke points")}
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveTask(task.id, "keep_scores")}
                              disabled={pending}
                              className="border-osrs-red/50 text-osrs-red hover:bg-osrs-red/10 rounded border px-3 py-1 text-xs font-medium disabled:opacity-50"
                            >
                              {t("Remove, keep scores")}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveTask(null)}
                              className="text-osrs-parchment-dark/70 hover:text-osrs-parchment rounded px-2 py-1 text-xs"
                            >
                              {t("Cancel")}
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            onClick={() => onRemoveTask(task.id)}
                            disabled={pending}
                            className="bg-osrs-red/80 hover:bg-osrs-red text-osrs-parchment rounded px-3 py-1 text-xs font-medium disabled:opacity-50"
                          >
                            {t("Remove task")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveTask(null)}
                            className="text-osrs-parchment-dark/70 hover:text-osrs-parchment rounded px-2 py-1 text-xs"
                          >
                            {t("Cancel")}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              ),
            )}
            {!visibleTasks.length && (
              <li className="text-osrs-parchment-dark/60 py-3 text-sm">
                {t("No task matches this search.")}{" "}
                <button
                  onClick={() => setTaskFilter(EMPTY_TASK_FILTER)}
                  className="text-osrs-gold-bright hover:underline"
                >
                  {t("Show all {count}", { count: tasks.length })}
                </button>
              </li>
            )}
          </ul>
        ) : (
          <EmptyState title={t("No tasks yet")} />
        )}
      </section>}

      {/* Progress matrix — the admin transparency view: every task × team
          rollup at a glance (same numbers the public pages render live). */}
      {event.kind !== "luck_ladder" && event.kind !== "loot_rush" && tasks.length > 0 && teams.length > 0 && (
        <section data-setting-tab="tasks" className={tab === "tasks" ? "" : "hidden"}>
          <h3 data-setting="tasks-progress" className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
            {t("Progress")}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[28rem] text-sm">
              <thead>
                <tr className="text-osrs-parchment-dark/60 text-left text-xs">
                  <th className="py-1.5 pr-3 font-normal">{t("Task")}</th>
                  {teams.map((tm) => (
                    <th key={tm.id} className="px-3 py-1.5 text-right font-normal">
                      {tm.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-osrs-bronze/15 divide-y">
                {orderedTasks.map((t) => {
                  const target = taskThreshold(t);
                  return (
                    <tr key={t.id}>
                      <td
                        className="text-osrs-parchment max-w-0 truncate py-1.5 pr-3"
                        title={t.label}
                      >
                        {t.label}
                      </td>
                      {teams.map((tm) => {
                        const p = (event.progress ?? []).find(
                          (row) => row.task_id === t.id && row.team_id === tm.id,
                        );
                        return (
                          <td key={tm.id} className="px-3 py-1.5 text-right tabular-nums">
                            {p?.completed ? (
                              <span className="text-osrs-green">✓</span>
                            ) : (
                              <span
                                className={
                                  p?.progress
                                    ? "text-osrs-parchment-dark/80"
                                    : "text-osrs-parchment-dark/30"
                                }
                              >
                                {formatProgressValue(t, p?.progress ?? 0)} /{" "}
                                {formatProgressValue(t, p?.target ?? target)}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Clan-vs-clan participant roster */}
      {isClanVsClan && (groupId != null || event.staff_hosted) && (
        <div data-setting-tab="teams" className={tab === "teams" ? "" : "hidden"}>
          {event.staff_hosted && groupId == null && <EventClanRosterLimits event={event} />}
          <div data-setting="participants-panel">
          <EventParticipantsPanel
            groupId={groupId}
            eventId={event.id}
            isHost={groupId == null ? Boolean(event.staff_hosted) : event.group_id === groupId}
            staffHosted={event.staff_hosted}
            rosterMin={event.clan_roster_min ?? null}
            rosterMax={event.clan_roster_max ?? null}
          />
          </div>
        </div>
      )}

      {/* Teams (an individual race's single roster shows as "Participants") */}
      {!solo && <section data-setting-tab="teams" className={tab === "teams" ? "" : "hidden"}>
        <h3 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
          {individualRace ? t("Participants") : t("Teams")}
        </h3>
        {individualRace && (
          <p className="text-osrs-parchment/70 mb-3 max-w-2xl text-sm">
            {event.competition?.participation === "signup"
              ? t("Players who sign up land here. Add or remove anyone by hand, and post the sign-up button to Discord below.")
              : t("Every clan member is entered automatically when the race starts, and the roster follows the clan. Add someone by hand here — for example a player who belongs to more than one participating clan.")}{" "}
            {t("To race in teams instead, switch the format on the Competition tab while the event is a draft.")}
          </p>
        )}
        {event.staff_hosted && (
          <p className="text-osrs-parchment/70 mb-3 text-sm">
            {t("Each clan gets one team when it accepts, and its leaders pick who plays from their sign-ups. You can still add or move players here.")}
          </p>
        )}
        {isClanVsClan && !event.staff_hosted && event.status === "draft" && (
          <p className="text-osrs-parchment/70 mb-3 text-sm">
            {t("Teams are optional. Leave them empty and, when the event starts, it runs whole clan vs whole clan — anyone in each clan competes for it. Add teams only if you want to split a clan into named squads (then every clan needs at least one).")}
          </p>
        )}
        {!individualRace && (
        <form onSubmit={onAddTeam} className="mb-4 flex flex-wrap gap-2">
          {isClanVsClan && (
            <select
              value={teamGroupId}
              onChange={(e) => setTeamGroupId(e.target.value ? Number(e.target.value) : "")}
              className={`${field} min-w-[10rem]`}
            >
              <option value="">{t("Clan…")}</option>
              {participants
                .filter((p) => p.status === "accepted")
                .map((p) => (
                  <option key={p.group_id} value={p.group_id}>
                    {p.group_name ?? t("Clan {id}", { id: p.group_id })}
                  </option>
                ))}
            </select>
          )}
          <input
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            placeholder={t("Team name")}
            disabled={structuralFrozen}
            className={`${field} min-w-[10rem] flex-1 disabled:opacity-50`}
          />
          <button
            type="submit"
            data-setting="teams-add"
            disabled={pending || !teamName.trim() || structuralFrozen}
            title={structuralFrozen ? t("Event ended — teams are locked.") : undefined}
            className="bg-osrs-bronze text-osrs-parchment hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-3 py-2 text-sm font-medium disabled:opacity-50"
          >
            {t("Add team")}
          </button>
        </form>
        )}

        {/* Admin scale/testing tool: bulk-fill teams with random ACTIVE
            members, balanced across teams. Never moves or removes anyone. */}
        {teams.length > 0 && (
          <div
            data-setting="teams-randomize"
            className="border-osrs-bronze/20 bg-osrs-brown-dark/20 mb-4 rounded border border-dashed p-3"
          >
            <p className="text-osrs-gold-bright text-sm font-medium">{t("Randomly populate (testing)")}</p>
            <p className="text-osrs-parchment-dark/60 mt-0.5 mb-2 text-xs">
              {t("Fills the teams above with randomly chosen active members, spread evenly. For quickly loading an event before a large-scale test.")}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={populateSource}
                onChange={(e) => setPopulateSource(e.target.value as "group" | "global")}
                className={`${field} min-w-[11rem]`}
                aria-label={t("Member source")}
              >
                {groupId != null && <option value="group">{t("This event's group members")}</option>}
                <option value="global">{t("All members (global)")}</option>
              </select>
              <input
                value={populateCount}
                onChange={(e) => setPopulateCount(e.target.value)}
                inputMode="numeric"
                placeholder={t("Max to add (optional)")}
                className={`${field} max-w-40`}
                aria-label={t("Maximum members to add")}
              />
              <button
                type="button"
                onClick={onPopulateRandom}
                disabled={pending}
                className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-3 py-2 text-sm disabled:opacity-50"
              >
                {pending ? t("Populating…") : t("Populate")}
              </button>
              {populateResult && (
                <span className="text-osrs-green text-xs">
                  {t.plural(populateResult.added, "Added {count} member.", "Added {count} members.")}
                </span>
              )}
            </div>
          </div>
        )}

        {teams.length ? (
          <ul data-setting="teams-roster" className="space-y-4">
            {(() => {
              const accents = teamColorMap(teams);
              return teams.map((team) => (
              <TeamRoster
                key={team.id}
                groupId={groupId}
                eventId={event.id}
                participantGroupIds={
                  isClanVsClan ? acceptedParticipantIds : groupId != null ? [groupId] : []
                }
                team={team}
                accentColor={accents.get(team.id)!}
                participants={participants}
                pending={pending}
                onAddMember={onAddMember}
                onBulkAdd={onBulkAddMembers}
                onRemoveMember={onRemoveMember}
                leadership={teamLeadership}
                onSetRole={onSetMemberRole}
                onRename={onRenameTeam}
                onColor={onColorTeam}
                onTag={onTagTeam}
                onDelete={onDeleteTeam}
                {...(event.competition && isCompetitionKind(event.kind)
                  ? { scoreText: teamScoreText(team.score, event.competition, t) }
                  : {})}
                allowDelete={!individualRace}
              />
              ));
            })()}
          </ul>
        ) : (
          <EmptyState title={t("No teams yet")} />
        )}
      </section>}

      {/* Board designer: dice board for board_game events (web44a), the
          bingo grid for everything else (Task 20). Loot Sweep has no
          designable board — its icon board is built from the set tasks. */}
      {event.kind === "luck_ladder" || event.kind === "loot_rush" || event.kind === "loot_sweep" ? null : event.kind === "conquest" ? (
        <section data-setting-tab="board" className={tab === "board" ? "" : "hidden"}>
          <h3 data-setting="board-designer" className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
            {t("Map")}
          </h3>
          <ConquestDesigner groupId={groupId} event={event} tasks={tasks} onDetail={applyDetail} />
        </section>
      ) : event.kind === "board_game" ? (
        <section data-setting-tab="board" className={tab === "board" ? "" : "hidden"}>
          <h3 data-setting="board-designer" className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
            {t("Game board")}
          </h3>
          <EventBoardDesigner
            groupId={groupId}
            event={event}
            tasks={tasks}
            onTaskUpdated={onTaskUpdated}
            onShopEnabledChange={setShopEnabled}
            onLayoutChange={setBoardLayout}
            pinRequest={pinRequest}
            onTasksAdded={(added) => setTasks((prev) => [...prev, ...added])}
          />
          <div data-setting="board-team-mover" className="mt-6">
            <EventBoardTeamMover
              groupId={groupId}
              eventId={event.id}
              live={event.status === "active"}
            />
          </div>
          {shopEnabled && (
            <div data-setting="board-shop" className="mt-6">
              <EventBoardShopConfig groupId={groupId} eventId={event.id} />
            </div>
          )}
        </section>
      ) : (
        <section data-setting-tab="board" className={tab === "board" ? "" : "hidden"}>
          <h3 data-setting="board-designer" className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
            {t("Board")}
          </h3>
          <EventBingoDesigner
            groupId={groupId}
            event={event}
            tasks={tasks}
            onSaved={(detail) => {
              // The board PUT can create/delete tasks — refresh the whole
              // manager state from the returned detail.
              applyDetail(detail);
            }}
            onTaskUpdated={onTaskUpdated}
            onLayoutChange={setBoardLayout}
            pinRequest={pinRequest}
          />
        </section>
      )}

      {/* Self-service sign-ups: pool sorting + "post to Discord" */}
      <div data-setting-tab="teams" className={tab === "teams" ? "" : "hidden"}>
        <div data-setting="signups-panel">
        <EventSignupTools
          onSoloChange={async () => applyDetail(await reloadGroupEvent(groupId, event.id))}
          groupId={groupId}
          event={event}
          teams={teams}
          participantGroupIds={
            isClanVsClan ? acceptedParticipantIds : groupId != null ? [groupId] : []
          }
        />
        </div>
      </div>

      {/* Lightning rounds: timed bonuses, any event kind (web194a). */}
      <section data-setting-tab="lightning" className={tab === "lightning" ? "" : "hidden"}>
        <h3 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
          {t("Lightning rounds")}
        </h3>
        {tab === "lightning" && (
          <LightningRoundsManager groupId={groupId} event={event} tasks={tasks} />
        )}
      </section>

      {/* Prize pot: buy-ins, donations, distribution config (web52a). */}
      <section data-setting-tab="prizes" className={tab === "prizes" ? "" : "hidden"}>
        <h3 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">{t("Prize Pot")}</h3>
        <PrizePotManager
          groupId={groupId}
          event={event}
          teams={teams}
          onEventUpdated={applyDetail}
        />
      </section>

      {/* Clan-point awards (web114a): this clan's payout for placement + EHE
          participation, with the live preview and award controls. */}
      {groupId != null && (
        <section data-setting-tab="points" className={tab === "points" ? "" : "hidden"}>
          <h3 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
            {t("Clan Points")}
          </h3>
          <EventClanPointsManager groupId={groupId} event={event} />
        </section>
      )}

      {/* Per-event Discord config, inline (web48a — used to be its own page;
          the standalone /discord route still works for old links). */}
      <section data-setting-tab="discord" className={tab === "discord" ? "" : "hidden"}>
        <h3 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">Discord</h3>
        <EventDiscordSettings
          groupId={groupId}
          eventId={event.id}
          hasSchedule={event.schedule != null}
          onDirtyChange={setDiscordDirty}
          eventKind={event.kind}
          reveal={event}
          teamRace={isTeamRace(event.competition)}
          signups={raceTakesSignups(event)}
        />
      </section>

      {/* Verification queue / ledger / manual awards (Task 18) */}
      <div data-setting-tab="review" className={tab === "review" ? "" : "hidden"}>
        <div data-setting="review-queue">
        <EventReview
          groupId={groupId}
          eventId={event.id}
          tasks={tasks}
          teams={teams}
          eventKind={event.kind}
        />
        </div>
      </div>

      {/* Full event audit log — every point + admin action, filterable (web57a) */}
      <section data-setting-tab="audit" className={tab === "audit" ? "" : "hidden"}>
        <h3 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">{t("Audit log")}</h3>
        <EventAuditLog groupId={groupId} eventId={event.id} />
      </section>
    </div>
  );
}

/** One team's roster: member list with remove, plus an add-player box with
 * live search results and pasted-list bulk add (over the group's members, or
 * all participant clans on clan-vs-clan events). */
function TeamRoster({
  groupId,
  eventId,
  participantGroupIds,
  team,
  accentColor,
  participants,
  pending,
  onAddMember,
  onBulkAdd,
  onRemoveMember,
  leadership,
  onSetRole,
  onRename,
  onColor,
  onTag,
  onDelete,
  scoreText,
  allowDelete = true,
}: {
  groupId: number | null;
  eventId: number;
  participantGroupIds: number[];
  team: EventTeam;
  /** The team's score, worded — a race's score is XP/KC, not "pts". */
  scoreText?: string;
  /** False for an individual race's roster team (it IS the race's roster). */
  allowDelete?: boolean;
  /** Effective accent (assigned color, else palette fallback) for the dot. */
  accentColor: string;
  participants: EventParticipant[];
  pending: boolean;
  onAddMember: (teamId: number, player: { id: number; name: string; guest?: boolean }) => void;
  onBulkAdd: (teamId: number, names: string[]) => Promise<EventTeamBulkAddResult>;
  onRemoveMember: (teamId: number, playerId: number) => void;
  /** Team leadership (web48a); null when the event doesn't run it. */
  leadership: { coLeaders: boolean; editable: boolean; gatesTurns: boolean } | null;
  onSetRole: (teamId: number, playerId: number, role: EventTeamRole | null) => void;
  onRename: (teamId: number, name: string) => void;
  onColor: (teamId: number, color: string | null) => void;
  onTag: (teamId: number, shortTag: string | null) => void;
  onDelete: (teamId: number) => void;
}) {
  const t = useT();
  const members = team.members ?? [];
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(team.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pickingColor, setPickingColor] = useState(false);
  const [editingTag, setEditingTag] = useState(false);
  const [draftTag, setDraftTag] = useState(team.short_tag ?? "");

  const clanLabel =
    team.group_id != null
      ? (participants.find((p) => p.group_id === team.group_id)?.group_name ??
        t("Clan {id}", { id: team.group_id }))
      : null;

  const searchPlayers = (q: string) => {
    const searchGids = team.group_id != null ? [team.group_id] : participantGroupIds;
    return searchParticipantPlayers(groupId, eventId, searchGids, q);
  };

  return (
    <li className="border-osrs-bronze/20 rounded border p-3">
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const next = draftName.trim();
            if (!next) return;
            if (next !== team.name) onRename(team.id, next);
            setEditing(false);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            maxLength={80}
            autoFocus
            className={`${field} min-w-[10rem] flex-1`}
          />
          <button
            type="submit"
            disabled={pending || !draftName.trim()}
            className="bg-osrs-bronze text-osrs-parchment hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-3 py-1.5 text-xs font-medium disabled:opacity-50"
          >
            {t("Save")}
          </button>
          <button
            type="button"
            onClick={() => {
              setDraftName(team.name);
              setEditing(false);
            }}
            className="text-osrs-parchment-dark/70 hover:text-osrs-parchment rounded px-2 py-1.5 text-xs"
          >
            {t("Cancel")}
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2 font-medium">
            <button
              type="button"
              onClick={() => {
                setPickingColor((v) => !v);
                setConfirmDelete(false);
              }}
              disabled={pending}
              title={t("Team color")}
              aria-label={t("Change {team}'s color", { team: team.name })}
              className="border-osrs-bronze/40 hover:border-osrs-gold inline-block size-3.5 shrink-0 cursor-pointer rounded-full border disabled:opacity-50"
              style={{ backgroundColor: accentColor }}
            />
            {team.name}
            {clanLabel && (
              <span className="text-osrs-parchment-dark/50 ml-1 text-xs">({clanLabel})</span>
            )}
            {team.chat_tag && (
              <button
                type="button"
                onClick={() => {
                  setDraftTag(team.short_tag ?? "");
                  setEditingTag((v) => !v);
                  setPickingColor(false);
                  setConfirmDelete(false);
                }}
                disabled={pending}
                title={t("Tag shown beside this team's players in game clan chat")}
                aria-label={t("Change {team}'s clan chat tag", { team: team.name })}
                className="border-osrs-bronze/40 hover:border-osrs-gold cursor-pointer rounded border px-1 py-0.5 font-mono text-[0.65rem] leading-none disabled:opacity-50"
                style={{ color: accentColor }}
              >
                [{team.chat_tag}]
              </button>
            )}
          </span>
          <div className="flex items-center gap-1">
            <span className="text-osrs-parchment-dark/60 mr-1 text-xs">
              {t.plural(members.length, "{count} player · {score}", "{count} players · {score}", {
                score: scoreText ?? t("{points} pts", { points: team.score }),
              })}
            </span>
            <button
              type="button"
              onClick={() => {
                setDraftName(team.name);
                setEditing(true);
                setConfirmDelete(false);
              }}
              disabled={pending}
              className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright rounded px-2 py-1 text-xs disabled:opacity-50"
            >
              {t("Rename")}
            </button>
            {allowDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                disabled={pending}
                className="text-osrs-red hover:bg-osrs-red/10 rounded px-2 py-1 text-xs disabled:opacity-50"
              >
                {t("Delete")}
              </button>
            )}
          </div>
        </div>
      )}

      {pickingColor && !editing && (
        <div className="border-osrs-bronze/30 mt-2 flex flex-wrap items-center gap-1.5 rounded border p-2">
          {TEAM_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                onColor(team.id, c);
                setPickingColor(false);
              }}
              disabled={pending}
              title={c}
              aria-label={t("Set color {color}", { color: c })}
              className={`size-5 cursor-pointer rounded-full border transition-transform hover:scale-110 disabled:opacity-50 ${
                team.color === c ? "border-osrs-gold border-2" : "border-osrs-bronze/40"
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
          <label
            className="border-osrs-bronze/40 hover:border-osrs-gold relative size-5 cursor-pointer overflow-hidden rounded-full border bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]"
            title={t("Custom color")}
          >
            <input
              type="color"
              value={team.color ?? accentColor}
              onChange={(e) => {
                onColor(team.id, e.target.value.toLowerCase());
                setPickingColor(false);
              }}
              disabled={pending}
              className="absolute inset-0 cursor-pointer opacity-0"
              aria-label={t("Pick a custom color")}
            />
          </label>
          {team.color != null && (
            <button
              type="button"
              onClick={() => {
                onColor(team.id, null);
                setPickingColor(false);
              }}
              disabled={pending}
              className="text-osrs-parchment-dark/70 hover:text-osrs-parchment ml-1 rounded px-2 py-0.5 text-xs disabled:opacity-50"
            >
              {t("Reset to default")}
            </button>
          )}
        </div>
      )}

      {editingTag && !editing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const next = draftTag.trim();
            // "" means "no override" — the same signal as never having set one.
            onTag(team.id, next || null);
            setEditingTag(false);
          }}
          className="border-osrs-bronze/30 mt-2 rounded border p-2 text-xs"
        >
          <label className="text-osrs-parchment-dark/80 block" htmlFor={`tag-${team.id}`}>
            {t("Clan chat tag")}
          </label>
          <p className="text-osrs-parchment-dark/50 mt-0.5 mb-1.5">
            {t("Players running the plugin see this beside their teammates' names in game during the event. Leave it empty to use the tag derived from the team name.")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id={`tag-${team.id}`}
              value={draftTag}
              onChange={(e) =>
                // Same charset the game's chat font can draw, enforced here so
                // the field can't accept something the API will reject.
                setDraftTag(e.target.value.replace(/[^A-Za-z0-9 ]/g, "").slice(0, 8))
              }
              maxLength={8}
              placeholder={team.chat_tag ?? ""}
              className={`${field} max-w-24 font-mono`}
            />
            <span
              className="border-osrs-bronze/30 bg-osrs-brown-dark/40 rounded border px-2 py-1 font-mono"
              style={{ color: accentColor }}
            >
              [{(draftTag.trim() || team.chat_tag) ?? ""}]{" "}
              <span className="text-osrs-parchment-dark/70">
                {t("{name}: hey", { name: members[0]?.player_name ?? t("Player") })}
              </span>
            </span>
            <button
              type="submit"
              disabled={pending}
              className="bg-osrs-bronze text-osrs-parchment hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-3 py-1 font-medium disabled:opacity-50"
            >
              {t("Save")}
            </button>
            {team.short_tag != null && (
              <button
                type="button"
                onClick={() => {
                  onTag(team.id, null);
                  setEditingTag(false);
                }}
                disabled={pending}
                className="text-osrs-parchment-dark/70 hover:text-osrs-parchment rounded px-2 py-1 disabled:opacity-50"
              >
                {t("Reset to default")}
              </button>
            )}
          </div>
        </form>
      )}

      {confirmDelete && !editing && (
        <div className="border-osrs-red/30 bg-osrs-red/5 mt-2 rounded border p-2 text-xs">
          <p className="text-osrs-parchment-dark/80">
            {rich(t, "Delete <team/>?", {
              team: () => <span className="font-medium">{team.name}</span>,
            })}{" "}
            {members.length > 0 || team.score > 0
              ? t.plural(
                  members.length,
                  "This removes {count} member and erases the team's {points} pts of progress. This can't be undone.",
                  "This removes {count} members and erases the team's {points} pts of progress. This can't be undone.",
                  { points: team.score },
                )
              : t("This can't be undone.")}
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirmDelete(false);
                onDelete(team.id);
              }}
              disabled={pending}
              className="bg-osrs-red/80 hover:bg-osrs-red text-osrs-parchment rounded px-3 py-1 text-xs font-medium disabled:opacity-50"
            >
              {t("Delete team")}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="text-osrs-parchment-dark/70 hover:text-osrs-parchment rounded px-2 py-1 text-xs"
            >
              {t("Cancel")}
            </button>
          </div>
        </div>
      )}

      {leadership?.editable &&
        leadership.gatesTurns &&
        members.length > 0 &&
        !teamHasLeadership(members) && (
          <p className="text-osrs-gold/80 mt-2 text-xs">
            {t("No leader yet. Until you pick one, only event admins can use the shop for this team.")}
          </p>
        )}

      {members.length > 0 && (
        <div className="mt-2">
          <EventMemberList
            members={members}
            pageSize={8}
            unit="member"
            listClassName="divide-osrs-bronze/10 divide-y"
            renderRow={(m) => {
              const role = leadership ? (m.role ?? null) : null;
              return (
                <li
                  key={m.player_id}
                  className="flex flex-wrap items-center justify-between gap-x-2 py-1.5 text-sm"
                >
                  <span className="min-w-0">
                    {m.player_name}
                    {m.guest && (
                      <span
                        className="border-osrs-bronze/40 text-osrs-parchment-dark/70 ml-2 rounded border px-1 py-px text-[10px] uppercase"
                        title={t("Added from outside this event's clans")}
                      >
                        {t("guest")}
                      </span>
                    )}
                    {role && (
                      <span
                        className={`ml-2 rounded border px-1.5 py-px text-[10px] font-semibold ${ROLE_BADGE[role].className}`}
                      >
                        {t(ROLE_BADGE[role].label)}
                      </span>
                    )}
                    {m.joined_at && (
                      <span className="text-osrs-parchment-dark/40 ml-2 text-xs">
                        {t("joined {date}", {
                          date: new Date(m.joined_at * 1000).toLocaleDateString(intlLocale(t.locale)),
                        })}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center">
                    {leadership?.editable && role == null && (
                      <button
                        type="button"
                        onClick={() => onSetRole(team.id, m.player_id, "leader")}
                        disabled={pending}
                        className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright rounded px-2 py-1 text-xs disabled:opacity-50"
                      >
                        {t("Make leader")}
                      </button>
                    )}
                    {leadership?.editable && leadership.coLeaders && role == null && (
                      <button
                        type="button"
                        onClick={() => onSetRole(team.id, m.player_id, "co_leader")}
                        disabled={pending}
                        className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright rounded px-2 py-1 text-xs disabled:opacity-50"
                      >
                        {t("Make co-leader")}
                      </button>
                    )}
                    {leadership?.editable && role != null && (
                      <button
                        type="button"
                        onClick={() => onSetRole(team.id, m.player_id, null)}
                        disabled={pending}
                        className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright rounded px-2 py-1 text-xs disabled:opacity-50"
                      >
                        {t("Remove role")}
                      </button>
                    )}
                    <button
                      onClick={() => onRemoveMember(team.id, m.player_id)}
                      disabled={pending}
                      className="text-osrs-red hover:bg-osrs-red/10 rounded px-2 py-1 text-xs disabled:opacity-50"
                    >
                      {t("Remove")}
                    </button>
                  </span>
                </li>
              );
            }}
          />
        </div>
      )}

      <div className="mt-2">
        <PlayerAddInput
          placeholder={
            groupId == null
              ? t("Add players — type a name, or paste a list…")
              : t("Add players: type a name, or paste a list. Anyone outside the clan joins as a guest.")
          }
          existingIds={members.map((m) => m.player_id)}
          disabled={pending}
          search={searchPlayers}
          onPick={(p) => onAddMember(team.id, p)}
          onBulkAdd={(names) => onBulkAdd(team.id, names)}
        />
      </div>
    </li>
  );
}
