"use client";

/**
 * Guided event setup — a step-by-step wizard that replaces the old
 * single-page create form. Design goals (suggestion "wizard-type new event"):
 *
 *  - Walk through one decision at a time, with concise inline help
 *    (HelpTips + one-line blurbs) instead of essays.
 *  - Nothing is mandatory up front: the draft is created after the Schedule
 *    step, every later step can be skipped, and "Save & exit" is always
 *    available — the draft keeps whatever was configured so far and the
 *    wizard resumes via ?event={id}.
 *  - Review & launch pre-flights the same readiness checks as activation and
 *    links each blocker back to the step that fixes it.
 *
 * The full event manager remains the power surface; the wizard reuses its
 * server actions and embeds the same task form / library picker / board
 * designers, so anything configured here is the real thing, not a copy.
 */
import { LadderEditor } from "./luck-ladder-editor";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  EVENT_MODES,
  EVENT_SUBMISSION_POLICIES,
  EVENT_FORMATION_MODES,
  EVENT_PRIZE_DISTRIBUTIONS,
  type DiscordRole,
  type EventCompetitionInput,
  type EventDetail,
  type EventPrizePot,
  type EventDiscordPolicy,
  type EventKind,
  type EventKindMeta,
  type EventParticipant,
  type EventPointAwardMode,
  type EventPrizeDistribution,
  type EventReadiness,
  type EventScheduleInput,
  type EventTask,
  type EventTeam,
  type EventTeamBulkAddResult,
} from "@droptracker/api-types";
import {
  activateEvent,
  addEventTeam,
  addEventTeamMember,
  bulkAddEventTeamMembers,
  checkEventReadiness,
  fetchLootRushConfig,
  saveLootRushConfig,
  createGroupEvent,
  uploadEventBanner,
  getEventDiscord,
  deleteEventTeam,
  fetchEventKinds,
  listEventParticipants,
  reloadGroupEvent,
  removeEventTask,
  removeEventTeamMember,
  searchParticipantPlayers,
  fetchEventPot,
  recordEventBuyin,
  updateEventPotConfig,
  updateGroupEvent,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { fetchDiscordRoles } from "@/app/(site)/(admin)/groups/[id]/announcements/actions";
import {
  EventBannerField,
  EventDescriptionField,
  SavedEventBanner,
} from "@/components/event-description-field";
import { bannerForm, type PreparedBanner } from "@/lib/event-banner";
import {
  DEFAULT_LOOT_RUSH_DRAFT,
  LootRushRulesForm,
  lootRushDraftFrom,
  lootRushRulesFrom,
  type LootRushDraft,
} from "@/components/loot-rush-setup";
import {
  fetchEventClanPoints,
  saveEventClanPoints,
} from "@/app/(site)/(admin)/groups/[id]/events/clan-points-actions";
import { ordinal, placeBadge, trimPlacement } from "@/lib/clan-points";
import { getErrorMessage, unwrapActionResult } from "@/lib/errors";
import {
  EVENT_MODE_LABELS,
  FORMATION_MODE_HELP,
  FORMATION_MODE_LABELS,
  rosterSizeText,
  soloAllowed,
  SUBMISSION_POLICY_HELP,
  SUBMISSION_POLICY_LABELS,
  TASK_DIFFICULTY_LABELS,
  TASK_TYPE_LABELS,
  taskGoal,
  teamColorMap,
} from "@/lib/events";
import { materializeSchedule } from "@/lib/event-schedule";
import {
  competitionBlockToInput,
  isCompetitionKind,
  isTeamRace,
  playersCompete,
  raceBanner,
  raceTakesSignups,
  metricSummary,
  TEAM_SCORING_LABELS,
} from "@/lib/competition";
import { confirmDiscard } from "@/lib/use-unsaved-changes";
import { msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";
import { Alert, buttonVariants, EmptyState } from "@/components/ui";
import { CompetitionSetup } from "@/components/competition-setup";
import { DiscordRolePicker } from "@/components/discord-role-picker";
import { EventBingoDesigner } from "@/components/event-bingo-designer";
import { EventBoardDesigner } from "@/components/event-board-designer";
import { ConquestDesigner } from "@/components/conquest-designer";
import { EventDiscordSettings } from "@/components/event-discord";
import { EventSignupTools } from "@/components/event-signup-tools";
import { EventParticipantsPanel } from "@/components/event-participants-panel";
import { parseRosterLimit } from "@/components/event-clan-roster-limits";
import { EventScheduleBuilder } from "@/components/event-schedule-builder";
import { EventTaskFormWithAi } from "@/components/event-task-form-ai";
import { EventTaskLibraryPicker } from "@/components/event-task-library-picker";
import { EventTaskGenerator } from "@/components/event-task-generator";
import {
  EMPTY_TASK_FILTER,
  TaskSearchBar,
  filterTasks,
  type TaskFilter,
} from "@/components/event-task-search";
import { HelpTip } from "@/components/help-tip";
import { LocalTime, TimezoneNote } from "@/components/local-time";
import { PlayerAddInput } from "@/components/player-add-input";
import { transferBankToEvent } from "@/app/(site)/(admin)/groups/[id]/bank/actions";
import { GpInput } from "@/components/gp-input";
import { addWeek } from "@/lib/local-datetime";
import { AddWeekButton } from "@/components/add-week-button";
import { DateRangeCalendar } from "@/components/date-range-calendar";
import { DEFAULT_DISCORD_LEAD, DiscordEventLead } from "@/components/discord-event-lead";
import { QuantityInput } from "@/components/quantity-input";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-3 py-2 text-sm outline-none";
const primaryBtn = buttonVariants({ variant: "secondary", size: "md" });
const ghostBtn =
  "border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-4 py-2 text-sm disabled:opacity-50";

/* Unlike the manager's tab bar, leaving the Discord step really does unmount
 * the form — an unsaved draft is gone for good. */
const DISCORD_STEP_LEAVE_MESSAGE = msg(
  "The Discord settings on this step have unsaved changes. Leaving the step discards them. Continue anyway?",
);

/** Unix seconds → a datetime-local input value in the viewer's timezone. */
function toLocalInput(unix: number | null | undefined): string {
  if (!unix) return "";
  const d = new Date(unix * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

const toUnix = (v: string): number | null => (v ? Math.floor(new Date(v).getTime() / 1000) : null);

type StepKey =
  | "basics"
  | "schedule"
  | "competition"
  | "luck_ladder"
  | "loot_rush"
  | "rules"
  | "tasks"
  | "teams"
  | "discord"
  | "review";

/** SOTW/BOTW (web105a): the kind-specific step that replaces Tasks & Teams —
 * metric, WOM linkage, ranking, bonus rules and participation. */
const COMPETITION_STEP: { key: StepKey; label: string; blurb: string; docs?: string } = {
  key: "competition",
  label: msg("Competition"),
  blurb: msg(
    "What the race tracks, where it runs (DropTracker, or mirrored on WiseOldMan), and any bonus points.",
  ),
  docs: "/docs/events-competitions#setting-one-up",
};

/** Gold Rush (web176a): the kind-specific step that replaces Tasks — what
 * wins, who competes, how drop credit is shared and which sources count. */
const LOOT_RUSH_STEP: { key: StepKey; label: string; blurb: string; docs?: string } = {
  key: "loot_rush",
  label: msg("Gold Rush rules"),
  blurb: msg(
    "What wins (most GP, or the biggest single drop), who competes, how split drops are credited and which bosses count.",
  ),
};

const STEPS: { key: StepKey; label: string; blurb: string; docs?: string }[] = [
  {
    key: "basics",
    label: msg("Basics"),
    blurb: msg("Name the event and pick its format. Everything here can change while it's a draft."),
    docs: "/docs/events-create#basics",
  },
  {
    key: "schedule",
    label: msg("Schedule"),
    blurb: msg(
      "When it runs — one unbroken stretch, or repeating windows like every weekend. Dates are optional for now; a draft with a start time goes live on its own.",
    ),
    docs: "/docs/events-create#schedule",
  },
  {
    key: "rules",
    label: msg("Joining & rules"),
    blurb: msg("How players get onto teams, and which submissions count."),
    docs: "/docs/events-create#joining-and-rules",
  },
  {
    key: "tasks",
    label: msg("Tasks & board"),
    blurb: msg("What players compete on. Add a few now or skip and build the list later."),
    docs: "/docs/events-create#tasks",
  },
  {
    key: "teams",
    label: msg("Teams & players"),
    blurb: msg(
      "Who's competing. Type a name for live suggestions, or paste a whole comma-separated list.",
    ),
    docs: "/docs/events-create#teams",
  },
  {
    key: "discord",
    label: msg("Discord"),
    blurb: msg(
      "Where announcements and completion messages go. Defaults to your clan's linked server — skip if that's fine.",
    ),
    docs: "/docs/events-create#discord",
  },
  {
    key: "review",
    label: msg("Review & launch"),
    blurb: msg("A pre-flight of the launch checks. Launch now, or keep it as a draft."),
    docs: "/docs/events-create#launch",
  },
];

/** Who the pot shows as having put in the starting prize. */
const CLAN_PRIZE_DONOR = "Clan prize";

/** Step intros for a race: it runs once, has no board and posts far less. */
const RACE_BLURBS = {
  schedule: msg("When the race starts and ends. You can leave the dates empty for now; a draft with a start time goes live on its own."),
  rules: msg("Which submissions count, and whether there is a prize pot."),
  discord: msg("Which channels the race posts in, and what it posts. New races start with sensible choices, so you can skip this."),
};

/** Readiness blocker target → wizard step that fixes it. */
const BLOCKER_STEP: Record<string, StepKey> = {
  dates: "schedule",
  tasks: "tasks",
  board: "tasks",
  teams: "teams",
  competition: "competition",
  luck_ladder: "luck_ladder",
  loot_rush: "loot_rush",
};

/** The wizard's step list per kind: competition kinds swap Tasks for the
 * Competition step (the race IS the task). An individual race has no Teams
 * step either (its roster is automatic or sign-up); a team race keeps it,
 * after Joining & rules so the formation mode is chosen first. */
function stepsForKind(kind: EventKind, teamRace = false): typeof STEPS {
  if (kind === "luck_ladder") return STEPS.map((s) => s.key === "tasks" ? {
    key: "luck_ladder", label: msg("Luck Ladder"),
    blurb: msg("Choose how to win and set a target for each boss or clue tier."),
  } : s);
  if (kind === "loot_rush") return STEPS.map((s) => (s.key === "tasks" ? LOOT_RUSH_STEP : s));
  if (!isCompetitionKind(kind)) return STEPS;
  return STEPS.flatMap((s) => {
    if (s.key === "tasks") return [];
    if (s.key === "teams") return teamRace ? [s] : [];
    if (s.key === "rules") {
      return [COMPETITION_STEP, teamRace ? s : { ...s, label: msg("Rules & prizes"), blurb: RACE_BLURBS.rules }];
    }
    if (s.key === "schedule") return [{ ...s, blurb: RACE_BLURBS.schedule }];
    if (s.key === "discord") return [{ ...s, blurb: RACE_BLURBS.discord }];
    return [s];
  });
}

export function EventSetupWizard({
  groupId,
  initialEvent = null,
  initialStep = 0,
}: {
  groupId: number | null;
  /** Resume an existing draft (?event={id}); null starts fresh. */
  initialEvent?: EventDetail | null;
  /** Step to open on (?step={n}) — how a resumed/remounted wizard lands back
   * where the user was instead of on Basics. */
  initialStep?: number;
}) {
  const router = useRouter();
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // The wizard's position lives in the URL, not just component state (see the
  // sync effect below): server-action revalidations re-render the page, and a
  // remount for ANY reason (RSC reconciliation, browser refresh) used to
  // rebuild this component at step 0 — the "wizard loops back to step 1" bug.
  // Without a draft only the first two steps exist, so clamp accordingly.
  const [stepIdx, setStepIdx] = useState(() => {
    const max = initialEvent
      ? stepsForKind(initialEvent.kind, isTeamRace(initialEvent.competition)).length - 1
      : 1;
    return Math.min(Math.max(Math.trunc(initialStep) || 0, 0), max);
  });

  // The real draft, once it exists. Before that the wizard buffers locally.
  const ladder = useRef<{ save: () => Promise<boolean> }>(null);
  const [detail, setDetail] = useState<EventDetail | null>(initialEvent);
  // Set the moment createGroupEvent returns — survives a failed post-create
  // reload so retrying resumes the same draft instead of creating a twin.
  const createdEventIdRef = useRef<number | null>(initialEvent?.id ?? null);

  // Step 1–3 fields (seeded from the draft when resuming).
  const [name, setName] = useState(initialEvent?.name ?? "");
  const [description, setDescription] = useState(initialEvent?.description ?? "");
  // Picked before the draft exists; uploaded as soon as it does.
  const [newBanner, setNewBanner] = useState<PreparedBanner | null>(null);
  const [kind, setKind] = useState<EventKind>(initialEvent?.kind ?? "standard");
  const [mode, setMode] = useState<(typeof EVENT_MODES)[number]>(initialEvent?.mode ?? "standard");
  // Skill/Boss of the Week events are clan-locked: picking one resets the
  // ownership (and a draft made before the lock saves its way back to Standard).
  useEffect(() => {
    if ((isCompetitionKind(kind) || kind === "loot_rush" || kind === "luck_ladder") && mode !== "standard") {
      setMode("standard");
    }
  }, [kind, mode]);
  // Gold Rush rules (the Gold Rush step), loaded from the draft once.
  const [lootRush, setLootRush] = useState<LootRushDraft>(DEFAULT_LOOT_RUSH_DRAFT);
  const [lootRushLoaded, setLootRushLoaded] = useState(false);
  // Staff-hosted clan-vs-clan (web119a, global drafts only): players per clan.
  const [rosterMin, setRosterMin] = useState(initialEvent?.clan_roster_min?.toString() ?? "");
  const [rosterMax, setRosterMax] = useState(initialEvent?.clan_roster_max?.toString() ?? "");
  const [rosterLocked, setRosterLocked] = useState(
    initialEvent?.clan_roster_locked_at_start ?? true,
  );
  const staffCvc = groupId == null && mode === "clan_vs_clan";
  /** The roster limits as the API takes them, or an error message. */
  const rosterInput = ():
    | { clan_roster_min: number | null; clan_roster_max: number | null; clan_roster_locked_at_start: boolean }
    | string => {
    const lo = parseRosterLimit(rosterMin);
    const hi = parseRosterLimit(rosterMax);
    if (lo === "bad" || hi === "bad") {
      return t("Players per clan must be a whole number from 1 to 500, or blank for no limit.");
    }
    if (lo != null && hi != null && lo > hi) return t("The minimum can't be larger than the maximum.");
    return { clan_roster_min: lo, clan_roster_max: hi, clan_roster_locked_at_start: rosterLocked };
  };
  const [startsAt, setStartsAt] = useState(toLocalInput(initialEvent?.starts_at));
  const [endsAt, setEndsAt] = useState(toLocalInput(initialEvent?.ends_at));
  // Recurring schedule (web82a): null = the continuous event every event was
  // before this. Seeded from the draft's compiled rule when resuming.
  const [schedule, setSchedule] = useState<EventScheduleInput | null>(
    initialEvent?.schedule?.rule ? { tz: "UTC", rule: initialEvent.schedule.rule } : null,
  );
  const [hideUntilStart, setHideUntilStart] = useState(initialEvent?.hide_until_start ?? false);
  const [isPrivate, setIsPrivate] = useState(initialEvent?.visibility === "private");
  const [discordPolicy, setDiscordPolicy] = useState<EventDiscordPolicy>("on_activate");
  const [discordLead, setDiscordLead] = useState(DEFAULT_DISCORD_LEAD);
  const [pingRoleIds, setPingRoleIds] = useState<string[]>([]);
  // What a saved draft has stored for the two above; null until it is read
  // (a new draft buffers them locally and sends them when it is created).
  const [savedDiscord, setSavedDiscord] = useState<{
    policy: EventDiscordPolicy;
    lead: number;
    pings: string[];
  } | null>(null);
  const [formationMode, setFormationMode] = useState<EventDetail["formation_mode"]>(
    initialEvent?.formation_mode ?? "admin_assign",
  );
  const [joinCode, setJoinCode] = useState(initialEvent?.join_code ?? "");
  const [submissionPolicy, setSubmissionPolicy] = useState<EventDetail["submission_policy"]>(
    // Default (2026-07-17): manual/non-plugin submissions need admin review.
    initialEvent?.submission_policy ?? "confirm_non_api",
  );
  const [requiresConfirmation, setRequiresConfirmation] = useState(
    initialEvent?.requires_confirmation ?? false,
  );
  // Live edits (web68a): opt-in; keeps the bingo board editable after the
  // event starts. Default OFF — flippable later in event settings, audited.
  const [allowLiveEdits, setAllowLiveEdits] = useState(
    initialEvent?.allow_live_edits ?? false,
  );
  // Late sign-ups (web70a): opt-in; keeps self sign-ups open after the event
  // begins. Default OFF — sign-ups close at the start and the Discord sign-up
  // post retires its button then.
  const [allowLateSignups, setAllowLateSignups] = useState(
    initialEvent?.allow_late_signups ?? false,
  );
  // Prize pot (web52a): optional, configured on the "Joining & rules" step and
  // refined later in the manager's Prize Pot tab.
  const [potEnabled, setPotEnabled] = useState(initialEvent?.prize_pot?.enabled ?? false);
  const [potDefaultBuyin, setPotDefaultBuyin] = useState(
    initialEvent?.prize_pot?.default_buyin ?? 0,
  );
  const [potDistribution, setPotDistribution] = useState<EventPrizeDistribution>(
    initialEvent?.prize_pot?.distribution ?? "first_only",
  );
  const [potAdvertise, setPotAdvertise] = useState(initialEvent?.prize_pot?.advertise ?? false);
  // GP put in the pot from guided setup: added on Continue, then the box empties
  // so going back and forth can't add it twice.
  const [potPrize, setPotPrize] = useState(0);
  const [potFromBank, setPotFromBank] = useState(false);
  const [potNow, setPotNow] = useState<EventPrizePot | null>(null);
  const [potInBank, setPotInBank] = useState(initialEvent?.prize_pot?.count_in_bank ?? false);

  // Clan points (web114a): the essentials of the manager's Clan Points tab —
  // on/off, 1st–3rd place and EHE participation. Loaded when the rules step
  // opens (it needs the draft, and whether the clan's points system is live).
  const [cpLoaded, setCpLoaded] = useState(false);
  const [cpAvailable, setCpAvailable] = useState(false);
  const [cpWasEnabled, setCpWasEnabled] = useState(false);
  const [cpEnabled, setCpEnabled] = useState(false);
  const [cpMode, setCpMode] = useState<EventPointAwardMode>("auto");
  // The full stored list — the wizard edits 1st–3rd and keeps any further
  // places set in the manager intact.
  const [cpPlacement, setCpPlacement] = useState<number[]>([100, 50, 25]);
  const [cpPerHour, setCpPerHour] = useState(0);
  const [cpFlat, setCpFlat] = useState(0);

  // Reported by the Discord step's own form (it saves separately, on its own
  // button) so step navigation can warn before unmounting unsaved edits.
  const [discordDirty, setDiscordDirty] = useState(false);

  const [kinds, setKinds] = useState<EventKindMeta[] | null>(null);
  const [roles, setRoles] = useState<DiscordRole[] | null>(null);
  const [participants, setParticipants] = useState<EventParticipant[]>([]);
  const [readiness, setReadiness] = useState<EventReadiness | null>(null);
  const [checkingReadiness, setCheckingReadiness] = useState(false);

  // SOTW/BOTW (web105a): the Competition step's buffered settings — committed
  // on Continue like Basics/Schedule. Seeded from a resumed draft's block.
  const [competitionInput, setCompetitionInput] = useState<EventCompetitionInput>(() =>
    competitionBlockToInput(initialEvent?.competition),
  );

  // The kind-dependent step list (competition kinds swap Tasks for the
  // Competition step, and keep Teams only for a team race). Once a draft
  // exists the SAVED kind and race format decide — the picked-but-unsaved
  // choice must not open steps whose PATCHes the backend would refuse. Clamp
  // the index whenever the list shrinks under it.
  const steps = useMemo(
    () =>
      stepsForKind(
        detail ? detail.kind : kind,
        isTeamRace(detail ? detail.competition : competitionInput),
      ),
    [detail, kind, competitionInput],
  );
  // A team race forms its teams the ordinary way — the formation-mode choice
  // (and the rest of "Joining & rules") applies to it like any team event.
  const teamRace = isTeamRace(detail?.competition);
  const stepCount = steps.length;
  useEffect(() => {
    setStepIdx((i) => Math.min(i, stepCount - 1));
  }, [stepCount]);

  const step = steps[stepIdx]!;
  const managerPath = (id: number) =>
    (groupId == null ? `/admin/events/${id}` : `/groups/${groupId}/events/${id}`) as Route;

  // Keep the browser URL pointing at the exact wizard position once the
  // draft exists. history.replaceState (no router.replace!) avoids an RSC
  // roundtrip that would re-render the page mid-wizard; the App Router still
  // adopts the URL, so any refresh/remount re-enters via the page's
  // ?event&step params and resumes right here.
  useEffect(() => {
    if (!detail) return;
    window.history.replaceState(null, "", `?event=${detail.id}&step=${stepIdx}`);
  }, [detail, stepIdx]);

  // Kind registry (same fallback behavior as the old create form).
  useEffect(() => {
    let cancelled = false;
    fetchEventKinds(groupId)
      .then((rows) => {
        // Both the picker and the review step read this server-provided label.
        if (!cancelled) setKinds(rows.map((kind) =>
          kind.key === "loot_rush" ? { ...kind, label: "Gold Rush" } : kind,
        ));
      })
      .catch(() => !cancelled && setKinds(null));
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  // Ping-role picker roles — only needed before the draft exists (pings are
  // part of the create payload). The bot warms a cold cache in ~15s.
  useEffect(() => {
    if (groupId == null || detail != null) return;
    let cancelled = false;
    let retried = false;
    const load = () => {
      fetchDiscordRoles(groupId)
        .then((r) => {
          if (cancelled) return;
          setRoles(r.roles);
          if (r.stale && !retried) {
            retried = true;
            setTimeout(load, 16_000);
          }
        })
        .catch(() => !cancelled && setRoles([]));
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [groupId, detail == null]);

  // Accepted-participant clans (clan-vs-clan): powers the team→clan select.
  // Refreshed when entering the Teams step (invites may have just happened).
  useEffect(() => {
    if (!detail || detail.mode !== "clan_vs_clan" || step.key !== "teams") return;
    let cancelled = false;
    listEventParticipants(groupId, detail.id)
      .then((rows) => !cancelled && setParticipants(rows))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [detail?.id, detail?.mode, step.key]);

  // Gold Rush: read the draft's saved rules the first time the step opens.
  useEffect(() => {
    if (step.key !== "loot_rush" || !detail || groupId == null || lootRushLoaded) return;
    let cancelled = false;
    fetchLootRushConfig(groupId, detail.id)
      .then((res) => {
        if (cancelled) return;
        if (res.ok) setLootRush(lootRushDraftFrom(res.config, res.npcNames));
        setLootRushLoaded(true);
      })
      .catch(() => !cancelled && setLootRushLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [step.key, detail, groupId, lootRushLoaded]);

  // Pre-flight the launch checks whenever Review is opened.
  useEffect(() => {
    if (step.key !== "review" || !detail) return;
    let cancelled = false;
    setCheckingReadiness(true);
    checkEventReadiness(groupId, detail.id)
      .then((r) => !cancelled && setReadiness(r))
      .catch(() => !cancelled && setReadiness(null))
      .finally(() => !cancelled && setCheckingReadiness(false));
    return () => {
      cancelled = true;
    };
  }, [step.key, detail?.id]);

  // Clan points: read this clan's payout (and whether it can pay at all) the
  // first time the rules step opens. A failed read just hides the block.
  const draftId = detail?.id ?? null;
  useEffect(() => {
    if (step.key !== "rules" || draftId == null || groupId == null || cpLoaded) return;
    let cancelled = false;
    fetchEventClanPoints(groupId, draftId)
      .then((res) => {
        if (cancelled || !res.ok) return;
        const scope = res.data.scopes.find((sc) => sc.group_id === groupId);
        if (!scope) return;
        const c = scope.config;
        setCpAvailable(scope.available);
        setCpWasEnabled(c.enabled);
        setCpEnabled(c.enabled);
        setCpMode(c.award_mode);
        if (c.placement.length) setCpPlacement(c.placement);
        setCpPerHour(c.participation.per_hour);
        setCpFlat(c.participation.flat);
        setCpLoaded(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [step.key, draftId, groupId, cpLoaded]);

  useEffect(() => {
    if (step.key !== "rules" || draftId == null) return;
    let cancelled = false;
    fetchEventPot(groupId, draftId)
      .then((pot) => !cancelled && setPotNow(pot))
      .catch(() => !cancelled && setPotNow(null));
    return () => {
      cancelled = true;
    };
  }, [step.key, draftId, groupId]);

  /** The Discord step saves through its own button — everything else here
   * commits on Continue, so this is the one step that can lose work. */
  const leavingDiscordStepIsSafe = () =>
    step.key !== "discord" || confirmDiscard(discordDirty, t(DISCORD_STEP_LEAVE_MESSAGE));

  // Read on every visit: the Discord step can change the same two settings.
  useEffect(() => {
    if (step.key !== "schedule" || draftId == null) return;
    let cancelled = false;
    setSavedDiscord(null);
    getEventDiscord(groupId, draftId, null)
      .then((config) => {
        if (cancelled) return;
        const policy = config.discord_event_policy ?? "on_activate";
        const pings = config.pings?.event_created ?? [];
        const lead = config.discord_event_lead ?? DEFAULT_DISCORD_LEAD;
        setDiscordPolicy(policy);
        setDiscordLead(lead);
        setPingRoleIds(pings);
        setSavedDiscord({ policy, lead, pings });
      })
      .catch(() => {
        // The box stays hidden; the Discord step has the same settings.
      });
    return () => {
      cancelled = true;
    };
  }, [step.key, draftId, groupId]);

  // A hidden event has nothing to show before its start.
  const effectivePolicy: EventDiscordPolicy =
    hideUntilStart && discordPolicy === "immediate" ? "on_activate" : discordPolicy;
  const discordScheduleEdits = savedDiscord
    ? {
        ...(effectivePolicy !== savedDiscord.policy
          ? { discord_event_policy: effectivePolicy }
          : {}),
        ...(discordLead !== savedDiscord.lead ? { discord_event_lead: discordLead } : {}),
        ...([...pingRoleIds].sort().join() !== [...savedDiscord.pings].sort().join()
          ? { pings: { event_created: pingRoleIds } }
          : {}),
      }
    : {};

  const unsavedSetup = detail && (
    (step.key === "rules" && formationMode !== detail.formation_mode) ||
    (step.key === "schedule" &&
      (hideUntilStart !== detail.hide_until_start ||
        isPrivate !== (detail.visibility === "private") ||
        Object.keys(discordScheduleEdits).length > 0))
  );

  const gotoStep = (idx: number) => {
    // Later steps need the draft to exist; earlier steps are always fine.
    if (idx > 1 && !detail) return;
    if (idx === stepIdx) return;
    if (!leavingDiscordStepIsSafe()) return;
    if (unsavedSetup) {
      saveAndNavigate(idx);
      return;
    }
    setError(null);
    setStepIdx(idx);
  };

  /** Steps 1–2 commit basics/schedule; the draft is created on leaving
   * Schedule. Later steps write immediately via their own actions. */
  const saveAndNavigate = (target?: number | "exit") => {
    if (!leavingDiscordStepIsSafe()) return;
    startTransition(async () => {
      setError(null);
      try {
        if (step.key === "basics") {
          if (!name.trim()) {
            setError(t("Give the event a name first."));
            return;
          }
          const roster = staffCvc ? rosterInput() : null;
          if (typeof roster === "string") {
            setError(roster);
            return;
          }
          if (detail) {
            // An empty description clears it (the backend stores "" as NULL).
            // web119a: a global draft may switch to staff-hosted clan-vs-clan.
            const res = await updateGroupEvent(groupId, detail.id, {
              name: name.trim(),
              description,
              ...(kind !== detail.kind ? { kind } : {}),
              ...(mode !== detail.mode ? { mode } : {}),
              ...(roster ?? {}),
            });
            const { event: updated } = unwrapActionResult(res);
            setDetail(updated);
            if (updated.staff_hosted) setFormationMode(updated.formation_mode);
          }
        } else if (step.key === "schedule") {
          // Board-game and competition events can't carry one (the builder
          // hides itself for them, but the kind can change on the Basics step
          // after a rule was built) — send an explicit null so switching kind
          // clears it. Competitions run one continuous window (a linked WOM
          // comp certainly does).
          const scheduleInput =
            kind === "board_game" || kind === "conquest" || isCompetitionKind(kind)
              ? null
              : schedule;
          if (scheduleInput) {
            // Refuse a rule that produces nothing here rather than round-trip
            // to the same 422: the API is the authority, this is just courtesy.
            const problem = materializeSchedule(
              scheduleInput.rule,
              toUnix(startsAt),
              toUnix(endsAt),
              t,
            ).error;
            if (problem) {
              setError(problem);
              return;
            }
          }
          if (!detail) {
            // Remember the created id across attempts: if the post-create
            // reload fails, retrying "Continue" must resume THAT draft, not
            // silently create a duplicate (audit).
            let eventId = createdEventIdRef.current;
            const roster = staffCvc ? rosterInput() : null;
            if (typeof roster === "string") {
              setError(roster);
              return;
            }
            if (eventId == null) {
              const res = await createGroupEvent(groupId, {
                name: name.trim(),
                description: description || undefined,
                starts_at: toUnix(startsAt),
                ends_at: toUnix(endsAt),
                mode,
                ...(roster && typeof roster !== "string" ? roster : {}),
                kind,
                hide_until_start: hideUntilStart,
                visibility: isPrivate ? "private" : "public",
                discord_event_policy: effectivePolicy,
                discord_event_lead: discordLead,
                ...(scheduleInput ? { schedule: scheduleInput } : {}),
                ...(pingRoleIds.length ? { pings: { event_created: pingRoleIds } } : {}),
              });
              eventId = res.id;
              createdEventIdRef.current = res.id;
            }
            if (newBanner) {
              // The draft itself is saved, so a failed picture only costs the
              // picture: say so on the step it can be picked again.
              try {
                await uploadEventBanner(groupId, eventId, bannerForm(newBanner));
                setNewBanner(null);
              } catch {
                window.alert(
                  t("Your event was saved, but the banner wasn't. You can add it again under Basics."),
                );
              }
            }
            const full = await reloadGroupEvent(groupId, eventId);
            setDetail(full);
            if (full.staff_hosted) setFormationMode(full.formation_mode);
            // The URL-sync effect stamps ?event&step once `detail` lands.
          } else {
            // Take the response rather than merging locally: the compiled
            // windows (and the frozen ones on a live event) only exist
            // server-side, and the preview must not disagree with them.
            const res = await updateGroupEvent(groupId, detail.id, {
              starts_at: toUnix(startsAt),
              ends_at: toUnix(endsAt),
              ...(hideUntilStart !== detail.hide_until_start ? { hide_until_start: hideUntilStart } : {}),
              ...(isPrivate !== (detail.visibility === "private")
                ? { visibility: isPrivate ? ("private" as const) : ("public" as const) }
                : {}),
              ...discordScheduleEdits,
              schedule: scheduleInput,
            });
            const { event: updated } = unwrapActionResult(res);
            setDetail(updated);
          }
        } else if (step.key === "luck_ladder") {
          if (!(await ladder.current?.save())) return;
        } else if (step.key === "loot_rush" && detail && groupId != null) {
          const rules = lootRushRulesFrom(lootRush);
          if (!rules.success) {
            setError(t("Choose at least one boss with a valid NPC ID."));
            return;
          }
          unwrapActionResult(await saveLootRushConfig(groupId, detail.id, rules.data));
        } else if (step.key === "competition" && detail) {
          const res = await updateGroupEvent(groupId, detail.id, {
            competition: competitionInput,
          });
          const { event: updated } = unwrapActionResult(res);
          setDetail(updated);
          setCompetitionInput(competitionBlockToInput(updated.competition));
        } else if (step.key === "rules" && detail) {
          // Individual races: the scaffold owns formation_mode (participation
          // on the Competition step decides it) — never override it here. A
          // team race picks its formation mode here like any team event.
          const comp = isCompetitionKind(detail.kind) && !isTeamRace(detail.competition);
          const rulesRes = await updateGroupEvent(groupId, detail.id, {
            // Staff-hosted clan-vs-clan (web119a) is always a sign-up pool.
            ...(comp || detail.staff_hosted
              ? {}
              : {
                  formation_mode: formationMode,
                  join_code: formationMode === "self_join" ? joinCode.trim() || null : null,
                }),
            submission_policy: submissionPolicy,
            requires_confirmation: requiresConfirmation,
            allow_live_edits: allowLiveEdits,
            allow_late_signups: allowLateSignups,
          });
          const savedRules = unwrapActionResult(rulesRes);
          // Prize pot config rides its own action (not part of EventInput).
          // confirm_disable_buyins is safe here — a wizard draft has no records.
          const potRes = await updateEventPotConfig(groupId, detail.id, {
            buyins_enabled: potEnabled,
            confirm_disable_buyins: true,
            prize_config: {
              default_buyin: potDefaultBuyin,
              distribution: potDistribution,
              advertise: potAdvertise,
              ...(potInBank !== (detail.prize_pot?.count_in_bank ?? false)
                ? { count_in_bank: potInBank }
                : {}),
            },
          });
          if (!potRes.ok && potEnabled) {
            // Money-facing: silently advancing here shipped events whose
            // organizer believed the pot was on when the save failed (audit).
            setError(
              "message" in potRes && potRes.message
                ? t("The prize pot couldn't be saved: {message}", { message: potRes.message })
                : t("The prize pot couldn't be saved — check the pot settings and try again."),
            );
            return;
          }
          setDetail(potRes.ok ? potRes.event : savedRules.event);
          if (potRes.ok && potEnabled && potPrize > 0) {
            const added =
              potFromBank && potNow?.bank && groupId != null
                ? await transferBankToEvent(groupId, { event_id: detail.id, amount: potPrize })
                : await recordEventBuyin(groupId, detail.id, {
                    rsn: CLAN_PRIZE_DONOR,
                    kind: "donation",
                    amount: potPrize,
                    status: "paid",
                  });
            if (!added.ok) {
              setError(t("The prize couldn't be added: {message}", { message: added.message }));
              return;
            }
            setPotPrize(0);
          }
          // Clan points (web114a) — only written when switched on, or when
          // switching an existing payout off (no empty rows for every draft).
          if (groupId != null && kind !== "luck_ladder" && cpLoaded && (cpEnabled || cpWasEnabled)) {
            const cpRes = await saveEventClanPoints(groupId, detail.id, {
              enabled: cpEnabled,
              award_mode: cpMode,
              placement: trimPlacement(cpPlacement),
              participation: { per_hour: cpPerHour, flat: cpFlat },
            });
            if (!cpRes.ok) {
              // Currency-facing, like the pot: never advance past a failed save.
              setError(t("The clan points couldn't be saved: {message}", { message: cpRes.message }));
              return;
            }
            setCpWasEnabled(cpEnabled);
          }
        }
        if (target === "exit" && detail) {
          router.push(managerPath(detail.id));
          return;
        }
        setStepIdx((i) => Math.min(typeof target === "number" ? target : i + 1, steps.length - 1));
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't save this step. Please try again.")));
      }
    });
  };

  const onActivate = () =>
    startTransition(async () => {
      if (!detail) return;
      setError(null);
      // The wizard's launch button is an explicit "start now": a scheduled
      // draft goes live on its own at starts_at (and its sign-ups are already
      // open), which the button label says when that applies.
      const res = await activateEvent(groupId, detail.id, { startNow: true });
      if (res.ok) {
        router.push(managerPath(detail.id));
      } else {
        setError(res.message);
        if (res.blockers.length) {
          setReadiness((r) => (r ? { ...r, ready: false, blockers: res.blockers } : r));
        }
      }
    });

  // ---- Task/team state helpers (mirror the manager's optimistic updates) ---

  const applyDetail = (d: EventDetail) => setDetail(d);
  const tasks = detail?.tasks ?? [];
  const teams = detail?.teams ?? [];

  const patchTeams = (fn: (teams: EventTeam[]) => EventTeam[]) =>
    setDetail((d) => (d ? { ...d, teams: fn(d.teams) } : d));

  const onTaskSaved = (task: EventTask) =>
    setDetail((d) =>
      d
        ? {
            ...d,
            tasks: d.tasks.some((tk) => tk.id === task.id)
              ? d.tasks.map((tk) => (tk.id === task.id ? task : tk))
              : [...d.tasks, task],
          }
        : d,
    );

  const onRemoveTask = (taskId: number) =>
    startTransition(async () => {
      if (!detail) return;
      setError(null);
      try {
        await removeEventTask(groupId, detail.id, taskId);
        setDetail((d) => (d ? { ...d, tasks: d.tasks.filter((tk) => tk.id !== taskId) } : d));
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't remove the task.")));
      }
    });

  const onPickMember = (teamId: number, player: { id: number; name: string }) =>
    startTransition(async () => {
      if (!detail) return;
      setError(null);
      try {
        await addEventTeamMember(groupId, detail.id, teamId, player.id);
        const joinedAt = Math.floor(Date.now() / 1000);
        patchTeams((prev) =>
          prev.map((tm) => {
            const members = (tm.members ?? []).filter((m) => m.player_id !== player.id);
            if (tm.id === teamId) {
              members.push({
                player_id: player.id,
                player_name: player.name,
                joined_at: joinedAt,
              });
            }
            return { ...tm, members, member_count: members.length };
          }),
        );
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't add the player.")));
      }
    });

  const onBulkAddMembers = async (
    teamId: number,
    names: string[],
  ): Promise<EventTeamBulkAddResult> => {
    if (!detail) return { added: [], skipped: [] };
    const result = await bulkAddEventTeamMembers(groupId, detail.id, teamId, names);
    if (result.added.length) {
      const joinedAt = Math.floor(Date.now() / 1000);
      patchTeams((prev) =>
        prev.map((tm) => {
          if (tm.id !== teamId) return tm;
          const members = [...(tm.members ?? [])];
          for (const p of result.added) {
            if (!members.some((m) => m.player_id === p.id)) {
              members.push({ player_id: p.id, player_name: p.name, joined_at: joinedAt });
            }
          }
          return { ...tm, members, member_count: members.length };
        }),
      );
    }
    return result;
  };

  const onRemoveMember = (teamId: number, playerId: number) =>
    startTransition(async () => {
      if (!detail) return;
      setError(null);
      try {
        await removeEventTeamMember(groupId, detail.id, teamId, playerId);
        patchTeams((prev) =>
          prev.map((tm) => {
            if (tm.id !== teamId) return tm;
            const members = (tm.members ?? []).filter((m) => m.player_id !== playerId);
            return { ...tm, members, member_count: members.length };
          }),
        );
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't remove the player.")));
      }
    });

  const onDeleteTeam = (teamId: number) =>
    startTransition(async () => {
      if (!detail) return;
      setError(null);
      try {
        await deleteEventTeam(groupId, detail.id, teamId);
        patchTeams((prev) => prev.filter((tm) => tm.id !== teamId));
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't delete the team.")));
      }
    });

  const acceptedParticipants = participants.filter((p) => p.status === "accepted");
  const acceptedIds = acceptedParticipants.map((p) => p.group_id);
  const isClanVsClan = (detail?.mode ?? mode) === "clan_vs_clan";
  const isLastStep = stepIdx === steps.length - 1;

  return (
    <div className="space-y-5">
      {/* Progress rail */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ol className="flex flex-wrap gap-1.5 text-xs">
          {steps.map((s, i) => {
            const reachable = i <= 1 || detail != null;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => gotoStep(i)}
                  disabled={!reachable || pending}
                  className={`rounded px-2 py-1 ${
                    stepIdx === i
                      ? "bg-osrs-bronze text-osrs-parchment"
                      : i < stepIdx
                        ? "text-osrs-green hover:text-osrs-gold-bright"
                        : reachable
                          ? "text-osrs-parchment-dark/60 hover:text-osrs-gold-bright"
                          : "text-osrs-parchment-dark/30"
                  } disabled:cursor-default`}
                >
                  {i + 1}. {t(s.label)}
                </button>
              </li>
            );
          })}
        </ol>
        {detail && (
          <Link
            href={managerPath(detail.id)}
            onClick={(e) => {
              if (pending || unsavedSetup) e.preventDefault();
              if (!pending && unsavedSetup) saveAndNavigate("exit");
            }}
            className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright text-xs"
          >
            {t("Save & exit — finish later →")}
          </Link>
        )}
      </div>

      {/* Step header: one line of context, never an essay. */}
      <div>
        <h3 className="text-osrs-gold text-lg font-semibold">{t(step.label)}</h3>
        <p className="text-osrs-parchment-dark/60 mt-0.5 text-sm">
          {t(step.blurb)}
          {step.docs && (
            <>
              {" "}
              <Link
                href={step.docs as Route}
                className="text-osrs-gold/80 hover:text-osrs-gold-bright"
              >
                {t("Docs ↗")}
              </Link>
            </>
          )}
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {/* ---- Step 1: Basics -------------------------------------------- */}
      {step.key === "basics" && (
        <div className="space-y-3">
          <label className="block text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Event name")}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('e.g. "Winter Bingo 2026"')}
              maxLength={120}
              className={field}
            />
          </label>
          <EventDescriptionField
            groupId={groupId}
            eventId={draftId}
            value={description ?? ""}
            onChange={setDescription}
            className={field}
          />
          {detail ? (
            <SavedEventBanner
              groupId={groupId}
              eventId={detail.id}
              url={detail.banner_url ?? null}
              onSaved={(banner_url) => setDetail({ ...detail, banner_url })}
              race={raceBanner(detail)}
            />
          ) : (
            <EventBannerField
              url={newBanner?.preview ?? null}
              onPick={setNewBanner}
              onRemove={() => setNewBanner(null)}
            />
          )}
          {kinds && kinds.length > 0 && (
            <div className="text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t("Format")}
                <HelpTip title={t("Format")} docsHref="/docs/events-create#basics">
                  <p>
                    {t(
                      "The game players see: a plain task list, a bingo board, or a dice board game. You can still switch while the event is a draft.",
                    )}
                  </p>
                </HelpTip>
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup">
                {kinds.filter((k) => groupId != null || k.key !== "luck_ladder").map((k) => {
                  const selected = kind === k.key;
                  return (
                    <button
                      key={k.key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={!k.creatable}
                      onClick={() => k.creatable && setKind(k.key)}
                      className={`rounded border p-2.5 text-left ${
                        selected
                          ? "border-osrs-gold bg-osrs-brown-dark/60"
                          : "border-osrs-bronze/30 bg-osrs-brown-dark/30"
                      } ${
                        k.creatable
                          ? "hover:border-osrs-gold/70 cursor-pointer"
                          : "cursor-not-allowed opacity-50"
                      }`}
                    >
                      <span className="text-osrs-parchment block text-sm font-medium">
                        {k.label}
                        {!k.creatable && (
                          <span className="text-osrs-parchment-dark/60 ml-1.5 text-[10px] uppercase tracking-wide">
                            {k.admin_only ? t("staff testing") : t("unavailable")}
                          </span>
                        )}
                      </span>
                      {k.description && (
                        <span className="text-osrs-parchment-dark/60 mt-0.5 block text-xs">
                          {k.description}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {groupId == null && !isCompetitionKind(kind) && (
            <div className="space-y-3">
              <label className="block text-sm">
                <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                  {t("Who takes part")}
                </span>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as (typeof EVENT_MODES)[number])}
                  disabled={detail != null && teams.length > 0}
                  className={field}
                >
                  <option value="standard">{t("Any player, on teams you set up")}</option>
                  <option value="clan_vs_clan">{t("Clans you invite (clan vs clan)")}</option>
                </select>
              </label>
              {mode === "clan_vs_clan" && (
                <div className="space-y-2">
                  <p className="text-osrs-parchment-dark/60 text-xs">
                    {t(
                      "You run the event. Invited clans that accept get one team each, and their leaders pick who plays. A clan with fewer players than the minimum when the event starts is left out.",
                    )}
                  </p>
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="text-osrs-parchment-dark/70 text-xs">
                      {t("Min players per clan")}
                      <input
                        inputMode="numeric"
                        placeholder={t("None")}
                        value={rosterMin}
                        onChange={(e) => setRosterMin(e.target.value)}
                        className={`${field} mt-1 block max-w-28`}
                      />
                    </label>
                    <label className="text-osrs-parchment-dark/70 text-xs">
                      {t("Max players per clan")}
                      <input
                        inputMode="numeric"
                        placeholder={t("None")}
                        value={rosterMax}
                        onChange={(e) => setRosterMax(e.target.value)}
                        className={`${field} mt-1 block max-w-28`}
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={rosterLocked}
                      onChange={(e) => setRosterLocked(e.target.checked)}
                    />
                    {t("Lock clan rosters when the event starts")}
                  </label>
                </div>
              )}
            </div>
          )}
          {groupId != null && isCompetitionKind(kind) && (
            <p className="text-osrs-parchment-dark/60 text-xs">
              {t(
                "Skill/Boss of the Week events run within your clan. To race in squads, choose Teams on the Competition step.",
              )}
            </p>
          )}
          {groupId != null && !isCompetitionKind(kind) && kind !== "luck_ladder" && (
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t("Ownership")}
                <HelpTip title={t("Ownership")} docsHref="/docs/events-create#teams">
                  <p>
                    {rich(
                      t,
                      "<b>Standard</b>: your clan competes among itself. <b>Clan vs clan</b>: you host and challenge another clan — you invite the opponent after this wizard's Teams step.",
                      { b: (c) => <strong>{c}</strong> },
                    )}
                  </p>
                </HelpTip>
              </span>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as (typeof EVENT_MODES)[number])}
                disabled={detail != null && teams.length > 0}
                className={field}
              >
                {EVENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {t(EVENT_MODE_LABELS[m])}
                  </option>
                ))}
              </select>
              {detail != null && teams.length > 0 && (
                <p className="text-osrs-parchment-dark/50 mt-1 text-xs">
                  {t("Remove the event's teams before changing ownership.")}
                </p>
              )}
            </label>
          )}
        </div>
      )}

      {/* ---- Step 2: Schedule ------------------------------------------ */}
      {step.key === "schedule" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t("Starts")}
                <HelpTip title={t("Start time")}>
                  <p>
                    {t(
                      "Optional for now. A draft with a start time goes live automatically when it arrives; without one, you launch it by hand from Review.",
                    )}
                  </p>
                </HelpTip>
              </span>
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => {
                  const next = e.target.value;
                  // A race runs for a week unless told otherwise.
                  if (isCompetitionKind(kind) && next && !endsAt) setEndsAt(addWeek(next));
                  setStartsAt(next);
                }}
                className={field}
              />
            </label>
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t("Ends")}
                <HelpTip title={t("End time")}>
                  <p>
                    {t(
                      "Required before launch — events end automatically at this time and final standings are announced.",
                    )}
                  </p>
                </HelpTip>
              </span>
              <input
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className={field}
              />
              <AddWeekButton startsAt={startsAt} endsAt={endsAt} onChange={setEndsAt} />
            </label>
          </div>
          <DateRangeCalendar
            startsAt={startsAt}
            endsAt={endsAt}
            startLocked={detail != null && detail.status !== "draft"}
            disabled={detail?.competition?.source_mode === "linked"}
            onChange={(next) => {
              setStartsAt(next.startsAt);
              // Same week-long default as typing a race's start.
              setEndsAt(
                isCompetitionKind(kind) && next.startsAt && !next.endsAt
                  ? addWeek(next.startsAt)
                  : next.endsAt,
              );
            }}
          />
          <TimezoneNote className="text-osrs-parchment-dark/60 block text-xs" />

          {/* Recurring windows (web82a) — sits under the dates because it
              narrows them: the span above is still the event's overall life.
              Competition kinds run one continuous window, so no builder. */}
          {!isCompetitionKind(kind) && (
            <EventScheduleBuilder
              value={schedule}
              onChange={setSchedule}
              startsAt={toUnix(startsAt)}
              endsAt={toUnix(endsAt)}
              kind={kind}
              status={detail?.status}
            />
          )}
          {isCompetitionKind(kind) && detail?.competition?.wom && (
            <p className="text-osrs-parchment-dark/60 text-xs">
              {t(
                "This event mirrors a WiseOldMan competition — its dates follow the competition and sync automatically.",
              )}
            </p>
          )}

          {(!detail || detail.status === "draft") && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={hideUntilStart}
                onChange={(e) => setHideUntilStart(e.target.checked)}
              />
              <span>
                {t("Hide event until it starts")}
                <span className="text-osrs-parchment-dark/70 block text-xs">
                  {t("Only event admins and managers can see the draft. Members can see it at the scheduled start or when you launch it manually. Discord announcements wait until launch.")}
                </span>
              </span>
            </label>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              {t("Keep this event private")}
              <span className="text-osrs-parchment-dark/70 block text-xs">
                {mode === "clan_vs_clan"
                  ? t("Hidden from the public events list and search. Only members of the participating clans and event admins can see it.")
                  : t("Hidden from the public events list and search. Only members of the group and event admins can see it.")}
              </span>
            </span>
          </label>
          {(!detail || (detail.status === "draft" && savedDiscord)) && (
            <fieldset className="border-osrs-bronze/20 space-y-2 rounded border p-3">
              <legend className="text-osrs-gold px-1 text-sm font-semibold">
                {t("Discord event")}
              </legend>
              <p className="text-osrs-parchment-dark/60 text-xs">
                {t("The bot can add this to your server's own event list. When should it appear?")}
              </p>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="wizard-discord-policy"
                  checked={effectivePolicy === "on_activate"}
                  onChange={() => setDiscordPolicy("on_activate")}
                  className="mt-0.5"
                />
                <span>
                  {t("Shortly before it starts")}
                  <span className="text-osrs-parchment-dark/50 block text-xs">
                    {hideUntilStart
                      ? t("Nothing shows on Discord before the start, because this event is hidden until then.")
                      : t("Shows the real start time. Without a start date, it appears when you launch the event.")}
                  </span>
                </span>
              </label>
              {effectivePolicy === "on_activate" && !hideUntilStart && (
                <DiscordEventLead minutes={discordLead} onChange={setDiscordLead} />
              )}
              <label
                className={`flex items-start gap-2 text-sm ${hideUntilStart ? "opacity-50" : ""}`}
              >
                <input
                  type="radio"
                  name="wizard-discord-policy"
                  disabled={hideUntilStart}
                  checked={effectivePolicy === "immediate"}
                  onChange={() => setDiscordPolicy("immediate")}
                  className="mt-0.5"
                />
                <span>
                  {t("Right away")}
                  <span className="text-osrs-parchment-dark/50 block text-xs">
                    {hideUntilStart
                      ? t("Not available for an event that is hidden until it starts.")
                      : t("Creates the Discord event immediately, even while you're still drafting.")}
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="wizard-discord-policy"
                  checked={effectivePolicy === "none"}
                  onChange={() => setDiscordPolicy("none")}
                  className="mt-0.5"
                />
                <span>
                  {t("Don't create a Discord event")}
                  <span className="text-osrs-parchment-dark/50 block text-xs">
                    {t("The bot still posts in your channels, as set on the Discord step.")}
                  </span>
                </span>
              </label>
              {groupId != null && effectivePolicy !== "none" && (
                <div className="pt-1">
                  <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                    {t("Ping these roles when the Discord event is created")}
                  </span>
                  <DiscordRolePicker
                    roles={roles}
                    selected={pingRoleIds}
                    onToggle={(id) =>
                      setPingRoleIds((prev) =>
                        prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id],
                      )
                    }
                  />
                </div>
              )}
            </fieldset>
          )}
          {!detail && (
            <p className="text-osrs-parchment-dark/50 text-xs">
              {rich(
                t,
                "Continuing creates the event as a <b>draft</b> — nothing goes live and you can stop and come back at any point.",
                { b: (c) => <strong>{c}</strong> },
              )}
            </p>
          )}
        </div>
      )}

      {step.key === "luck_ladder" && detail && groupId != null && (
        <LadderEditor ref={ladder} groupId={groupId} event={detail} wizard />
      )}

      {/* ---- Gold Rush rules (loot_rush only) ---------------------------- */}
      {step.key === "loot_rush" && detail && groupId != null && (
        <LootRushRulesForm
          groupId={groupId}
          value={lootRush}
          onChange={setLootRush}
          disabled={detail.status !== "draft" || !lootRushLoaded}
        />
      )}

      {/* ---- Competition (sotw/botw only) ------------------------------- */}
      {step.key === "competition" && detail && isCompetitionKind(detail.kind) && (
        <CompetitionSetup
          kind={detail.kind}
          groupId={groupId}
          event={detail}
          value={competitionInput}
          onChange={setCompetitionInput}
          onSaveDraft={async (input) => {
            try {
              const res = await updateGroupEvent(groupId, detail.id, {
                competition: input,
              });
              if (res.ok) {
                setDetail(res.event);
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
            setDetail(d);
            setCompetitionInput(competitionBlockToInput(d.competition));
            // Linking adopts the competition's dates — mirror them into the
            // Schedule step's fields so going back shows the truth.
            setStartsAt(toLocalInput(d.starts_at));
            setEndsAt(toLocalInput(d.ends_at));
          }}
          disabled={detail.status !== "draft"}
        />
      )}

      {/* ---- Step 3: Joining & rules ------------------------------------ */}
      {step.key === "rules" && detail && isCompetitionKind(detail.kind) && !teamRace && (
        <div className="space-y-1 pb-1 text-sm">
          <p className="text-osrs-parchment">
            {competitionInput.participation === "signup"
              ? t("Players opt in from the event page or the Discord sign-up button.")
              : t("Every clan member is entered automatically.")}
          </p>
          <p className="text-osrs-parchment-dark/50 text-xs">
            {t("Change who competes on the Competition step. The rules below still apply.")}
          </p>
        </div>
      )}
      {step.key === "rules" && detail && (
        <div className="space-y-4">
          {detail.staff_hosted && (
            <p className="text-osrs-parchment-dark/70 text-sm">
              {t(
                "Members sign up for the event, and each clan's leaders pick who plays from their own sign-ups.",
              )}
            </p>
          )}
          {(!isCompetitionKind(detail.kind) || teamRace) && !detail.staff_hosted && (
          <div className="text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
              {t("How do players get onto teams?")}
            </span>
            <div className="space-y-2" role="radiogroup">
              {EVENT_FORMATION_MODES.filter(
                (m) => m !== "solo" || soloAllowed(detail.kind, detail.mode),
              ).map((m) => (
                <label
                  key={m}
                  className={`flex cursor-pointer items-start gap-2 rounded border p-2.5 ${
                    formationMode === m
                      ? "border-osrs-gold bg-osrs-brown-dark/60"
                      : "border-osrs-bronze/30 bg-osrs-brown-dark/30 hover:border-osrs-gold/60"
                  }`}
                >
                  <input
                    type="radio"
                    name="wizard-formation"
                    checked={formationMode === m}
                    onChange={() => setFormationMode(m)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="text-osrs-parchment block text-sm font-medium">
                      {t(FORMATION_MODE_LABELS[m])}
                    </span>
                    <span className="text-osrs-parchment-dark/60 block text-xs">
                      {t(FORMATION_MODE_HELP[m])}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          )}
          {(isCompetitionKind(detail.kind) && !teamRace
            ? competitionInput.participation === "signup"
            : formationMode !== "admin_assign") && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={allowLateSignups}
                onChange={(e) => setAllowLateSignups(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                {t("Keep sign-ups open after the event starts")}
                <span className="text-osrs-parchment-dark/50 block text-xs">
                  {t(
                    "Off by default: sign-ups close the moment the event begins, and the Discord sign-up post loses its button so nobody thinks they can still enter. Turn this on to let latecomers join mid-event. Admins can add players by hand either way.",
                  )}
                </span>
              </span>
            </label>
          )}
          {detail.hide_until_start && !allowLateSignups && formationMode !== "admin_assign" && (
            <p className="text-osrs-gold text-sm">
              {t("This event is hidden. Add players yourself or keep sign-ups open after the start so they can join.")}
            </p>
          )}
          {formationMode === "self_join" && (
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t("Join code (optional)")}
                <HelpTip title={t("Join code")}>
                  <p>
                    {t(
                      "When set, players must enter this code to sign themselves up — handy for keeping an event to people who saw the announcement.",
                    )}
                  </p>
                </HelpTip>
              </span>
              <input
                value={joinCode ?? ""}
                onChange={(e) => setJoinCode(e.target.value)}
                maxLength={32}
                placeholder={t("Leave empty for open sign-up")}
                className={`${field} max-w-xs`}
              />
            </label>
          )}
          <label className="block text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
              {t("Which submissions count?")}
            </span>
            <select
              value={submissionPolicy}
              onChange={(e) =>
                setSubmissionPolicy(e.target.value as EventDetail["submission_policy"])
              }
              className={`${field} max-w-md`}
            >
              {EVENT_SUBMISSION_POLICIES.map((p) => (
                <option key={p} value={p}>
                  {t(SUBMISSION_POLICY_LABELS[p])}
                </option>
              ))}
            </select>
            <span className="text-osrs-parchment-dark/50 mt-1 block text-xs">
              {t(SUBMISSION_POLICY_HELP[submissionPolicy])}
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={requiresConfirmation}
              onChange={(e) => setRequiresConfirmation(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              {t("Every completion needs admin review")}
              <span className="text-osrs-parchment-dark/50 block text-xs">
                {isCompetitionKind(kind)
                  ? t("Kills, XP and bonuses wait in Review until an admin confirms them. Leave this off unless you want to check everything by hand.")
                  : t(
                      "Completions queue in Review instead of counting instantly. You can also set this per task — leave it off unless you want to check everything by hand.",
                    )}
              </span>
            </span>
          </label>
          {/* Bingo-board edits: a race has no board. */}
          {!isCompetitionKind(detail.kind) && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={allowLiveEdits}
                onChange={(e) => setAllowLiveEdits(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                {t("Allow live edits after the event starts")}
                <span className="text-osrs-parchment-dark/50 block text-xs">
                  {t(
                    "Keeps the bingo board editable while the event runs. Tasks and teams are always adjustable mid-event — scoring changes ask whether to re-score existing progress. Every change is audited. You can flip this any time in event settings.",
                  )}
                </span>
              </span>
            </label>
          )}

          {/* Prize pot (web52a): optional GP buy-in / donation tracking. Fine
              details (the roster tick, donations, custom split) live in the
              manager's Prize Pot tab once the event exists. */}
          <div className="border-osrs-bronze/20 space-y-3 rounded border border-dashed p-3">
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={potEnabled}
                onChange={(e) => setPotEnabled(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                {t("💰 Track a prize pot (buy-ins & donations)")}
                <span className="text-osrs-parchment-dark/50 block text-xs">
                  {t(
                    "Record GP buy-ins and donations and advertise a running pot. The tool tracks and advertises GP only — payouts are still traded in-game, like split-tracking.",
                  )}
                </span>
              </span>
            </label>
            {potEnabled && (
              <div className="space-y-3 pl-6">
                <label className="block text-sm">
                  <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                    {t("Default buy-in (GP) — 0 for no fixed stake")}
                  </span>
                  <GpInput
                    min={0}
                    value={potDefaultBuyin}
                    emptyAs={0}
                    onChange={setPotDefaultBuyin}
                    placeholder="0"
                    hint={t("No fixed stake")}
                    className={`${field} max-w-[12rem]`}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                    {t("Who wins the pot?")}
                  </span>
                  <select
                    value={potDistribution}
                    onChange={(e) => setPotDistribution(e.target.value as EventPrizeDistribution)}
                    className={`${field} max-w-md`}
                  >
                    {EVENT_PRIZE_DISTRIBUTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d === "first_only"
                          ? t("Winner takes all")
                          : d === "top_n"
                            ? playersCompete(detail)
                              ? t("Top players split it (set count later)")
                              : t("Top teams split it (set count later)")
                            : t("Custom split (configure later)")}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="text-sm">
                  <label className="block">
                    <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                      {potNow && potNow.total.value > 0 ? t("Add to the prize (GP)") : t("Starting prize (GP)")}
                    </span>
                    <GpInput
                      value={potPrize}
                      min={0}
                      emptyAs={0}
                      onChange={setPotPrize}
                      placeholder="50m"
                      className={`${field} max-w-[12rem]`}
                    />
                  </label>
                  <p className="text-osrs-parchment-dark/50 mt-1 text-xs">
                    {potNow && potNow.total.value > 0
                      ? t("In the pot now: {amount}. This is added when you continue.", {
                          amount: potNow.total.value_formatted,
                        })
                      : t("What the clan puts in, on top of any buy-ins. Added when you continue.")}
                  </p>
                  {potPrize > 0 && potNow?.bank && groupId != null && (
                    <label className="mt-1.5 flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={potFromBank}
                        onChange={(e) => setPotFromBank(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        {t("Take it from the clan bank")}
                        <span className="text-osrs-parchment-dark/50 block text-xs">
                          {t("The bank holds {amount}.", { amount: potNow.bank.balance.value_formatted })}
                        </span>
                      </span>
                    </label>
                  )}
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={potAdvertise}
                    onChange={(e) => setPotAdvertise(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    {t("Advertise the pot on Discord")}
                    <span className="text-osrs-parchment-dark/50 block text-xs">
                      {t(
                        "Shows a running pot total on the standings board and start/end announcements.",
                      )}
                    </span>
                  </span>
                </label>
                {groupId != null && detail.mode === "standard" && !detail.staff_hosted && (
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={potInBank}
                      onChange={(e) => setPotInBank(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      {t("Count buy-ins in the clan bank")}
                      <span className="text-osrs-parchment-dark/50 block text-xs">
                        {t(
                          "Paid buy-ins and donations add to the bank's balance until you record the prizes as paid. A coffer deposit the bank already has isn't added twice.",
                        )}
                      </span>
                    </span>
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Clan points (web114a): paid in this clan's own points. The
              finer rules (more places, EHE floor/cap, active-only) live in the
              manager's Clan Points tab once the event exists. */}
          {groupId != null && kind !== "luck_ladder" && cpLoaded && (
            <div className="border-osrs-bronze/20 space-y-3 rounded border border-dashed p-3">
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={cpEnabled}
                  disabled={!cpAvailable && !cpEnabled}
                  onChange={(e) => setCpEnabled(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  {"\u{1FA99}"} {t("Award clan points")}
                  <span className="text-osrs-parchment-dark/50 block text-xs">
                    {cpAvailable
                      ? t(
                          "Pay members clan points for where their team finishes and for the effort they put in (EHE — Efficient Hours towards Event). Fine-tune it later in the event's Clan Points tab.",
                        )
                      : t("Needs the Clan Points feature on this group's subscription.")}
                  </span>
                </span>
              </label>
              {cpEnabled && (
                <div className="space-y-3 pl-6">
                  <div className="flex flex-wrap items-end gap-3">
                    {[0, 1, 2].map((i) => (
                      <label key={i} className="text-sm">
                        <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                          {isCompetitionKind(detail.kind) && !teamRace
                            ? t("{badge} {ordinal} place", {
                                badge: placeBadge(i + 1, t),
                                ordinal: ordinal(i + 1, t),
                              })
                            : t("{badge} {ordinal} place · each member", {
                                badge: placeBadge(i + 1, t),
                                ordinal: ordinal(i + 1, t),
                              })}
                        </span>
                        <QuantityInput
                          min={0}
                          max={1_000_000}
                          value={cpPlacement[i] ?? 0}
                          onChange={(v) =>
                            setCpPlacement((p) => {
                              const next = [...p];
                              while (next.length <= i) next.push(0);
                              next[i] = v;
                              return next;
                            })
                          }
                          className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-28 rounded border px-3 py-2 text-sm outline-none"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    {!isCompetitionKind(detail.kind) && (
                      <label className="text-sm">
                        <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                          {t("Points per EHE hour")}
                        </span>
                        <QuantityInput
                          min={0}
                          max={10_000}
                          step={0.5}
                          integer={false}
                          value={cpPerHour}
                          onChange={setCpPerHour}
                          className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-28 rounded border px-3 py-2 text-sm outline-none"
                        />
                      </label>
                    )}
                    <label className="text-sm">
                      <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                        {t("Flat points for taking part")}
                      </span>
                      <QuantityInput
                        min={0}
                        max={1_000_000}
                        value={cpFlat}
                        onChange={setCpFlat}
                        className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-28 rounded border px-3 py-2 text-sm outline-none"
                      />
                    </label>
                  </div>
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={cpMode === "review"}
                      onChange={(e) => setCpMode(e.target.checked ? "review" : "auto")}
                      className="mt-0.5"
                    />
                    <span>
                      {t("Let me review the results before paying")}
                      <span className="text-osrs-parchment-dark/50 block text-xs">
                        {t("Otherwise points are paid automatically the moment the event ends.")}
                      </span>
                    </span>
                  </label>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ---- Step 4: Tasks & board -------------------------------------- */}
      {step.key === "tasks" && detail && (
        <WizardTasksStep
          groupId={groupId}
          detail={detail}
          tasks={tasks}
          pending={pending}
          onTaskSaved={onTaskSaved}
          onRemoveTask={onRemoveTask}
          onDetail={applyDetail}
        />
      )}

      {/* ---- Step 5: Teams & players ------------------------------------ */}
      {step.key === "teams" && detail && (
        <div className="space-y-4">
          {isClanVsClan && groupId != null && (
            <>
              <EventParticipantsPanel
                groupId={groupId}
                eventId={detail.id}
                isHost={detail.group_id === groupId}
              />
              <p className="text-osrs-parchment-dark/60 text-sm">
                {t(
                  "Teams are optional for clan-vs-clan: leave them out and the event runs whole clan vs whole clan automatically. Add teams only to split clans into named squads.",
                )}
              </p>
            </>
          )}
          {detail.staff_hosted && (
            <>
              <p className="text-osrs-parchment-dark/60 text-sm">
                {t(
                  "Invite clans here. Each clan that accepts gets one team, and its leaders pick their roster from their members' sign-ups.",
                )}
              </p>
              <EventParticipantsPanel
                groupId={null}
                eventId={detail.id}
                isHost
                staffHosted
                rosterMin={detail.clan_roster_min ?? null}
                rosterMax={detail.clan_roster_max ?? null}
              />
            </>
          )}
          {detail.formation_mode === "solo" ? (
            <EventSignupTools
              groupId={groupId}
              event={detail}
              teams={teams}
              participantGroupIds={groupId == null ? [] : [groupId]}
              onSoloChange={async () => setDetail(await reloadGroupEvent(groupId, detail.id))}
            />
          ) : (
          <WizardTeamsStep
            groupId={groupId}
            detail={detail}
            teams={teams}
            participants={acceptedParticipants}
            participantGroupIds={
              isClanVsClan ? acceptedIds : groupId != null ? [groupId] : []
            }
            pending={pending}
            formationMode={formationMode}
            onAddTeam={async (teamName, clanId) => {
              const res = await addEventTeam(groupId, detail.id, {
                name: teamName,
                ...(clanId != null ? { group_id: clanId } : {}),
              });
              patchTeams((prev) => [
                ...prev,
                {
                  id: res.id,
                  name: teamName,
                  score: 0,
                  member_count: 0,
                  group_id: clanId ?? null,
                  color: null,
                  coins: 0,
                  piece_item_id: null,
                  members: [],
                },
              ]);
            }}
            onPickMember={onPickMember}
            onBulkAdd={onBulkAddMembers}
            onRemoveMember={onRemoveMember}
            onDeleteTeam={onDeleteTeam}
          />
          )}
        </div>
      )}

      {/* ---- Step 6: Discord --------------------------------------------- */}
      {step.key === "discord" && detail && (
        <EventDiscordSettings
          groupId={groupId}
          eventId={detail.id}
          hasSchedule={detail.schedule != null}
          onDirtyChange={setDiscordDirty}
          eventKind={detail.kind}
          reveal={detail}
          teamRace={isTeamRace(detail.competition)}
          signups={raceTakesSignups(detail)}
        />
      )}

      {/* ---- Step 7: Review & launch ------------------------------------- */}
      {step.key === "review" && detail && (
        <div className="space-y-4">
          {raceBanner(detail)?.ready && (
            <SavedEventBanner
              groupId={groupId}
              eventId={detail.id}
              url={detail.banner_url ?? null}
              onSaved={(banner_url) => setDetail({ ...detail, banner_url })}
              race={{ ready: true }}
            />
          )}
          <dl className="border-osrs-bronze/20 divide-osrs-bronze/10 divide-y rounded border text-sm">
            {(
              [
                [t("Name"), detail.name],
                [
                  t("Format"),
                  kinds?.find((k) => k.key === detail.kind)?.label ?? detail.kind,
                ],
                ...(groupId != null ? [[t("Ownership"), t(EVENT_MODE_LABELS[detail.mode])]] : []),
                ...(detail.staff_hosted
                  ? [
                      [t("Ownership"), t("Global clan vs clan, run by staff")],
                      [
                        t("Players per clan"),
                        rosterSizeText(detail.clan_roster_min, detail.clan_roster_max, t) ??
                          t("no limit"),
                      ],
                    ]
                  : []),
                [
                  t("Starts"),
                  detail.starts_at ? (
                    <LocalTime key="s" unix={detail.starts_at} />
                  ) : (
                    t("manual launch")
                  ),
                ],
                [
                  t("Ends"),
                  detail.ends_at ? <LocalTime key="e" unix={detail.ends_at} /> : t("not set"),
                ],
                ...(isCompetitionKind(detail.kind) && !teamRace
                  ? [
                      [
                        t("Who competes"),
                        detail.competition?.participation === "signup"
                          ? t("players who sign up")
                          : t("the whole clan"),
                      ],
                    ]
                  : [[t("Joining"), t(FORMATION_MODE_LABELS[detail.formation_mode])]]),
                [t("Submissions"), t(SUBMISSION_POLICY_LABELS[detail.submission_policy])],
                ...(isCompetitionKind(detail.kind)
                  ? [
                      [t("Race"), metricSummary(detail.competition, t) ?? t("not set")],
                      ...(teamRace
                        ? [
                            [
                              t("Team score"),
                              t(TEAM_SCORING_LABELS[detail.competition?.team_scoring ?? "total"]),
                            ],
                          ]
                        : []),
                    ]
                  : detail.kind === "luck_ladder" ? [] : [[t("Tasks"), String(tasks.length)]]),
                ...(isCompetitionKind(detail.kind) && !teamRace
                  ? []
                  : [
                      [
                        detail.formation_mode === "solo" ? t("Players") : t("Teams"),
                        detail.formation_mode === "solo" ? String(teams.length) : teams.length
                          ? t("{teams} ({players} players)", {
                              teams: teams.length,
                              players: teams.reduce(
                                (n, tm) => n + (tm.members?.length ?? tm.member_count),
                                0,
                              ),
                            })
                          : isClanVsClan
                            ? t("whole clan vs whole clan")
                            : t("none yet"),
                      ],
                    ]),
              ] as [string, ReactNode][]
            ).map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-3 px-3 py-2">
                <dt className="text-osrs-parchment-dark/60 text-xs">{label}</dt>
                <dd className="text-osrs-parchment/90 text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>

          {checkingReadiness ? (
            <p className="text-osrs-parchment-dark/60 text-sm">{t("Checking launch readiness…")}</p>
          ) : readiness && !readiness.ready ? (
            <div className="border-osrs-red/30 bg-osrs-red/5 rounded border p-3 text-sm">
              <p className="text-osrs-parchment/90 mb-2 font-medium">
                {t("A few things before this can launch:")}
              </p>
              <ul className="space-y-1.5">
                {readiness.blockers.map((b) => {
                  const target = BLOCKER_STEP[b.target];
                  const idx = target ? steps.findIndex((s) => s.key === target) : -1;
                  return (
                    <li key={b.code} className="flex items-center justify-between gap-2">
                      <span className="text-osrs-parchment-dark/80">{b.message}</span>
                      {idx >= 0 && (
                        <button
                          type="button"
                          onClick={() => gotoStep(idx)}
                          className="text-osrs-gold-bright shrink-0 text-xs hover:underline"
                        >
                          {t("Fix →")}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : readiness?.ready ? (
            <p className="text-osrs-green text-sm">
              {detail.hide_until_start
                ? t("Ready. The event stays hidden until its start time or until you launch it manually.")
                : readiness.auto_start
                ? t(
                    "✓ Ready to launch. It goes live on its own at the scheduled start time, and sign-ups are already open — you only need the button below to start it early.",
                  )
                : t("✓ Ready to launch.")}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onActivate}
              disabled={pending || checkingReadiness || !(readiness?.ready ?? false)}
              className={primaryBtn}
            >
              {pending
                ? t("Launching…")
                : readiness?.auto_start
                  ? t("Start now (ahead of schedule)")
                  : t("Launch event now")}
            </button>
            <Link href={managerPath(detail.id)} className={ghostBtn}>
              {t("Keep as draft — finish later")}
            </Link>
          </div>
          <p className="text-osrs-parchment-dark/50 text-xs">
            {t(
              "Either way, everything stays editable from the event manager — that's also where reviews, manual awards, and advanced team options live.",
            )}
          </p>
        </div>
      )}

      {/* Footer nav (Review has its own actions). */}
      {!isLastStep && (
        <div className="border-osrs-bronze/20 flex items-center gap-2 border-t pt-4">
          {stepIdx > 0 && (
            <button
              type="button"
              onClick={() => gotoStep(stepIdx - 1)}
              disabled={pending}
              className="text-osrs-parchment-dark/70 hover:text-osrs-parchment rounded px-2 py-2 text-sm"
            >
              {t("← Back")}
            </button>
          )}
          <button
            type="button"
            onClick={() => saveAndNavigate()}
            disabled={pending || (step.key === "basics" && !name.trim())}
            className={primaryBtn}
          >
            {pending
              ? t("Saving…")
              : step.key === "schedule" && !detail
                ? t("Create draft & continue")
                : t("Continue")}
          </button>
          {detail && step.key !== "basics" && step.key !== "schedule" && step.key !== "rules" && (
            <button
              type="button"
              onClick={() => gotoStep(stepIdx + 1)}
              disabled={pending}
              className="text-osrs-parchment-dark/60 hover:text-osrs-parchment rounded px-2 py-2 text-sm"
            >
              {t("Skip for now")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */

/** Tasks step: compact task list + the same task form / library picker /
 * board designers the manager uses. */
function WizardTasksStep({
  groupId,
  detail,
  tasks,
  pending,
  onTaskSaved,
  onRemoveTask,
  onDetail,
}: {
  groupId: number | null;
  detail: EventDetail;
  tasks: EventTask[];
  pending: boolean;
  onTaskSaved: (task: EventTask) => void;
  onRemoveTask: (taskId: number) => void;
  onDetail: (detail: EventDetail) => void;
}) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  /** "Fill for me" generator — open by default on an empty non-bingo event,
   * since an empty task list is where drafts stall. Bingo boards fill from
   * the board designer below instead. */
  const [showGenerator, setShowGenerator] = useState(
    tasks.length === 0 &&
      detail.kind !== "bingo" &&
      detail.kind !== "loot_sweep" &&
      // Conquest tiles bring their own tasks (the map preset builds them).
      detail.kind !== "conquest",
  );
  /** Task id being edited inline (same flow as the event manager). */
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  /** Live search/type/sort over the list (t56 — same bar as the manager). */
  const [taskFilter, setTaskFilter] = useState<TaskFilter>(EMPTY_TASK_FILTER);
  const visibleTasks = useMemo(() => {
    const filtered = filterTasks(tasks, taskFilter);
    // Keep the row whose inline editor is open, whatever the filter says.
    if (editingTaskId == null || filtered.some((tk) => tk.id === editingTaskId)) return filtered;
    const editing = tasks.find((tk) => tk.id === editingTaskId);
    return editing ? [editing, ...filtered] : filtered;
  }, [tasks, taskFilter, editingTaskId]);

  return (
    <div className="space-y-4">
      {detail.kind !== "standard" && (
        <p className="text-osrs-parchment-dark/60 text-sm">
          {detail.kind === "bingo"
            ? t(
                "Bingo boards are built from tasks: add tasks here (or let the board designer create them), then lay out the grid below.",
              )
            : detail.kind === "loot_sweep"
              ? t(
                  "A Loot Sweep is a set of “Loot Sweep set” tasks — one per boss. Add them here; the live board is built from them automatically (no board to lay out).",
                )
              : detail.kind === "conquest"
                ? t(
                    "Conquest tiles bring their own tasks. Build the map below: the ready-made Gielinor map fills every tile. Any task you add here can be attached to a tile in the map designer.",
                  )
                : t(
                    "The dice board draws from a task pool: add tasks here, then lay out the track below.",
                  )}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {detail.kind !== "loot_sweep" && (
          <button
            type="button"
            onClick={() => {
              setShowGenerator((v) => !v);
              setAdding(false);
              setShowLibrary(false);
              setEditingTaskId(null);
            }}
            className={primaryBtn}
          >
            {showGenerator ? t("Close generator") : t("Fill for me")}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setAdding((v) => !v);
            setShowLibrary(false);
            setShowGenerator(false);
            setEditingTaskId(null);
          }}
          className={ghostBtn}
        >
          {adding ? t("Close task form") : t("New task")}
        </button>
        <button
          type="button"
          onClick={() => {
            setShowLibrary((v) => !v);
            setAdding(false);
            setShowGenerator(false);
            setEditingTaskId(null);
          }}
          className={ghostBtn}
        >
          {t("From library")}
        </button>
        <HelpTip title={t("Filling the task list")}>
          <p>
            {t(
              "Fill for me builds a balanced set sized to your event from boss drop rates and kill speeds. You can reroll or remove anything before adding. The library has ready-made tasks, including anything your clan saved from past events.",
            )}
          </p>
        </HelpTip>
      </div>

      {showGenerator && (
        <EventTaskGenerator
          groupId={groupId}
          eventId={detail.id}
          onAdded={(added) => added.forEach(onTaskSaved)}
          onClose={() => setShowGenerator(false)}
        />
      )}
      {adding && (
        <EventTaskFormWithAi
          groupId={groupId}
          eventId={detail.id}
          repeatAllowed={(detail.kind ?? "standard") === "standard"}
          onSaved={(task) => {
            onTaskSaved(task);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {showLibrary && (
        <EventTaskLibraryPicker
          groupId={groupId}
          eventId={detail.id}
          isBoardGame={detail.kind === "board_game"}
          onAdded={onTaskSaved}
          onClose={() => setShowLibrary(false)}
        />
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
        <ul className="divide-osrs-bronze/10 border-osrs-bronze/20 divide-y rounded border">
          {visibleTasks.map((task) =>
            editingTaskId === task.id ? (
              <li key={task.id} className="px-3 py-2">
                <EventTaskFormWithAi
                  groupId={groupId}
                  eventId={detail.id}
                  initial={task}
                  repeatAllowed={(detail.kind ?? "standard") === "standard"}
                  onSaved={(updated) => {
                    onTaskSaved(updated);
                    setEditingTaskId(null);
                  }}
                  onCancel={() => setEditingTaskId(null)}
                />
              </li>
            ) : (
              <li key={task.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="text-osrs-parchment/90 truncate font-medium">{task.label}</p>
                  <p className="text-osrs-parchment-dark/50 truncate text-xs">
                    {task.difficulty ? `${t(TASK_DIFFICULTY_LABELS[task.difficulty])} · ` : ""}
                    {t(TASK_TYPE_LABELS[task.type])}
                    {taskGoal(task, t) ? ` · ${taskGoal(task, t)}` : ""}
                    {task.points ? ` · ${t("{points} pts", { points: task.points })}` : ""}
                  </p>
                </div>
                <span className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTaskId(task.id);
                      setAdding(false);
                      setShowLibrary(false);
                    }}
                    disabled={pending}
                    className="text-osrs-parchment-dark/70 hover:bg-osrs-bronze/15 rounded px-2 py-1 text-xs disabled:opacity-50"
                  >
                    {t("Edit")}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveTask(task.id)}
                    disabled={pending}
                    className="text-osrs-red hover:bg-osrs-red/10 rounded px-2 py-1 text-xs disabled:opacity-50"
                  >
                    {t("Remove")}
                  </button>
                </span>
              </li>
            ),
          )}
          {!visibleTasks.length && (
            <li className="text-osrs-parchment-dark/60 px-3 py-3 text-sm">
              {t("No task matches this search.")}{" "}
              <button
                type="button"
                onClick={() => setTaskFilter(EMPTY_TASK_FILTER)}
                className="text-osrs-gold-bright hover:underline"
              >
                {t("Show all {count}", { count: tasks.length })}
              </button>
            </li>
          )}
        </ul>
      ) : (
        <EmptyState
          title={t("No tasks yet")}
          hint={t(
            "Add a task above, pull some from the library, or skip — the event manager can do this later too.",
          )}
        />
      )}

      {detail.kind === "bingo" && (
        <div className="border-osrs-bronze/20 border-t pt-4">
          <h4 className="text-osrs-gold mb-3 text-base font-semibold">{t("Bingo board")}</h4>
          <EventBingoDesigner
            groupId={groupId}
            event={detail}
            tasks={tasks}
            onSaved={onDetail}
            onTaskUpdated={onTaskSaved}
          />
        </div>
      )}
      {detail.kind === "board_game" && (
        <div className="border-osrs-bronze/20 border-t pt-4">
          <h4 className="text-osrs-gold mb-3 text-base font-semibold">{t("Game board")}</h4>
          <EventBoardDesigner
            groupId={groupId}
            event={detail}
            tasks={tasks}
            onTaskUpdated={onTaskSaved}
            onTasksAdded={(added) => added.forEach(onTaskSaved)}
          />
        </div>
      )}
      {detail.kind === "conquest" && (
        <div className="border-osrs-bronze/20 border-t pt-4">
          <h4 className="text-osrs-gold mb-3 text-base font-semibold">{t("Map")}</h4>
          <ConquestDesigner groupId={groupId} event={detail} tasks={tasks} onDetail={onDetail} />
        </div>
      )}
    </div>
  );
}

/** Teams step: add teams, then fill them — live search or paste a list. */
function WizardTeamsStep({
  groupId,
  detail,
  teams,
  participants,
  participantGroupIds,
  pending,
  formationMode,
  onAddTeam,
  onPickMember,
  onBulkAdd,
  onRemoveMember,
  onDeleteTeam,
}: {
  groupId: number | null;
  detail: EventDetail;
  teams: EventTeam[];
  participants: EventParticipant[];
  participantGroupIds: number[];
  pending: boolean;
  formationMode: EventDetail["formation_mode"];
  onAddTeam: (name: string, clanId: number | null) => Promise<void>;
  onPickMember: (teamId: number, player: { id: number; name: string }) => void;
  onBulkAdd: (teamId: number, names: string[]) => Promise<EventTeamBulkAddResult>;
  onRemoveMember: (teamId: number, playerId: number) => void;
  onDeleteTeam: (teamId: number) => void;
}) {
  const t = useT();
  const [teamName, setTeamName] = useState("");
  const [teamClanId, setTeamClanId] = useState<number | "">("");
  const [addError, setAddError] = useState<string | null>(null);
  const [addingTeam, setAddingTeam] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const isClanVsClan = detail.mode === "clan_vs_clan";
  const accents = teamColorMap(teams);

  const selfSignup = formationMode !== "admin_assign";

  return (
    <div className="space-y-4">
      {selfSignup && (
        <p className="text-osrs-parchment-dark/60 text-sm">
          {t("Players can also sign themselves up with this event's joining rules — you don't have to place everyone by hand.")}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = teamName.trim();
          if (!trimmed || addingTeam) return;
          if (isClanVsClan && teamClanId === "") {
            setAddError(t("Pick which clan this team belongs to."));
            return;
          }
          setAddError(null);
          setAddingTeam(true);
          onAddTeam(trimmed, teamClanId === "" ? null : teamClanId)
            .then(() => setTeamName(""))
            .catch((err) =>
              setAddError(getErrorMessage(err, t("Couldn't add the team. Please try again."))),
            )
            .finally(() => setAddingTeam(false));
        }}
        className="flex flex-wrap gap-2"
      >
        {isClanVsClan && (
          <select
            value={teamClanId}
            onChange={(e) => setTeamClanId(e.target.value ? Number(e.target.value) : "")}
            className={`${field} min-w-[10rem] flex-none sm:w-52`}
            aria-label={t("Clan")}
          >
            <option value="">{t("Clan…")}</option>
            {participants.map((p) => (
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
          maxLength={80}
          className={`${field} min-w-[10rem] flex-1`}
        />
        <button type="submit" disabled={addingTeam || !teamName.trim()} className={primaryBtn}>
          {addingTeam ? t("Adding…") : t("Add team")}
        </button>
      </form>
      {addError && <p className="text-osrs-red text-xs">{addError}</p>}

      {teams.length ? (
        <ul className="space-y-4">
          {teams.map((team) => {
            const members = team.members ?? [];
            const clanLabel =
              team.group_id != null
                ? (participants.find((p) => p.group_id === team.group_id)?.group_name ??
                  t("Clan {id}", { id: team.group_id }))
                : null;
            return (
              <li key={team.id} className="border-osrs-bronze/20 rounded border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 font-medium">
                    <span
                      className="inline-block size-3.5 shrink-0 rounded-full"
                      style={{ backgroundColor: accents.get(team.id) }}
                    />
                    {team.name}
                    {clanLabel && (
                      <span className="text-osrs-parchment-dark/50 text-xs">({clanLabel})</span>
                    )}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="text-osrs-parchment-dark/60 mr-1 text-xs">
                      {t.plural(members.length, "{count} player", "{count} players")}
                    </span>
                    {confirmDeleteId === team.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteTeam(team.id);
                          }}
                          disabled={pending}
                          className="bg-osrs-red/80 hover:bg-osrs-red text-osrs-parchment rounded px-2 py-1 text-xs font-medium disabled:opacity-50"
                        >
                          {t("Confirm delete")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-osrs-parchment-dark/70 rounded px-2 py-1 text-xs"
                        >
                          {t("Cancel")}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(team.id)}
                        disabled={pending}
                        className="text-osrs-red hover:bg-osrs-red/10 rounded px-2 py-1 text-xs disabled:opacity-50"
                      >
                        {t("Delete")}
                      </button>
                    )}
                  </span>
                </div>

                {members.length > 0 && (
                  <ul className="divide-osrs-bronze/10 mt-2 divide-y">
                    {members.map((m) => (
                      <li
                        key={m.player_id}
                        className="flex items-center justify-between py-1.5 text-sm"
                      >
                        <span>{m.player_name}</span>
                        <button
                          type="button"
                          onClick={() => onRemoveMember(team.id, m.player_id)}
                          disabled={pending}
                          className="text-osrs-red hover:bg-osrs-red/10 rounded px-2 py-1 text-xs disabled:opacity-50"
                        >
                          {t("Remove")}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-2">
                  <PlayerAddInput
                    existingIds={members.map((m) => m.player_id)}
                    disabled={pending}
                    search={(q) =>
                      searchParticipantPlayers(
                        groupId,
                        detail.id,
                        team.group_id != null ? [team.group_id] : participantGroupIds,
                        q,
                      )
                    }
                    onPick={(p) => onPickMember(team.id, p)}
                    onBulkAdd={(names) => onBulkAdd(team.id, names)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          title={t("No teams yet")}
          hint={
            isClanVsClan
              ? t("Optional here — with no teams, it's whole clan vs whole clan.")
              : t("Add at least one team before launch. One team is fine for a whole-clan event.")
          }
        />
      )}
    </div>
  );
}
